"""Canvas connection, preview, import and sync (camelCase JSON, same names as nudge-types.ts)."""

from datetime import datetime
from typing import Literal

from app.schemas.common import CamelModel

# new: not in Nudge yet; imported: already in this Nudge course; skipped: the teacher
# left it out before (sync won't bring it back); unsupported: can't be imported (see reason).
ItemStatus = Literal["new", "imported", "skipped", "unsupported"]

# What an item is. Each maps to how Nudge helps with it (services/help_levels.py):
#   syllabus -> info (answers directly); slides, notes, photo, other -> learning (explains);
#   homework, activity -> practice (guides, never gives answers); quiz -> assessment (never helps solve);
#   solution -> a private answer key or rubric: hidden from students, never quoted or mentioned.
ItemTag = Literal["syllabus", "slides", "notes", "homework", "activity", "quiz", "photo", "other", "solution"]

# Whether students can open it in Canvas right now (including through modules).
# published: yes; scheduled: from available_from; unpublished: not until the teacher publishes it.
Availability = Literal["published", "scheduled", "unpublished"]

ItemKind = Literal["file", "page", "assignment"]


class CanvasConnectionOut(CamelModel):
    connected: bool
    canvas_url: str | None = None
    user_name: str | None = None
    connected_at: datetime | None = None


class CanvasConnectionResponse(CamelModel):
    connection: CanvasConnectionOut


class ConnectCanvasRequest(CamelModel):
    canvas_url: str
    token: str


class CanvasCourseOut(CamelModel):
    id: str
    name: str
    course_code: str
    term: str | None = None
    role: str | None = None


class CanvasCoursesResponse(CamelModel):
    courses: list[CanvasCourseOut]


class CanvasSyllabusOut(CamelModel):
    status: ItemStatus
    reason: str | None = None
    preview_path: str | None = None


class CanvasItemOut(CamelModel):
    """A file, page or assignment in the Canvas course, as the teacher sees it before importing."""

    key: str  # "file:123", "page:office-hours", "assignment:9": what to send back in itemKeys and tags
    kind: ItemKind
    name: str
    tag: ItemTag  # Nudge's guess; the teacher can change it
    availability: Availability
    available_from: datetime | None = None  # when a scheduled item opens to students
    status: ItemStatus
    reason: str | None = None
    folder: str | None = None  # files: Canvas folder; None for the top level
    content_type: str | None = None  # files
    size_bytes: int | None = None  # files
    due_at: datetime | None = None  # assignments
    snippet: str | None = None  # assignments: the start of the instructions, as plain text
    updated_at: datetime | None = None
    thumbnail_path: str | None = None  # files: a small picture of the first page (GET, no login needed)
    preview_path: str | None = None  # open the whole thing (GET, no login needed, expires)


class CanvasModuleOut(CamelModel):
    id: str
    name: str
    published: bool
    item_keys: list[str]


class CanvasPreviewResponse(CamelModel):
    course: CanvasCourseOut
    syllabus: CanvasSyllabusOut
    items: list[CanvasItemOut]
    modules: list[CanvasModuleOut]  # empty when the course doesn't use modules
    max_files: int
    warnings: list[str]


class CanvasImportRequest(CamelModel):
    canvas_course_id: str
    syllabus: bool | None = None  # None: import it if it's new
    item_keys: list[str] | None = None  # None: every new published item that isn't a solution key
    tags: dict[str, ItemTag] | None = None  # the teacher's corrections, by item key
    auto_sync: bool = False


class CanvasImportResponse(CamelModel):
    materials_imported: int
    materials_updated: int
    assignments_imported: int
    assignments_updated: int
    skipped: int
    warnings: list[str]


class CanvasLinkOut(CamelModel):
    canvas_course_id: str
    canvas_course_name: str
    auto_sync: bool
    synced_at: datetime | None = None
    last_error: str | None = None


class CanvasLinkResponse(CamelModel):
    link: CanvasLinkOut | None


class UpdateCanvasLinkRequest(CamelModel):
    auto_sync: bool


class CanvasSyncResponse(CamelModel):
    result: CanvasImportResponse
    link: CanvasLinkOut


class CanvasSyncDueResponse(CamelModel):
    courses: int
