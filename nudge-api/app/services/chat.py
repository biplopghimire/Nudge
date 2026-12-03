"""Answering a question with the course's materials (Part 4, "Answering a question").

Students' questions are answered without the course's quizzes and exams: their text is never
searched, sent or summarised to the AI, so Nudge can't give them away and helps students
prepare from everything else. A message that copies an exam question gets a kind no.

The same flow runs with the mock or Gemini, and with the in-memory or Postgres
repository: embed the question, search two ways, merge, ask the AI, cite.

Follow-ups like "can I have the answer?" say nothing about the topic, so the
search also runs on the question plus the last few messages, and the earlier
messages go to the AI with it.
"""

import re
from dataclasses import dataclass, replace
from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.domain import Chunk, Citation, Course, Material, MaterialOutline, Message, Thread
from app.errors import ApiError
from app.integrations.ai import (
    HISTORY_TURNS,
    SAFE_FALLBACK,
    TITLE_WORDS,
    AIClient,
    AIUnavailable,
    CheckRequest,
    MaterialEntry,
    ReplyRequest,
    Source,
    Turn,
    rule_check,
)
from app.repositories.base import Repository
from app.services.common import citation_title
from app.services.help_levels import HelpLevel, level_of, question_level

SEARCH_LIMIT = 20  # results from each search
KEEP = 8           # chunks sent to Gemini
RRF_K = 60         # reciprocal rank fusion constant
CONTEXT_MESSAGES = 3      # earlier messages added to the search for follow-ups
CONTEXT_REPLY_CHARS = 300  # how much of each Nudge reply goes into that search
MAX_TITLE_CHARS = 60
OPENING_WORDS = 25  # of each material's first page, in the materials list
MAX_SECTIONS = 8    # section headings per material in the materials list
EXAM_MATCH_WORDS = 6  # a run this long shared with a quiz or exam means the student copied a question


@dataclass
class EarlierAttachment:
    """The most recent photo or PDF sent earlier in the chat, re-sent so follow-ups can refer to it."""
    message_id: str
    data: bytes
    mime_type: str


@dataclass
class Answer:
    content: str
    citations: list[Citation]
    help_level: str = "learning"
    checked: bool = False  # the reply went through the second check
    rewritten: bool = False  # ...and was rewritten because it gave too much away


def listed_title(material: Material) -> str:
    """The full title without its file extension ('Lecture 10 - Augmented BSTs'). Photos get
    their short name, since a camera file name means nothing to the model."""
    if material.kind == "photo":
        return citation_title(material.title)
    return re.sub(r"\.[A-Za-z0-9]{2,5}$", "", material.title).strip() or citation_title(material.title)


def opening_words(outline: MaterialOutline, words: int = OPENING_WORDS) -> str:
    """The first words of a material's text, without the label ingestion puts on every chunk."""
    text = outline.opening
    for heading in outline.headings[:1]:
        text = text.removeprefix(f"{heading}. ")
    parts = text.split()
    return " ".join(parts[:words]) + (" ..." if len(parts) > words else "")


def section_names(headings: list[str], limit: int = MAX_SECTIONS) -> list[str]:
    """'Lecture 6, page 4 (Substitution)' -> 'Substitution': the part in brackets ingestion
    added from the page's own heading. Pages without one are skipped; repeats are dropped."""
    names: list[str] = []
    for heading in headings:
        match = re.search(r"\((.+)\)$", heading)
        name = match.group(1).strip() if match else ""
        if name and name not in names:
            names.append(name)
    return names[:limit]


def word_runs(text: str, length: int = EXAM_MATCH_WORDS) -> set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {" ".join(words[i : i + length]) for i in range(len(words) - length + 1)}


def merge_rankings(*rankings: list[Chunk], keep: int = KEEP) -> list[Chunk]:
    """Reciprocal rank fusion: a chunk ranked well in both lists comes first."""
    scores: dict[str, float] = {}
    by_id: dict[str, Chunk] = {}
    for ranking in rankings:
        for rank, chunk in enumerate(ranking):
            scores[chunk.id] = scores.get(chunk.id, 0.0) + 1.0 / (RRF_K + rank + 1)
            by_id[chunk.id] = chunk
    best = sorted(scores, key=scores.get, reverse=True)[:keep]
    return [by_id[chunk_id] for chunk_id in best]


class ChatService:
    def __init__(self, repo: Repository, ai: AIClient, timezone: str = "America/New_York"):
        self.repo = repo
        self.ai = ai
        self.zone = ZoneInfo(timezone)

    def answer(
        self,
        thread: Thread,
        course: Course,
        question: str,
        history: list[Message],
        attachment: bytes | None = None,
        attachment_mime: str | None = None,
        earlier_attachment: EarlierAttachment | None = None,
    ) -> Answer:
        settings = course.settings
        if thread.owner_role == "teacher":
            # "Hints only" is for students; teachers get full answers.
            settings = replace(settings, hints_only=False)
        # Solution keys are only searched when the student has sent their own work.
        include_restricted = settings.use_solution_keys and (attachment is not None or earlier_attachment is not None)

        # Students never get quizzes and exams searched or sent; a copied exam question gets a kind no.
        exams = self._exam_ids(course.id) if thread.owner_role == "student" else set()
        if self._copies_exam(question, exams):
            return Answer(content=SAFE_FALLBACK["assessment"], citations=[], help_level="assessment")

        try:
            chunks = self.retrieve(course.id, question, include_restricted, self._search_context(history), exams)
            sources = self._sources(chunks)
            level: HelpLevel = "learning"
            if thread.owner_role == "student":
                assignment_level = self._assignment_level(thread)
                level = question_level(
                    [s.level for s in sources if not s.restricted and s.level],
                    None if assignment_level == "assessment" else assignment_level,
                    settings.hints_only,
                )
            reply = self.ai.generate_reply(
                ReplyRequest(
                    question=question,
                    settings=settings,
                    sources=sources,
                    asker_role=thread.owner_role,
                    assignment_text=self._assignment_text(thread, exams),
                    attachment=attachment,
                    attachment_mime=attachment_mime,
                    history=self._turns(history, earlier_attachment),
                    help_level=level,
                    materials=self._materials(course.id, exams),
                    today=datetime.now(self.zone).date(),
                )
            )
        except AIUnavailable as error:
            raise ApiError(503, "nudge_busy", "Nudge is busy right now. Try again in a minute.") from error

        text, checked, rewritten = reply.text, False, False
        private = [s.content for s in sources if s.restricted]
        if thread.owner_role == "student" and (level in ("practice", "assessment") or private):
            text, rewritten = self._checked(question, text, level, private)
            checked = True

        used = [s for s in sources if s.number in reply.used_sources]
        citations = self._citations(chunks, used)  # always cited; the course's cite_materials setting is no longer used
        return Answer(content=text, citations=citations, help_level=level, checked=checked, rewritten=rewritten)

    def _checked(self, question: str, text: str, level: str, private: list[str]) -> tuple[str, bool]:
        """The second check: a strict reply is reviewed, and rewritten if it gives an answer away
        or mentions a solution key. If even the rewrite fails the code checks, a safe reply is sent."""
        request = CheckRequest(question=question, reply=text, help_level=level, private_texts=private)
        try:
            result = self.ai.check_reply(request)
        except AIUnavailable:
            result = rule_check(request)
        if result.ok:
            return text, False
        rewrite = result.rewrite
        if rewrite and rule_check(CheckRequest(question, rewrite, level, private)).ok:
            return rewrite, True
        return SAFE_FALLBACK.get(level, SAFE_FALLBACK["practice"]), True

    def _exam_ids(self, course_id: str) -> set[str]:
        """The course's quizzes and exams (materials at the assessment level)."""
        return {
            m.id for m in self.repo.list_materials(course_id, include_restricted=False)
            if not m.restricted and level_of(m) == "assessment"
        }

    def _copies_exam(self, question: str, exams: set[str]) -> bool:
        """True when the student's message shares a run of words with a quiz or exam: they
        pasted or typed out a real question, rather than asking to practise."""
        asked = word_runs(question)
        if not asked:
            return False
        return any(asked & word_runs(c.content) for m in exams for c in self.repo.list_chunks(m))

    def _materials(self, course_id: str, exams: set[str] = frozenset()) -> list[MaterialEntry]:
        """Every file in the course except solution keys and failed uploads, so Nudge knows what
        exists even when the search didn't pick it, and can match "lecture 10" or "yesterday".
        For `exams` only the title and dates are listed: what's on an exam isn't given away."""
        due = {a.material_id: a.due_at for a in self.repo.list_assignments(course_id) if a.material_id and a.due_at}
        outlines = self.repo.material_outlines(course_id)
        entries = []
        for m in self.repo.list_materials(course_id, include_restricted=False):
            if m.status == "failed" or m.restricted:
                continue
            outline = outlines.get(m.id, MaterialOutline())
            hidden = m.id in exams
            entries.append(
                MaterialEntry(
                    title=listed_title(m),
                    kind=m.kind,
                    level=level_of(m),
                    added=self._local_day(m.uploaded_at),
                    due=self._local_day(due.get(m.id)),
                    processing=m.status == "processing",
                    label=m.label,
                    dated=m.date_in_file,
                    summary="" if hidden else m.summary or "",
                    topics=[] if hidden else list(m.topics),
                    # Only needed for files without a summary yet.
                    opening="" if hidden or m.summary else opening_words(outline),
                    sections=[] if hidden or m.summary else section_names(outline.headings),
                )
            )
        return entries

    def _local_day(self, moment: datetime | None) -> date | None:
        if moment is None:
            return None
        return (moment.astimezone(self.zone) if moment.tzinfo else moment).date()

    def _assignment_level(self, thread: Thread) -> HelpLevel | None:
        """A chat started from an assignment is held to that assignment's level (practice by default)."""
        if not thread.assignment_id:
            return None
        assignment = self.repo.get_assignment(thread.assignment_id)
        if not assignment:
            return None
        material = self.repo.get_material(assignment.material_id) if assignment.material_id else None
        return level_of(material) if material else "practice"

    def title_for(
        self, question: str, attachment: bytes | None = None, attachment_mime: str | None = None
    ) -> str | None:
        """A short name for a new chat from its first message. If the AI can't name it, the first
        few words of the question are used instead, or None for a photo or PDF sent on its own."""
        try:
            title = self.ai.generate_title(question, attachment, attachment_mime)
        except AIUnavailable:
            title = ""
        title = " ".join(title.split()).strip("\"'*").rstrip(".").strip()
        if not title or len(title) > MAX_TITLE_CHARS:
            title = " ".join(question.split()[:TITLE_WORDS])
        return title[:MAX_TITLE_CHARS] or None

    def retrieve(
        self, course_id: str, question: str, include_restricted: bool, context: str = "",
        exclude: set[str] = frozenset(),
    ) -> list[Chunk]:
        """Search by meaning and by keyword. With earlier chat, the keyword search and a
        second meaning search use the conversation too, so a follow-up stays on topic,
        while the question's own meaning search still finds a brand-new topic.
        Chunks of the `exclude` materials (quizzes and exams, for students) are left out."""
        if not question.strip():
            question = "student work"
        conversation = f"{context}\n{question}" if context else question
        queries = [question, conversation] if context else [question]
        embeddings = self.ai.embed(queries, task="query")
        rankings = [
            self.repo.search_chunks_by_keyword(course_id, conversation, SEARCH_LIMIT, include_restricted),
            *(self.repo.search_chunks_by_embedding(course_id, e, SEARCH_LIMIT, include_restricted) for e in embeddings),
        ]
        if exclude:
            rankings = [[c for c in ranking if c.material_id not in exclude] for ranking in rankings]
        return merge_rankings(*rankings)

    @staticmethod
    def _search_context(history: list[Message]) -> str:
        recent = [m for m in history if m.content.strip()][-CONTEXT_MESSAGES:]
        return "\n".join(
            m.content[:CONTEXT_REPLY_CHARS] if m.role == "nudge" else m.content for m in recent
        )

    @staticmethod
    def _turns(history: list[Message], earlier_attachment: EarlierAttachment | None) -> list[Turn]:
        turns = []
        for m in history[-HISTORY_TURNS:]:
            note = {"image": "[sent a photo]", "pdf": "[sent a PDF]"}.get(m.attachment_type or "", "")
            turn = Turn(role=m.role, text=f"{note} {m.content}".strip())
            if earlier_attachment and m.id == earlier_attachment.message_id:
                turn.attachment, turn.attachment_mime = earlier_attachment.data, earlier_attachment.mime_type
            turns.append(turn)
        return turns

    def _assignment_text(self, thread: Thread, exams: set[str] = frozenset()) -> str | None:
        if not thread.assignment_id:
            return None
        assignment = self.repo.get_assignment(thread.assignment_id)
        if not assignment or not assignment.material_id or assignment.material_id in exams:
            return None
        chunks = sorted(self.repo.list_chunks(assignment.material_id), key=lambda c: c.page or 0)
        return "\n\n".join(c.content for c in chunks) or None

    def _sources(self, chunks: list[Chunk]) -> list[Source]:
        titles: dict[str, str] = {}
        levels: dict[str, HelpLevel] = {}
        for chunk in chunks:
            if chunk.material_id not in titles:
                material = self.repo.get_material(chunk.material_id)
                # The file's own name for itself ("Lecture 7") beats a file name like scan0042.pdf.
                titles[chunk.material_id] = (
                    (material.label or citation_title(material.title)) if material else "Course material"
                )
                levels[chunk.material_id] = level_of(material) if material else "learning"
        return [
            Source(
                number=i,
                title=titles[c.material_id],
                page=c.page,
                content=c.content,
                restricted=c.restricted,
                level=None if c.restricted else levels[c.material_id],
            )
            for i, c in enumerate(chunks, start=1)
        ]

    def _citations(self, chunks: list[Chunk], used: list[Source]) -> list[Citation]:
        """One chip per file name and page the reply relied on. Restricted chunks are never cited."""
        seen: set[tuple[str, int | None]] = set()
        citations = []
        for source in used:
            chunk = chunks[source.number - 1]
            key = (source.title, chunk.page)  # two uploads of the same file show one chip
            if chunk.restricted or key in seen:
                continue
            seen.add(key)
            citations.append(Citation(chunk.material_id, source.title, chunk.page))
        return citations[:3]
