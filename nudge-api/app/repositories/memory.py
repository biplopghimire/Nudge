"""In-memory repository used while the backend is mocked.

Data lives in plain dicts and is reset to the seed (seed.py) on every restart.
Search is deliberately simple: "by meaning" returns the course's chunks in
order and "by keyword" matches words, which is enough to exercise the RAG flow.
"""

import copy
import re
import threading
from dataclasses import replace
from datetime import UTC, datetime, timedelta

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
from app.repositories.base import OPENING_CHARS, Repository
from app.repositories.seed import SeedData, default_seed


class InMemoryRepository(Repository):
    def __init__(self, seed: SeedData | None = None):
        seed = copy.deepcopy(seed) if seed else default_seed()
        self._lock = threading.RLock()
        self.users = {u.id: u for u in seed.users}
        self.password_hashes: dict[str, str | None] = {}
        self.pending_signups: dict[str, PendingSignup] = {}
        self.courses = {c.id: c for c in seed.courses}
        self.enrollments: list[tuple[str, str]] = list(seed.enrollments)
        self.materials = {m.id: m for m in seed.materials}
        self.assignments = {a.id: a for a in seed.assignments}
        self.chunks = {c.id: c for c in seed.chunks}
        self.threads = {t.id: t for t in seed.threads}
        self.messages = {m.id: m for m in seed.messages}
        self.flags = {f.id: f for f in seed.flags}
        self.canvas_connections: dict[str, CanvasConnection] = {}
        self.canvas_links: dict[str, CanvasLink] = {}

    # ---- users ----

    def get_user(self, user_id: str) -> User | None:
        return self.users.get(user_id)

    def get_user_by_email(self, email: str) -> User | None:
        email = email.strip().lower()
        return next((u for u in self.users.values() if u.email.lower() == email), None)

    def create_user(self, user: User, password_hash: str | None) -> User:
        with self._lock:
            if self.get_user_by_email(user.email):
                raise ValueError(f"Email already in use: {user.email}")
            self.users[user.id] = user
            self.password_hashes[user.id] = password_hash
            return user

    def get_password_hash(self, user_id: str) -> str | None:
        return self.password_hashes.get(user_id)

    def update_user_notifications(self, user_id: str, changes: dict[str, bool]) -> dict[str, bool]:
        with self._lock:
            user = self.users[user_id]
            user.notifications = {**user.notifications, **changes}
            return dict(user.notifications)

    # ---- sign-ups waiting for their code ----

    def get_pending_signup(self, email: str) -> PendingSignup | None:
        pending = self.pending_signups.get(email)
        return replace(pending) if pending else None

    def save_pending_signup(self, pending: PendingSignup, last_sent_before: datetime) -> bool:
        with self._lock:
            day_ago = pending.sent_at - timedelta(days=1)
            self.pending_signups = {e: p for e, p in self.pending_signups.items() if p.sent_at >= day_ago}
            current = self.pending_signups.get(pending.email)
            if current and current.sent_at > last_sent_before:
                return False
            self.pending_signups[pending.email] = replace(pending)
            return True

    def update_pending_signup(self, email: str, name: str, role: Role) -> None:
        with self._lock:
            if pending := self.pending_signups.get(email):
                pending.name, pending.role = name, role

    def set_code_sent_at(self, email: str, sent_at: datetime) -> None:
        with self._lock:
            if pending := self.pending_signups.get(email):
                pending.sent_at = sent_at

    def claim_code_attempt(self, email: str, max_attempts: int) -> PendingSignup | None:
        with self._lock:
            pending = self.pending_signups.get(email)
            if not pending or pending.attempts >= max_attempts:
                return None
            pending.attempts += 1
            return replace(pending)

    def delete_pending_signup(self, email: str, code_hash: str) -> bool:
        with self._lock:
            pending = self.pending_signups.get(email)
            if not pending or pending.code_hash != code_hash:
                return False
            del self.pending_signups[email]
            return True

    # ---- courses ----

    def get_course(self, course_id: str) -> Course | None:
        return self.courses.get(course_id)

    def get_course_by_join_code(self, join_code: str) -> Course | None:
        join_code = join_code.strip().upper()
        return next((c for c in self.courses.values() if c.join_code == join_code), None)

    def list_courses_for_student(self, user_id: str) -> list[Course]:
        return [self.courses[cid] for uid, cid in self.enrollments if uid == user_id]

    def list_courses_for_teacher(self, teacher_id: str) -> list[Course]:
        return [c for c in self.courses.values() if c.teacher_id == teacher_id]

    def create_course(self, course: Course) -> Course:
        with self._lock:
            self.courses[course.id] = course
            return course

    def rename_course(self, course_id: str, name: str) -> None:
        with self._lock:
            self.courses[course_id].name = name

    def update_course_settings(self, course_id: str, changes: dict[str, bool]) -> CourseSettings:
        with self._lock:
            course = self.courses[course_id]
            course.settings = replace(course.settings, **changes)
            return course.settings

    # ---- enrollments ----

    def is_enrolled(self, user_id: str, course_id: str) -> bool:
        return (user_id, course_id) in self.enrollments

    def enroll(self, user_id: str, course_id: str) -> None:
        with self._lock:
            if (user_id, course_id) not in self.enrollments:
                self.enrollments.append((user_id, course_id))

    def count_students(self, course_id: str) -> int:
        return sum(1 for _, cid in self.enrollments if cid == course_id)

    # ---- materials ----

    def get_material(self, material_id: str) -> Material | None:
        return self.materials.get(material_id)

    def list_materials(self, course_id: str, include_restricted: bool) -> list[Material]:
        return [
            m
            for m in self.materials.values()
            if m.course_id == course_id and (include_restricted or not m.restricted)
        ]

    def count_materials(self, course_id: str) -> int:
        return len(self.list_materials(course_id, include_restricted=True))

    def create_material(self, material: Material) -> Material:
        with self._lock:
            self.materials[material.id] = material
            return material

    def set_material_help(self, material_id: str, help_level: str | None, restricted: bool) -> None:
        with self._lock:
            self.materials[material_id].help_level = help_level
            self.materials[material_id].restricted = restricted
            for chunk in self.chunks.values():
                if chunk.material_id == material_id:
                    chunk.restricted = restricted

    def set_material_status(self, material_id: str, status: MaterialStatus, error: str | None = None) -> None:
        with self._lock:
            self.materials[material_id].status = status
            self.materials[material_id].error = error
            if status == "ready":
                self.materials[material_id].progress = 100

    # ---- assignments ----

    def get_assignment(self, assignment_id: str) -> Assignment | None:
        return self.assignments.get(assignment_id)

    def list_assignments(self, course_id: str) -> list[Assignment]:
        items = [a for a in self.assignments.values() if a.course_id == course_id]
        return sorted(items, key=lambda a: (a.due_at is None, a.due_at or datetime.max))

    def create_assignment(self, assignment: Assignment) -> Assignment:
        with self._lock:
            self.assignments[assignment.id] = assignment
            return assignment

    def update_assignment(self, assignment: Assignment) -> None:
        with self._lock:
            self.assignments[assignment.id] = replace(assignment)

    # ---- Canvas ----

    def get_canvas_connection(self, user_id: str) -> CanvasConnection | None:
        connection = self.canvas_connections.get(user_id)
        return replace(connection) if connection else None

    def save_canvas_connection(self, connection: CanvasConnection) -> None:
        with self._lock:
            self.canvas_connections[connection.user_id] = replace(connection)

    def delete_canvas_connection(self, user_id: str) -> None:
        with self._lock:
            self.canvas_connections.pop(user_id, None)

    def get_canvas_link(self, course_id: str) -> CanvasLink | None:
        link = self.canvas_links.get(course_id)
        return replace(link, items=dict(link.items)) if link else None

    def save_canvas_link(self, link: CanvasLink) -> None:
        with self._lock:
            self.canvas_links[link.course_id] = replace(link, items=dict(link.items))

    def delete_canvas_link(self, course_id: str) -> None:
        with self._lock:
            self.canvas_links.pop(course_id, None)

    def claim_canvas_sync(self, course_id: str, synced_before: datetime, now: datetime) -> bool:
        with self._lock:
            link = self.canvas_links.get(course_id)
            if not link or not link.auto_sync or (link.synced_at and link.synced_at >= synced_before):
                return False
            link.synced_at = now
            return True

    def list_canvas_links_due(self, synced_before: datetime) -> list[CanvasLink]:
        return [
            replace(link, items=dict(link.items))
            for link in self.canvas_links.values()
            if link.auto_sync and (not link.synced_at or link.synced_at < synced_before)
        ]

    # ---- chunks ----

    def list_chunks(self, material_id: str) -> list[Chunk]:
        return [c for c in self.chunks.values() if c.material_id == material_id]

    def material_outlines(self, course_id: str) -> dict[str, MaterialOutline]:
        chunks = sorted(
            (c for c in self.chunks.values() if c.course_id == course_id and not c.restricted),
            key=lambda c: (c.page or 0, c.id),
        )
        outlines: dict[str, MaterialOutline] = {}
        for chunk in chunks:
            outline = outlines.setdefault(chunk.material_id, MaterialOutline(opening=chunk.content[:OPENING_CHARS]))
            if chunk.heading and chunk.heading not in outline.headings:
                outline.headings.append(chunk.heading)
        return outlines

    def add_chunks(self, chunks: list[Chunk]) -> None:
        with self._lock:
            for chunk in chunks:
                self.chunks[chunk.id] = chunk

    def start_processing(self, material_id: str) -> None:
        with self._lock:
            material = self.materials[material_id]
            material.status = "processing"
            material.error = None
            material.progress = 0
            material.stage = "Waiting to start"
            material.processing_started_at = datetime.now(UTC)

    def set_material_progress(self, material_id: str, progress: int, stage: str) -> None:
        with self._lock:
            self.materials[material_id].progress = progress
            self.materials[material_id].stage = stage

    def set_material_summary(self, material_id: str, summary: MaterialSummary) -> None:
        with self._lock:
            material = self.materials[material_id]
            material.summary, material.topics = summary.summary, list(summary.topics)
            material.label, material.date_in_file = summary.label, summary.date_in_file
            material.course_content = summary.course_content

    def delete_chunks(self, material_id: str) -> None:
        with self._lock:
            self.chunks = {k: c for k, c in self.chunks.items() if c.material_id != material_id}

    def _course_chunks(self, course_id: str, include_restricted: bool) -> list[Chunk]:
        return [
            c
            for c in self.chunks.values()
            if c.course_id == course_id and (include_restricted or not c.restricted)
        ]

    def search_chunks_by_embedding(
        self, course_id: str, embedding: list[float], limit: int, include_restricted: bool
    ) -> list[Chunk]:
        # Mock embeddings carry no meaning, so return chunks in insertion order.
        return self._course_chunks(course_id, include_restricted)[:limit]

    def search_chunks_by_keyword(
        self, course_id: str, query: str, limit: int, include_restricted: bool
    ) -> list[Chunk]:
        words = {w for w in re.findall(r"\w+", query.lower()) if len(w) > 2}
        if not words:
            return []
        scored = []
        for chunk in self._course_chunks(course_id, include_restricted):
            text = f"{chunk.heading or ''} {chunk.content}".lower()
            score = sum(text.count(w) for w in words)
            if score:
                scored.append((score, chunk))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [chunk for _, chunk in scored[:limit]]

    # ---- threads and messages ----

    def get_thread(self, thread_id: str) -> Thread | None:
        return self.threads.get(thread_id)

    def list_threads(self, user_id: str, query: str | None) -> list[Thread]:
        items = [t for t in self.threads.values() if t.user_id == user_id]
        if query:
            items = [t for t in items if query.lower() in t.title.lower()]
        return sorted(items, key=lambda t: t.updated_at, reverse=True)

    def create_thread(self, thread: Thread) -> Thread:
        with self._lock:
            self.threads[thread.id] = thread
            return thread

    def touch_thread(self, thread_id: str, updated_at: datetime) -> None:
        with self._lock:
            self.threads[thread_id].updated_at = updated_at

    def rename_thread(self, thread_id: str, title: str) -> None:
        with self._lock:
            self.threads[thread_id].title = title

    def get_message(self, message_id: str) -> Message | None:
        return self.messages.get(message_id)

    def list_messages(self, thread_id: str) -> list[Message]:
        items = [m for m in self.messages.values() if m.thread_id == thread_id]
        return sorted(items, key=lambda m: m.created_at)

    def add_message(self, message: Message) -> Message:
        with self._lock:
            self.messages[message.id] = message
            return message

    # ---- flags ----

    def add_flag(self, flag: Flag) -> Flag:
        with self._lock:
            self.flags[flag.id] = flag
            return flag

    def count_flags_for_message(self, message_id: str) -> int:
        return sum(1 for f in self.flags.values() if f.message_id == message_id)

    def list_open_flags(self, course_id: str) -> list[Flag]:
        first_per_message: dict[str, Flag] = {}
        for flag in sorted(self.flags.values(), key=lambda f: f.created_at):
            if flag.course_id == course_id and flag.status == "open":
                first_per_message.setdefault(flag.message_id, flag)
        return sorted(first_per_message.values(), key=lambda f: f.created_at, reverse=True)

    def list_course_flags(self, course_id: str) -> list[Flag]:
        flags = [f for f in self.flags.values() if f.course_id == course_id and f.status == "open"]
        return sorted(flags, key=lambda f: f.created_at)

    def mark_flags_seen(self, message_id: str) -> None:
        with self._lock:
            for flag in self.flags.values():
                if flag.message_id == message_id:
                    flag.seen = True

    # ---- stats ----

    def _student_messages(self, user_id: str) -> list[Message]:
        thread_ids = {t.id for t in self.threads.values() if t.user_id == user_id}
        return [m for m in self.messages.values() if m.thread_id in thread_ids and m.role == "student"]

    def count_student_messages(self, user_id: str, with_photo: bool = False) -> int:
        return sum(
            1 for m in self._student_messages(user_id) if not with_photo or m.attachment_type == "image"
        )

    def count_assignment_threads(self, user_id: str) -> int:
        return len(
            {t.assignment_id for t in self.threads.values() if t.user_id == user_id and t.assignment_id}
        )

    def course_activity(self, course_id: str, since: datetime) -> tuple[int, int]:
        threads = {
            t.id: t for t in self.threads.values() if t.course_id == course_id and t.owner_role == "student"
        }
        questions = [
            m
            for m in self.messages.values()
            if m.thread_id in threads and m.role == "student" and m.created_at >= since
        ]
        students = {threads[m.thread_id].user_id for m in questions}
        return len(questions), len(students)

    def list_recent_student_threads(self, course_id: str, since: datetime) -> list[Thread]:
        return [
            t
            for t in self.threads.values()
            if t.course_id == course_id and t.owner_role == "student" and t.updated_at >= since
        ]
