"""What's in a Canvas course, as items a teacher can pick: files, pages and assignments.

Each item gets
- a tag: what it is (slides, homework, quiz, solution key, ...), which decides how Nudge
  helps with it (services/help_levels.py) and whether it's hidden from students;
- an availability: whether students can open it in Canvas now. Only published items come
  in, so nothing reaches students early (solution keys are the exception: they stay
  hidden). Modules count too: an item that's only in unpublished or not-yet-open modules
  isn't available, even if the file itself is published;
- a status against the Nudge course: new, imported, skipped (left out before) or unsupported.
"""

import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from app.domain import MaterialKind
from app.integrations.canvas import CanvasAssignment, CanvasCourse, CanvasFile, CanvasModule, CanvasPage
from app.services.help_levels import HelpLevel
from app.services.ingestion import html_to_text

IMPORTABLE_TYPES = {"application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"}
THUMBNAIL_TYPES = IMPORTABLE_TYPES
MAX_FILE_BYTES = 50 * 1024 * 1024
SYLLABUS_KEY = "syllabus"
SNIPPET_CHARS = 180

Status = Literal["new", "imported", "skipped", "unsupported"]
Tag = Literal["syllabus", "slides", "notes", "homework", "activity", "quiz", "photo", "other", "solution"]
Availability = Literal["published", "scheduled", "unpublished"]

# What each tag becomes in Nudge: the material kind (for its icon) and how Nudge helps with it.
TAG_KIND: dict[str, MaterialKind] = {
    "syllabus": "syllabus", "slides": "slides", "notes": "notes", "homework": "homework",
    "activity": "homework", "quiz": "other", "photo": "photo", "other": "other", "solution": "other",
}
TAG_LEVEL: dict[str, HelpLevel] = {
    "syllabus": "info", "slides": "learning", "notes": "learning", "photo": "learning", "other": "learning",
    "homework": "practice", "activity": "practice", "quiz": "assessment",
}

_SOLUTION = re.compile(r"solution|answer[\s_-]*key|rubric|\bkey\b|\banswers\b", re.IGNORECASE)
_TAG_RULES: list[tuple[re.Pattern, Tag]] = [
    (re.compile(r"syllabus|course (info|policies|schedule)|office hours|\bpolicies\b|\bschedule\b", re.I), "syllabus"),
    # "Final" and "Midterm" are exams unless they name something else: a final project, a midterm report
    (re.compile(
        r"\bquiz|\bexam\b|\bexams\b|\btest\s*\d"
        r"|\b(midterm|final)s?\b(?![\s_-]*(project|report|paper|presentation|draft|version|demo|submission|review\s+session))",
        re.I,
    ), "quiz"),
    (re.compile(r"in[\s-]?class|activity|activities|worksheet|recitation|exercise|\bdrill", re.I), "activity"),
    (re.compile(r"homework|\bhw\s*\d|problem[\s_-]*set|\bps\s*\d|\blab\b|\blabs\b|assignment|project|phase\s*\d|sprint",
                re.I), "homework"),
    (re.compile(r"lecture|slides?\b|\blec\s*\d|\bdeck|\bl\d{1,2}[_\s-]", re.I), "slides"),
    (re.compile(r"reading|notes?\b|chapter|handout|guide|reference|cheat", re.I), "notes"),
]


def guess_tag(name: str, folder: str | None = None, *, is_image: bool = False, default: Tag = "notes") -> Tag:
    """From the name first, then the folder ("Lecture_Slides/APIs.pdf" is slides). Solution keys win."""
    if _SOLUTION.search(name):
        return "solution"
    for text in (name, (folder or "").replace("_", " ")):
        for pattern, tag in _TAG_RULES:
            if pattern.search(text):
                return tag
    return "photo" if is_image else default


def label_upload(
    filename: str, content_type: str, kind: MaterialKind, restricted: bool
) -> tuple[MaterialKind, bool, HelpLevel | None]:
    """A file a teacher uploads from their phone, labeled with the same rules as a Canvas import.

    The phone guesses first; this only ever makes the guess more specific or stricter, never
    looser: a quiz or exam is never "full help", and an answer key is always hidden.
    Returns (kind, restricted, help level or None to follow from the kind).
    """
    tag = guess_tag(filename, is_image=content_type.startswith("image/"), default="other")
    if tag == "solution":
        return kind, True, None
    if restricted:
        return kind, True, None
    if tag == "quiz":
        return kind, False, "assessment"
    if tag == "activity" and kind in ("notes", "other", "photo"):
        return "homework", False, None
    if kind in ("notes", "other") and tag in ("syllabus", "slides", "homework"):
        return TAG_KIND[tag], False, None
    return kind, False, None


def assignment_tag(assignment: CanvasAssignment) -> Tag:
    if assignment.is_quiz:
        return "quiz"
    tag = guess_tag(assignment.name, default="homework")
    return tag if tag in ("quiz", "activity", "homework", "solution") else "homework"


GRADES_REASON = "Grades stay in Canvas"
_GRADE_RECORD = re.compile(
    r"\b(grades|gradebook|grade ?book|grade (report|sheet|export|summary|list)s?|final grade|scores|score sheet"
    r"|roster|class list|student list)\b",
    re.IGNORECASE,
)


def looks_like_grades(name: str) -> bool:
    """A gradebook export, a score sheet or a roster: student records, never course material."""
    return bool(_GRADE_RECORD.search(re.sub(r"[_\-.]+", " ", name)))


def unsupported_reason(file: CanvasFile) -> str | None:
    if looks_like_grades(file.name):
        return GRADES_REASON
    if file.content_type not in IMPORTABLE_TYPES:
        return "Only PDFs and photos can be imported"
    if file.size <= 0:
        return "Empty file"
    if file.size > MAX_FILE_BYTES:
        return "Larger than 50 MB"
    return None


def snippet(html: str | None) -> str | None:
    text = " ".join(html_to_text(html or "").split())
    if not text:
        return None
    return text if len(text) <= SNIPPET_CHARS else text[: SNIPPET_CHARS - 1].rsplit(" ", 1)[0] + "…"


# ---- availability ----

def _own_availability(published: bool, opens: datetime | None, now: datetime) -> tuple[Availability, datetime | None]:
    if not published:
        return "unpublished", None
    if opens and opens > now:
        return "scheduled", opens
    return "published", None


def module_gates(modules: list[CanvasModule], now: datetime) -> dict[str, tuple[Availability, datetime | None]]:
    """For each item key in a module, the best availability any of its modules gives it.
    Items in no module aren't in the result (modules don't limit them)."""
    rank = {"published": 0, "scheduled": 1, "unpublished": 2}
    gates: dict[str, tuple[Availability, datetime | None]] = {}
    for module in modules:
        module_state = _own_availability(module.published, module.unlock_at, now)
        for item in module.items:
            key = module_item_key(item.kind, item.content_id, item.page_url)
            if not key:
                continue
            state = module_state if item.published else ("unpublished", None)
            if key not in gates or rank[state[0]] < rank[gates[key][0]]:
                gates[key] = state
    return gates


def module_item_key(kind: str, content_id: str | None, page_url: str | None) -> str | None:
    if kind == "File" and content_id:
        return f"file:{content_id}"
    if kind == "Page" and page_url:
        return f"page:{page_url}"
    if kind == "Assignment" and content_id:
        return f"assignment:{content_id}"
    if kind == "Quiz" and content_id:
        return f"quiz:{content_id}"  # mapped to the quiz's assignment by the caller
    return None


def combine(
    own: tuple[Availability, datetime | None], gate: tuple[Availability, datetime | None] | None
) -> tuple[Availability, datetime | None]:
    """An item is only as available as both it and (if it's in modules) its modules allow."""
    if gate is None:
        return own
    rank = {"published": 0, "scheduled": 1, "unpublished": 2}
    if rank[gate[0]] > rank[own[0]]:
        return gate
    if gate[0] == own[0] == "scheduled":
        return "scheduled", max(d for d in (own[1], gate[1]) if d)
    return own


# ---- items ----

@dataclass
class Item:
    key: str
    kind: Literal["file", "page", "assignment"]
    canvas_id: str
    name: str
    tag: Tag
    availability: Availability
    available_from: datetime | None
    status: Status = "new"
    target_id: str | None = None  # the Nudge material or assignment it already is
    reason: str | None = None
    unseen: bool = True  # never seen by an import or sync of this course
    file: CanvasFile | None = None
    page: CanvasPage | None = None
    assignment: CanvasAssignment | None = None

    @property
    def released(self) -> bool:
        return self.availability == "published"

    def material_title(self) -> str:
        if self.kind == "file":
            return self.name
        if self.kind == "page":
            return f"{self.name}.html"
        return f"{self.name} (instructions).html"


@dataclass
class Plan:
    course: CanvasCourse
    syllabus_html: str | None
    syllabus: Item
    items: list[Item]
    modules: list[CanvasModule] = field(default_factory=list)
    module_keys: dict[str, list[str]] = field(default_factory=dict)  # module id -> item keys
    warnings: list[str] = field(default_factory=list)


def doc_key(assignment_key: str) -> str:
    """Where the instructions material of an assignment is remembered."""
    return assignment_key.replace("assignment:", "assignment-doc:", 1)
