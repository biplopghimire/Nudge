"""The data-access contract.

Every read and write the services make goes through one of these methods, so
switching from the in-memory mock to Postgres means writing one class
(PostgresRepository) that implements them. Nothing in services/ or routers/
has to change.

Rules for implementations:
- Return domain records (app/domain.py) or None when a row is not found.
- Do not check permissions here. Services decide who may see what.
- Writes return the stored record so services can respond with it.
"""

from abc import ABC, abstractmethod
from datetime import datetime

from app.domain import (
    Assignment,
    CanvasConnection,
    CanvasLink,
    Chunk,
    Course,
    CourseSettings,
    Flag,
    Material,
    MaterialOutline,
    MaterialStatus,
    MaterialSummary,
    Message,
    PendingSignup,
    Role,
    Thread,
    User,
)

OPENING_CHARS = 400  # how much of a material's first chunk material_outlines returns


class Repository(ABC):
    # ---- users ----

    @abstractmethod
    def get_user(self, user_id: str) -> User | None: ...

    @abstractmethod
    def get_user_by_email(self, email: str) -> User | None: ...

    @abstractmethod
    def create_user(self, user: User, password_hash: str | None) -> User:
        """Emails are unique, compared case-insensitively."""

    @abstractmethod
    def get_password_hash(self, user_id: str) -> str | None: ...

    @abstractmethod
    def update_user_notifications(self, user_id: str, changes: dict[str, bool]) -> dict[str, bool]:
        """Merge `changes` into users.notifications and return the full result."""

    # ---- sign-ups waiting for their code (one per email, always lowercase) ----

    @abstractmethod
    def get_pending_signup(self, email: str) -> PendingSignup | None: ...

    @abstractmethod
    def save_pending_signup(self, pending: PendingSignup, last_sent_before: datetime) -> bool:
        """Insert or replace the email's pending sign-up, unless its last code was sent after
        `last_sent_before`. Check and write are one step, so two requests at once can't both
        send a code. Also drops sign-ups abandoned over a day ago. Returns whether it was saved."""

    @abstractmethod
    def update_pending_signup(self, email: str, name: str, role: Role) -> None: ...

    @abstractmethod
    def set_code_sent_at(self, email: str, sent_at: datetime) -> None: ...

    @abstractmethod
    def claim_code_attempt(self, email: str, max_attempts: int) -> PendingSignup | None:
        """Count one attempt and return the updated record, or None if there are none left."""

    @abstractmethod
    def delete_pending_signup(self, email: str, code_hash: str) -> bool:
        """Remove it if it still has this code. Returns whether this call removed it."""

    # ---- courses ----

    @abstractmethod
    def get_course(self, course_id: str) -> Course | None: ...

    @abstractmethod
    def get_course_by_join_code(self, join_code: str) -> Course | None: ...

    @abstractmethod
    def list_courses_for_student(self, user_id: str) -> list[Course]:
        """Courses the student is enrolled in, oldest enrollment first."""

    @abstractmethod
    def list_courses_for_teacher(self, teacher_id: str) -> list[Course]: ...

    @abstractmethod
    def create_course(self, course: Course) -> Course: ...

    @abstractmethod
    def rename_course(self, course_id: str, name: str) -> None: ...

    @abstractmethod
    def update_course_settings(self, course_id: str, changes: dict[str, bool]) -> CourseSettings:
        """`changes` uses CourseSettings field names (snake_case)."""

    # ---- enrollments ----

    @abstractmethod
    def is_enrolled(self, user_id: str, course_id: str) -> bool: ...

    @abstractmethod
    def enroll(self, user_id: str, course_id: str) -> None:
        """Does nothing if the student is already enrolled."""

    @abstractmethod
    def count_students(self, course_id: str) -> int: ...

    # ---- materials ----

    @abstractmethod
    def get_material(self, material_id: str) -> Material | None: ...

    @abstractmethod
    def list_materials(self, course_id: str, include_restricted: bool) -> list[Material]: ...

    @abstractmethod
    def count_materials(self, course_id: str) -> int: ...

    @abstractmethod
    def create_material(self, material: Material) -> Material: ...

    @abstractmethod
    def set_material_status(self, material_id: str, status: MaterialStatus, error: str | None = None) -> None:
        """Also records (or clears) the reason a file failed."""

    @abstractmethod
    def set_material_help(self, material_id: str, help_level: str | None, restricted: bool) -> None:
        """Set how much Nudge may help with a material. Restricted (solution keys) also updates its chunks."""

    @abstractmethod
    def start_processing(self, material_id: str) -> None:
        """Status 'processing', progress 0, no error, start time now."""

    @abstractmethod
    def set_material_progress(self, material_id: str, progress: int, stage: str) -> None: ...

    @abstractmethod
    def set_material_summary(self, material_id: str, summary: MaterialSummary) -> None:
        """Save the AI's description of a file (summary, topics, label, date, course content)."""

    # ---- assignments ----

    @abstractmethod
    def get_assignment(self, assignment_id: str) -> Assignment | None: ...

    @abstractmethod
    def list_assignments(self, course_id: str) -> list[Assignment]:
        """Ordered by due date, assignments without one last."""

    @abstractmethod
    def create_assignment(self, assignment: Assignment) -> Assignment: ...

    @abstractmethod
    def update_assignment(self, assignment: Assignment) -> None:
        """Save a changed title, short title, due date or linked material."""

    # ---- Canvas ----

    @abstractmethod
    def get_canvas_connection(self, user_id: str) -> CanvasConnection | None: ...

    @abstractmethod
    def save_canvas_connection(self, connection: CanvasConnection) -> None:
        """Insert or replace the user's connection."""

    @abstractmethod
    def delete_canvas_connection(self, user_id: str) -> None: ...

    @abstractmethod
    def get_canvas_link(self, course_id: str) -> CanvasLink | None: ...

    @abstractmethod
    def save_canvas_link(self, link: CanvasLink) -> None:
        """Insert or replace the course's link."""

    @abstractmethod
    def delete_canvas_link(self, course_id: str) -> None: ...

    @abstractmethod
    def claim_canvas_sync(self, course_id: str, synced_before: datetime, now: datetime) -> bool:
        """Atomically set synced_at to now if auto sync is on and it was last synced before
        `synced_before`. True means this caller should run the sync (no one else will)."""

    @abstractmethod
    def list_canvas_links_due(self, synced_before: datetime) -> list[CanvasLink]:
        """Links with auto sync on, last synced before a time (or never)."""

    # ---- chunks (RAG) ----

    @abstractmethod
    def list_chunks(self, material_id: str) -> list[Chunk]: ...

    @abstractmethod
    def material_outlines(self, course_id: str) -> dict[str, MaterialOutline]:
        """For each material with chunks, keyed by material id: the start of its first chunk and
        its distinct chunk headings in page order. Solution keys are left out."""

    @abstractmethod
    def add_chunks(self, chunks: list[Chunk]) -> None: ...

    @abstractmethod
    def delete_chunks(self, material_id: str) -> None:
        """Remove a material's chunks (before processing it again)."""

    @abstractmethod
    def search_chunks_by_embedding(
        self, course_id: str, embedding: list[float], limit: int, include_restricted: bool
    ) -> list[Chunk]:
        """Nearest chunks by cosine distance (Part 4, 'by meaning')."""

    @abstractmethod
    def search_chunks_by_keyword(
        self, course_id: str, query: str, limit: int, include_restricted: bool
    ) -> list[Chunk]:
        """Full-text search ranked by ts_rank (Part 4, 'by keyword')."""

    # ---- threads and messages ----

    @abstractmethod
    def get_thread(self, thread_id: str) -> Thread | None: ...

    @abstractmethod
    def list_threads(self, user_id: str, query: str | None) -> list[Thread]:
        """Newest first. `query` filters by title, case-insensitive."""

    @abstractmethod
    def create_thread(self, thread: Thread) -> Thread: ...

    @abstractmethod
    def touch_thread(self, thread_id: str, updated_at: datetime) -> None: ...

    @abstractmethod
    def rename_thread(self, thread_id: str, title: str) -> None: ...

    @abstractmethod
    def get_message(self, message_id: str) -> Message | None: ...

    @abstractmethod
    def list_messages(self, thread_id: str) -> list[Message]:
        """Oldest first."""

    @abstractmethod
    def add_message(self, message: Message) -> Message: ...

    # ---- flags ----

    @abstractmethod
    def add_flag(self, flag: Flag) -> Flag: ...

    @abstractmethod
    def count_flags_for_message(self, message_id: str) -> int: ...

    @abstractmethod
    def list_open_flags(self, course_id: str) -> list[Flag]:
        """One flag per message (the earliest), newest first."""

    @abstractmethod
    def list_course_flags(self, course_id: str) -> list[Flag]:
        """Every open flag in the course, oldest first."""

    @abstractmethod
    def mark_flags_seen(self, message_id: str) -> None:
        """The teacher opened this reply's reports."""

    # ---- stats ----

    @abstractmethod
    def count_student_messages(self, user_id: str, with_photo: bool = False) -> int:
        """Messages the student sent, across all their chats. `with_photo` counts image attachments."""

    @abstractmethod
    def count_assignment_threads(self, user_id: str) -> int:
        """Distinct assignments the student has chatted about."""

    @abstractmethod
    def course_activity(self, course_id: str, since: datetime) -> tuple[int, int]:
        """(student questions, distinct students asking) since a time. Teacher threads don't count."""

    @abstractmethod
    def list_recent_student_threads(self, course_id: str, since: datetime) -> list[Thread]:
        """Students' chats in a course that were active since a time (teacher chats left out)."""
