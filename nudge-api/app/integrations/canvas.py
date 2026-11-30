"""Canvas LMS: read a course's syllabus, files and assignment deadlines.

CanvasClient is the interface, made per teacher from their own Canvas address and
access token. HttpCanvasClient talks to a real Canvas (NUDGE_CANVAS=live), and
MockCanvasClient returns one example course so the import works without Canvas
(any token works except "invalid").

Only reads. Nudge never writes anything to Canvas.
"""

import re
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import UTC, datetime
from urllib.parse import parse_qsl, urlsplit

import httpx


@dataclass
class CanvasCourse:
    id: str
    name: str
    course_code: str
    term: str | None = None
    role: str | None = None  # "teacher" | "ta" | "designer" | "student" | ...


@dataclass
class CanvasFile:
    id: str
    name: str
    content_type: str
    size: int
    unpublished: bool = False  # students can't see it in Canvas
    folder: str | None = None  # "Lectures" or "Labs/Week 2"; None for the top level
    unlock_at: datetime | None = None  # students can open it from this time (scheduled release)
    lock_at: datetime | None = None  # students can't open it after this time
    updated_at: datetime | None = None


@dataclass
class CanvasAssignment:
    id: str
    name: str
    due_at: datetime | None = None
    description: str | None = None  # the instructions, HTML
    published: bool = True
    unlock_at: datetime | None = None  # students can open the instructions from this time
    is_quiz: bool = False
    quiz_id: str | None = None


@dataclass
class CanvasPage:
    """A page written in Canvas (Pages), identified by its url slug."""

    url: str
    title: str
    published: bool = True
    publish_at: datetime | None = None  # scheduled publishing
    updated_at: datetime | None = None
    front_page: bool = False


@dataclass
class CanvasModuleItem:
    kind: str  # "File" | "Page" | "Assignment" | "Quiz" | ...
    content_id: str | None = None
    page_url: str | None = None
    published: bool = True


@dataclass
class CanvasModule:
    id: str
    name: str
    position: int = 0
    published: bool = True
    unlock_at: datetime | None = None
    items: list[CanvasModuleItem] = field(default_factory=list)


class CanvasError(Exception):
    """Canvas couldn't be reached or rejected the token."""


class CanvasUnauthorized(CanvasError):
    """The token is wrong, expired or was deleted in Canvas."""


class CanvasForbidden(CanvasError):
    """The token's account can't see this part of the course."""


class CanvasNotFound(CanvasError):
    """No such course (or file) for this account."""


class CanvasClient(ABC):
    @abstractmethod
    def user_name(self) -> str:
        """The token's account, e.g. "Biplop Ghimire". Raises CanvasUnauthorized for a bad token."""

    @abstractmethod
    def list_courses(self) -> list[CanvasCourse]:
        """Courses the token's account is in, current ones first."""

    @abstractmethod
    def get_course(self, course_id: str) -> CanvasCourse: ...

    @abstractmethod
    def syllabus_html(self, course_id: str) -> str | None: ...

    @abstractmethod
    def list_files(self, course_id: str) -> list[CanvasFile]: ...

    @abstractmethod
    def list_assignments(self, course_id: str) -> list[CanvasAssignment]: ...

    @abstractmethod
    def download_file(self, file_id: str) -> bytes: ...

    @abstractmethod
    def list_pages(self, course_id: str) -> list[CanvasPage]: ...

    @abstractmethod
    def page_html(self, course_id: str, url: str) -> str: ...

    @abstractmethod
    def list_modules(self, course_id: str) -> list[CanvasModule]:
        """Modules with their items, in order. Empty when the course doesn't use them."""


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)


_NEXT_LINK = re.compile(r'<([^>]+)>;\s*rel="next"')
ROLE_ORDER = {"teacher": 0, "ta": 1, "designer": 2, "student": 3, "observer": 4}

# Nudge never reads grades. Any request for them is refused here, before it leaves the server,
# so a later change can't start pulling them in by accident.
_GRADE_PATH = re.compile(
    r"/(submissions|gradebook\w*|grades?|grading_\w+|scores|enrollments|analytics|rubric_assessments"
    r"|provisional_grades|grade_change|outcome_results|outcome_rollups)(/|$)",
    re.IGNORECASE,
)
_GRADE_INCLUDES = {
    "submission", "submissions", "total_scores", "current_grading_period_scores", "grades", "score_statistics",
}


class GradesAreOffLimits(CanvasError):
    """Raised when code tries to read grades from Canvas. Nudge never does."""


def refuse_grades(url: str, params: dict | None = None) -> None:
    parts = urlsplit(url)
    includes = [v for k, v in parse_qsl(parts.query) if k.startswith("include")]
    for key, value in (params or {}).items():
        if key.startswith("include"):
            includes += list(value) if isinstance(value, list | tuple) else [value]
    if _GRADE_PATH.search(parts.path) or any(str(v).lower() in _GRADE_INCLUDES for v in includes):
        raise GradesAreOffLimits("Nudge doesn't read grades from Canvas.")


class HttpCanvasClient(CanvasClient):
    def __init__(self, base_url: str, token: str, timeout_seconds: float = 30.0, max_pages: int = 20):
        self.base_url = base_url.rstrip("/")
        self.max_pages = max_pages
        self._http = httpx.Client(
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout_seconds,
            follow_redirects=True,  # httpx drops the token when a redirect leaves this host
        )

    def _get(self, url: str, params: dict | None = None) -> httpx.Response:
        refuse_grades(url, params)
        try:
            response = self._http.get(url, params=params)
        except httpx.HTTPError as error:
            raise CanvasError(f"Couldn't reach Canvas: {error}") from error
        if response.status_code == 401:
            raise CanvasUnauthorized("Canvas rejected the access token.")
        if response.status_code == 403:
            raise CanvasForbidden("This Canvas account can't see that.")
        if response.status_code == 404:
            raise CanvasNotFound("Canvas course not found.")
        if response.status_code >= 400:
            raise CanvasError(f"Canvas answered {response.status_code}.")
        return response

    def _get_all(self, path: str, params: dict | None = None) -> list[dict]:
        """Follows Canvas's Link: rel="next" pages."""
        url: str | None = f"{self.base_url}/api/v1{path}"
        params = {"per_page": 100, **(params or {})}
        items: list[dict] = []
        for _ in range(self.max_pages):
            if not url:
                break
            response = self._get(url, params)
            items += response.json()
            match = _NEXT_LINK.search(response.headers.get("link", ""))
            url, params = (match.group(1), None) if match else (None, None)
        return items

    @staticmethod
    def _course(data: dict) -> CanvasCourse:
        roles = [e.get("type") for e in data.get("enrollments") or [] if e.get("type")]
        return CanvasCourse(
            id=str(data["id"]),
            name=data.get("name") or "",
            course_code=data.get("course_code") or "",
            term=(data.get("term") or {}).get("name"),
            role=min(roles, key=lambda r: ROLE_ORDER.get(r, 9)) if roles else None,
        )

    def user_name(self) -> str:
        data = self._get(f"{self.base_url}/api/v1/users/self").json()
        return data.get("name") or data.get("short_name") or "Canvas user"

    def list_courses(self) -> list[CanvasCourse]:
        raw = self._get_all("/courses", {"enrollment_state": "active", "include[]": "term"})
        courses = [self._course(c) for c in raw if c.get("name")]
        created = {str(c["id"]): c.get("created_at") or "" for c in raw}
        return sorted(courses, key=lambda c: created.get(c.id, ""), reverse=True)

    def get_course(self, course_id: str) -> CanvasCourse:
        response = self._get(f"{self.base_url}/api/v1/courses/{course_id}", {"include[]": "term"})
        return self._course(response.json())

    def syllabus_html(self, course_id: str) -> str | None:
        response = self._get(f"{self.base_url}/api/v1/courses/{course_id}", {"include[]": "syllabus_body"})
        return response.json().get("syllabus_body") or None

    def _folder_names(self, course_id: str) -> dict[int, str | None]:
        """Folder id -> path without Canvas's "course files" root. Empty if folders are off limits."""
        try:
            folders = self._get_all(f"/courses/{course_id}/folders")
        except CanvasForbidden:
            return {}
        names: dict[int, str | None] = {}
        for folder in folders:
            path = (folder.get("full_name") or "").split("/", 1)
            names[folder["id"]] = path[1] if len(path) > 1 and path[1] else None
        return names

    def list_files(self, course_id: str) -> list[CanvasFile]:
        folders = self._folder_names(course_id)
        return [
            CanvasFile(
                id=str(f["id"]),
                name=f.get("display_name") or f.get("filename") or "Untitled",
                content_type=f.get("content-type") or "application/octet-stream",
                size=int(f.get("size") or 0),
                # "locked" is unpublished. ("hidden" only means "students need a link", so it isn't private.)
                unpublished=bool(f.get("locked")),
                folder=folders.get(f.get("folder_id")),
                unlock_at=_parse_time(f.get("unlock_at")),
                lock_at=_parse_time(f.get("lock_at")),
                updated_at=_parse_time(f.get("updated_at")),
            )
            for f in self._get_all(f"/courses/{course_id}/files", {"sort": "updated_at", "order": "desc"})
            if f.get("upload_status", "success") == "success"
        ]

    def list_assignments(self, course_id: str) -> list[CanvasAssignment]:
        return [
            CanvasAssignment(
                id=str(a["id"]),
                name=a.get("name") or "Assignment",
                due_at=_parse_time(a.get("due_at")),
                description=a.get("description") or None,
                published=bool(a.get("published", True)),
                unlock_at=_parse_time(a.get("unlock_at")),
                is_quiz=bool(a.get("is_quiz_assignment")) or "online_quiz" in (a.get("submission_types") or []),
                quiz_id=str(a["quiz_id"]) if a.get("quiz_id") else None,
            )
            for a in self._get_all(f"/courses/{course_id}/assignments")
        ]

    def list_pages(self, course_id: str) -> list[CanvasPage]:
        return [
            CanvasPage(
                url=p["url"],
                title=p.get("title") or "Page",
                published=bool(p.get("published", True)),
                publish_at=_parse_time(p.get("publish_at")),
                updated_at=_parse_time(p.get("updated_at")),
                front_page=bool(p.get("front_page")),
            )
            for p in self._get_all(f"/courses/{course_id}/pages", {"sort": "title"})
            if p.get("url")
        ]

    def page_html(self, course_id: str, url: str) -> str:
        return self._get(f"{self.base_url}/api/v1/courses/{course_id}/pages/{url}").json().get("body") or ""

    def list_modules(self, course_id: str) -> list[CanvasModule]:
        modules = []
        for m in self._get_all(f"/courses/{course_id}/modules", {"include[]": "items"}):
            modules.append(
                CanvasModule(
                    id=str(m["id"]),
                    name=m.get("name") or "Module",
                    position=int(m.get("position") or 0),
                    published=bool(m.get("published", True)),
                    unlock_at=_parse_time(m.get("unlock_at")),
                    items=[
                        CanvasModuleItem(
                            kind=i.get("type") or "",
                            content_id=str(i["content_id"]) if i.get("content_id") else None,
                            page_url=i.get("page_url"),
                            published=bool(i.get("published", True)),
                        )
                        for i in m.get("items") or []
                    ],
                )
            )
        return sorted(modules, key=lambda m: m.position)

    def download_file(self, file_id: str) -> bytes:
        # Ask for a fresh download URL: the one in a file listing can expire.
        info = self._get(f"{self.base_url}/api/v1/files/{file_id}").json()
        return self._get(info["url"]).content


MOCK_COURSE = CanvasCourse(
    id="1001", name="Application Design and Development", course_code="67272", term="Fall 2026", role="teacher"
)
MOCK_SYLLABUS_HTML = (
    "<h2>Course Description</h2><p>This course teaches how to design and build web applications "
    "with Ruby on Rails.</p><h2>Grading</h2><ul><li>Labs: 20%</li><li>Projects: 50%</li>"
    "<li>Exams: 30%</li></ul><p>Late work loses 10% per day.</p>"
)
MOCK_SYLLABUS = {"html": MOCK_SYLLABUS_HTML}
MOCK_FILES = [
    CanvasFile(id="9001", name="Lecture 1 - MVC.pdf", content_type="application/pdf", size=13, folder="Lectures"),
    CanvasFile(id="9002", name="Lab 2 - SimpleQuotes.pdf", content_type="application/pdf", size=13, folder="Labs"),
    CanvasFile(id="9003", name="Lab 2 Solutions.pdf", content_type="application/pdf", size=13, folder="Labs"),
    CanvasFile(id="9004", name="Whiteboard.png", content_type="image/png", size=13),
    CanvasFile(id="9005", name="Starter code.zip", content_type="application/zip", size=13),
]
MOCK_ASSIGNMENTS = [
    CanvasAssignment(id="7001", name="Lab 1 - Setup and Using Git", due_at=datetime(2026, 9, 4, 3, 59, tzinfo=UTC)),
    CanvasAssignment(
        id="7002",
        name="Lab 2 - SimpleQuotes",
        due_at=datetime(2026, 9, 11, 3, 59, tzinfo=UTC),
        description="<p>Build a quotes app with a <b>Quote</b> model and two controllers.</p>",
    ),
    CanvasAssignment(id="7003", name="Phase 1", due_at=datetime(2026, 9, 25, 3, 59, tzinfo=UTC)),
    CanvasAssignment(id="7004", name="Roll Call Attendance"),
]
MOCK_PAGES = [CanvasPage(url="office-hours", title="Office hours and TAs")]
MOCK_PAGE_HTML = {"office-hours": "<h2>Office hours</h2><p>Prof. H: Tuesdays 2-4pm in GHC 5th floor.</p>"}
MOCK_MODULES: list[CanvasModule] = []


class MockCanvasClient(CanvasClient):
    """Tests change MOCK_FILES / MOCK_ASSIGNMENTS / MOCK_SYLLABUS["html"] to act like a teacher editing Canvas."""

    def __init__(self, token: str = "mock"):
        self.token = token

    def _check(self, course_id: str | None = None) -> None:
        if self.token == "invalid":
            raise CanvasUnauthorized("Canvas rejected the access token.")
        if course_id is None:
            return
        if course_id != MOCK_COURSE.id:
            raise CanvasNotFound("Canvas course not found.")

    def user_name(self) -> str:
        self._check()
        return "Mock Teacher"

    def list_courses(self) -> list[CanvasCourse]:
        self._check()
        return [MOCK_COURSE]

    def get_course(self, course_id: str) -> CanvasCourse:
        self._check(course_id)
        return MOCK_COURSE

    def syllabus_html(self, course_id: str) -> str | None:
        self._check(course_id)
        return MOCK_SYLLABUS["html"]

    def list_files(self, course_id: str) -> list[CanvasFile]:
        self._check(course_id)
        return list(MOCK_FILES)

    def list_assignments(self, course_id: str) -> list[CanvasAssignment]:
        self._check(course_id)
        return list(MOCK_ASSIGNMENTS)

    def download_file(self, file_id: str) -> bytes:
        return b"%PDF-1.4 mock"

    def list_pages(self, course_id: str) -> list[CanvasPage]:
        self._check(course_id)
        return list(MOCK_PAGES)

    def page_html(self, course_id: str, url: str) -> str:
        self._check(course_id)
        return MOCK_PAGE_HTML.get(url, "")

    def list_modules(self, course_id: str) -> list[CanvasModule]:
        self._check(course_id)
        return list(MOCK_MODULES)


def build_canvas_client(mode: str, base_url: str, token: str) -> CanvasClient:
    if mode == "live":
        return HttpCanvasClient(base_url, token)
    return MockCanvasClient(token)
