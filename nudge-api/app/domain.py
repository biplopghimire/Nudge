"""Internal records. Each class mirrors one row of a table in db/schema.sql.

Repositories return these, services turn them into API responses (app/schemas).
Field names are snake_case to match the database columns.
"""

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Literal

Role = Literal["student", "teacher"]
MaterialKind = Literal["slides", "notes", "homework", "syllabus", "photo", "other"]
MaterialStatus = Literal["processing", "ready", "failed"]
MessageRole = Literal["student", "teacher", "nudge"]
AttachmentType = Literal["image", "pdf"]
AttachmentSource = Literal["camera", "library", "files"]
FlagStatus = Literal["open", "resolved"]


@dataclass
class User:
    id: str
    name: str
    email: str
    role: Role
    department: str | None = None
    notifications: dict[str, bool] = field(default_factory=dict)
    created_at: datetime | None = None


@dataclass
class PendingSignup:
    """A sign-up whose email isn't verified yet. It becomes a User once the emailed code is entered."""
    email: str  # lowercase
    name: str
    role: Role
    password_hash: str | None
    code_hash: str
    sent_at: datetime
    attempts: int = 0  # codes tried since the last one was sent


@dataclass
class CourseSettings:
    hints_only: bool = True
    use_solution_keys: bool = False
    cite_materials: bool = True
    deadline_reminders: bool = True  # on for every student; each can still mute it


@dataclass
class Course:
    id: str
    code: str
    name: str
    section: str
    semester: str
    teacher_id: str
    join_code: str
    settings: CourseSettings = field(default_factory=CourseSettings)
    office_hours: str | None = None


@dataclass
class Material:
    id: str
    course_id: str
    title: str
    kind: MaterialKind
    size_bytes: int
    storage_path: str
    restricted: bool = False
    status: MaterialStatus = "processing"
    uploaded_at: datetime | None = None
    error: str | None = None  # why processing failed, in words a teacher can act on
    progress: int = 0  # 0-100 while processing
    stage: str | None = None  # "Reading pages 9-16 of 40"
    processing_started_at: datetime | None = None
    # How much Nudge may help with it (services/help_levels.py). None: follows from kind.
    help_level: str | None = None
    # Written by the AI after processing (services/ingestion.py), so Nudge knows what the file
    # is even when its name doesn't say. None until summarized; solution keys never are.
    summary: str | None = None
    topics: list[str] = field(default_factory=list)
    label: str | None = None         # what the file calls itself: 'Lecture 10', 'Homework 3'
    date_in_file: date | None = None  # a lecture or due date printed in the file
    # Whether it teaches the course's subject, judged from its text (a flyer doesn't, whatever its kind).
    # None until judged.
    course_content: bool | None = None


@dataclass
class Assignment:
    id: str
    course_id: str
    title: str
    short_title: str | None = None
    material_id: str | None = None
    due_at: datetime | None = None


@dataclass
class Chunk:
    id: str
    course_id: str
    material_id: str
    content: str
    page: int | None = None
    heading: str | None = None
    restricted: bool = False
    embedding: list[float] | None = None


@dataclass
class MaterialSummary:
    """The AI's description of one file (see Material). Teachers can edit it."""
    summary: str | None
    topics: list[str] = field(default_factory=list)
    label: str | None = None
    date_in_file: date | None = None
    course_content: bool | None = None


@dataclass
class MaterialOutline:
    """What a file contains, for listing it to the model when its name says little:
    the start of its first chunk and its chunk headings in page order."""
    opening: str = ""
    headings: list[str] = field(default_factory=list)


@dataclass
class Thread:
    id: str
    user_id: str
    course_id: str
    title: str
    updated_at: datetime
    assignment_id: str | None = None
    owner_role: Role = "student"


@dataclass
class Citation:
    material_id: str
    title: str
    page: int | None = None


@dataclass
class Message:
    id: str
    thread_id: str
    role: MessageRole
    content: str
    created_at: datetime
    attachment_path: str | None = None  # one-off context, never added to course materials
    attachment_type: AttachmentType | None = None
    attachment_source: AttachmentSource | None = None
    citations: list[Citation] = field(default_factory=list)
    retry_of: str | None = None  # a retried reply: the id of the first version it was asked again for


@dataclass
class Flag:
    id: str
    message_id: str
    course_id: str
    reason: str
    created_at: datetime
    note: str | None = None
    status: FlagStatus = "open"
    correction: str | None = None
    seen: bool = False  # the teacher has opened it in their Reports inbox


@dataclass
class CanvasConnection:
    """A teacher's Canvas account. The access token is stored encrypted."""

    user_id: str
    base_url: str  # "https://canvas.cmu.edu"
    token_ciphertext: str
    canvas_user_name: str | None = None
    connected_at: datetime | None = None


@dataclass
class CanvasLink:
    """The Canvas course a Nudge course imports from, and what was already seen there."""

    course_id: str
    canvas_course_id: str
    canvas_course_name: str
    auto_sync: bool = False
    synced_at: datetime | None = None
    # "file:123" / "assignment:9" / "syllabus" -> the Nudge material or assignment id,
    # or None when the teacher left it out (sync never brings it back).
    items: dict[str, str | None] = field(default_factory=dict)
    syllabus_hash: str | None = None
    last_error: str | None = None  # why the last sync failed, in words a teacher can act on
