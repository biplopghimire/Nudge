"""Postgres + pgvector repository (local Postgres.app now, Supabase when deployed).

Turn it on with NUDGE_REPOSITORY=postgres and NUDGE_DATABASE_URL in .env, after
creating the tables (python -m scripts.db reset). Every method matches the
contract in repositories/base.py, and the API tests run against both this and
the in-memory repository.
"""

import json
from datetime import datetime, timedelta

import numpy as np
from pgvector.psycopg import register_vector
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg.types.string import TextLoader
from psycopg_pool import ConnectionPool

from app.domain import (
    Assignment,
    CanvasConnection,
    CanvasLink,
    Chunk,
    Citation,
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

SETTINGS_COLUMNS = ("hints_only", "use_solution_keys", "cite_materials", "deadline_reminders")

COURSE_COLUMNS = (
    "id, code, name, section, semester, teacher_id, join_code, office_hours, " + ", ".join(SETTINGS_COLUMNS)
)
MATERIAL_COLUMNS = (
    "id, course_id, title, kind, size_bytes, storage_path, restricted, status, uploaded_at, error, "
    "progress, stage, processing_started_at, help_level, summary, topics, label, date_in_file, "
    "course_content"
)
PENDING_SIGNUP_COLUMNS = "email, name, role, password_hash, code_hash, sent_at, attempts"
CHUNK_COLUMNS = "id, course_id, material_id, content, page, heading, restricted"
THREAD_COLUMNS = "id, user_id, course_id, title, updated_at, assignment_id, owner_role"
MESSAGE_COLUMNS = (
    "id, thread_id, role, content, created_at, attachment_path, attachment_type, attachment_source, citations, "
    "retry_of"
)
CANVAS_LINK_COLUMNS = (
    "course_id, canvas_course_id, canvas_course_name, auto_sync, synced_at, items, syllabus_hash, last_error"
)
FLAG_COLUMNS = "id, message_id, course_id, reason, created_at, note, status, correction, seen"


def configure_connection(conn: Connection) -> None:
    """pgvector types, and uuids as plain strings like the rest of the app uses."""
    register_vector(conn)
    conn.adapters.register_loader("uuid", TextLoader)


# ---- row -> domain ----

def _course(row: dict) -> Course:
    # A course the old code made during a deploy has no name until the next migration.
    row["name"] = row["name"] or row["code"]
    settings = CourseSettings(**{name: row.pop(name) for name in SETTINGS_COLUMNS})
    return Course(**row, settings=settings)


def _chunk(row: dict) -> Chunk:
    return Chunk(**row)


def _message(row: dict) -> Message:
    citations = [
        Citation(material_id=c["materialId"], title=c["title"], page=c.get("page")) for c in row.pop("citations")
    ]
    return Message(**row, citations=citations)


class PostgresRepository(Repository):
    def __init__(self, database_url: str, min_size: int = 1, max_size: int = 10):
        self.pool = ConnectionPool(
            database_url,
            min_size=min_size,
            max_size=max_size,
            kwargs={"row_factory": dict_row, "autocommit": True},
            configure=configure_connection,
            open=True,
        )

    def close(self) -> None:
        self.pool.close()

    def _all(self, sql: str, params: dict | None = None) -> list[dict]:
        with self.pool.connection() as conn:
            return conn.execute(sql, params or {}).fetchall()

    def _one(self, sql: str, params: dict | None = None) -> dict | None:
        with self.pool.connection() as conn:
            return conn.execute(sql, params or {}).fetchone()

    def _value(self, sql: str, params: dict | None = None):
        row = self._one(sql, params)
        return next(iter(row.values())) if row else None

    def _execute(self, sql: str, params: dict | None = None) -> None:
        with self.pool.connection() as conn:
            conn.execute(sql, params or {})

    # ---- users ----

    def get_user(self, user_id: str) -> User | None:
        row = self._one(
            "select id, name, email, role, department, notifications, created_at from users where id = %(id)s",
            {"id": user_id},
        )
        return User(**row) if row else None

    def get_user_by_email(self, email: str) -> User | None:
        row = self._one(
            "select id, name, email, role, department, notifications, created_at "
            "from users where lower(email) = lower(%(email)s)",
            {"email": email.strip()},
        )
        return User(**row) if row else None

    def create_user(self, user: User, password_hash: str | None) -> User:
        row = self._one(
            "insert into users (id, name, email, role, department, notifications, password_hash) "
            "values (%(id)s, %(name)s, %(email)s, %(role)s, %(department)s, %(notifications)s::jsonb, %(hash)s) "
            "returning id, name, email, role, department, notifications, created_at",
            {**user.__dict__, "notifications": json.dumps(user.notifications), "hash": password_hash},
        )
        return User(**row)

    def get_password_hash(self, user_id: str) -> str | None:
        return self._value("select password_hash from users where id = %(id)s", {"id": user_id})

    def update_user_notifications(self, user_id: str, changes: dict[str, bool]) -> dict[str, bool]:
        return self._value(
            "update users set notifications = notifications || %(changes)s::jsonb "
            "where id = %(id)s returning notifications",
            {"id": user_id, "changes": json.dumps(changes)},
        )

    # ---- sign-ups waiting for their code ----

    def get_pending_signup(self, email: str) -> PendingSignup | None:
        row = self._one(
            f"select {PENDING_SIGNUP_COLUMNS} from pending_signups where email = %(email)s", {"email": email}
        )
        return PendingSignup(**row) if row else None

    def save_pending_signup(self, pending: PendingSignup, last_sent_before: datetime) -> bool:
        self._execute(
            "delete from pending_signups where sent_at < %(day_ago)s",
            {"day_ago": pending.sent_at - timedelta(days=1)},
        )
        saved = self._one(
            f"insert into pending_signups ({PENDING_SIGNUP_COLUMNS}) "
            "values (%(email)s, %(name)s, %(role)s, %(password_hash)s, %(code_hash)s, %(sent_at)s, %(attempts)s) "
            "on conflict (email) do update set name = excluded.name, role = excluded.role, "
            "password_hash = excluded.password_hash, code_hash = excluded.code_hash, "
            "sent_at = excluded.sent_at, attempts = excluded.attempts "
            "where pending_signups.sent_at <= %(last_sent_before)s returning email",
            {**pending.__dict__, "last_sent_before": last_sent_before},
        )
        return saved is not None

    def update_pending_signup(self, email: str, name: str, role: Role) -> None:
        self._execute(
            "update pending_signups set name = %(name)s, role = %(role)s where email = %(email)s",
            {"email": email, "name": name, "role": role},
        )

    def set_code_sent_at(self, email: str, sent_at: datetime) -> None:
        self._execute(
            "update pending_signups set sent_at = %(sent_at)s where email = %(email)s",
            {"email": email, "sent_at": sent_at},
        )

    def claim_code_attempt(self, email: str, max_attempts: int) -> PendingSignup | None:
        row = self._one(
            "update pending_signups set attempts = attempts + 1 "
            f"where email = %(email)s and attempts < %(max)s returning {PENDING_SIGNUP_COLUMNS}",
            {"email": email, "max": max_attempts},
        )
        return PendingSignup(**row) if row else None

    def delete_pending_signup(self, email: str, code_hash: str) -> bool:
        row = self._one(
            "delete from pending_signups where email = %(email)s and code_hash = %(code_hash)s returning email",
            {"email": email, "code_hash": code_hash},
        )
        return row is not None

    # ---- courses ----

    def get_course(self, course_id: str) -> Course | None:
        row = self._one(f"select {COURSE_COLUMNS} from courses where id = %(id)s", {"id": course_id})
        return _course(row) if row else None

    def get_course_by_join_code(self, join_code: str) -> Course | None:
        row = self._one(
            f"select {COURSE_COLUMNS} from courses where join_code = upper(%(code)s)",
            {"code": join_code.strip()},
        )
        return _course(row) if row else None

    def list_courses_for_student(self, user_id: str) -> list[Course]:
        rows = self._all(
            f"select {', '.join('c.' + c.strip() for c in COURSE_COLUMNS.split(','))} "
            "from enrollments e join courses c on c.id = e.course_id "
            "where e.user_id = %(id)s order by e.joined_at, c.code",
            {"id": user_id},
        )
        return [_course(r) for r in rows]

    def list_courses_for_teacher(self, teacher_id: str) -> list[Course]:
        rows = self._all(
            f"select {COURSE_COLUMNS} from courses where teacher_id = %(id)s order by code, section",
            {"id": teacher_id},
        )
        return [_course(r) for r in rows]

    def create_course(self, course: Course) -> Course:
        params = {
            "id": course.id,
            "code": course.code,
            "name": course.name,
            "section": course.section,
            "semester": course.semester,
            "teacher_id": course.teacher_id,
            "join_code": course.join_code,
            "office_hours": course.office_hours,
            **{name: getattr(course.settings, name) for name in SETTINGS_COLUMNS},
        }
        self._execute(
            f"insert into courses ({', '.join(params)}) values ({', '.join(f'%({k})s' for k in params)})",
            params,
        )
        return course

    def rename_course(self, course_id: str, name: str) -> None:
        self._execute("update courses set name = %(name)s where id = %(id)s", {"name": name, "id": course_id})

    def update_course_settings(self, course_id: str, changes: dict[str, bool]) -> CourseSettings:
        changes = {k: v for k, v in changes.items() if k in SETTINGS_COLUMNS}
        assignments = ", ".join(f"{k} = %({k})s" for k in changes) or "id = id"
        row = self._one(
            f"update courses set {assignments} where id = %(id)s returning {', '.join(SETTINGS_COLUMNS)}",
            {**changes, "id": course_id},
        )
        return CourseSettings(**row)

    # ---- enrollments ----

    def is_enrolled(self, user_id: str, course_id: str) -> bool:
        return bool(
            self._one(
                "select 1 from enrollments where user_id = %(u)s and course_id = %(c)s",
                {"u": user_id, "c": course_id},
            )
        )

    def enroll(self, user_id: str, course_id: str) -> None:
        self._execute(
            "insert into enrollments (user_id, course_id) values (%(u)s, %(c)s) on conflict do nothing",
            {"u": user_id, "c": course_id},
        )

    def count_students(self, course_id: str) -> int:
        return self._value("select count(*) from enrollments where course_id = %(c)s", {"c": course_id})

    # ---- materials ----

    def get_material(self, material_id: str) -> Material | None:
        row = self._one(f"select {MATERIAL_COLUMNS} from materials where id = %(id)s", {"id": material_id})
        return Material(**row) if row else None

    def list_materials(self, course_id: str, include_restricted: bool) -> list[Material]:
        rows = self._all(
            f"select {MATERIAL_COLUMNS} from materials "
            "where course_id = %(c)s and (%(r)s or not restricted) order by uploaded_at, title",
            {"c": course_id, "r": include_restricted},
        )
        return [Material(**r) for r in rows]

    def count_materials(self, course_id: str) -> int:
        return self._value("select count(*) from materials where course_id = %(c)s", {"c": course_id})

    def create_material(self, material: Material) -> Material:
        row = self._one(
            "insert into materials (id, course_id, title, kind, size_bytes, storage_path, restricted, status, "
            "uploaded_at, help_level) values (%(id)s, %(course_id)s, %(title)s, %(kind)s, %(size_bytes)s, "
            "%(storage_path)s, %(restricted)s, %(status)s, coalesce(%(uploaded_at)s, now()), %(help_level)s) "
            f"returning {MATERIAL_COLUMNS}",
            material.__dict__,
        )
        return Material(**row)

    def set_material_summary(self, material_id: str, summary: MaterialSummary) -> None:
        self._execute(
            "update materials set summary = %(s)s, topics = %(t)s, label = %(l)s, date_in_file = %(d)s, "
            "course_content = %(c)s where id = %(id)s",
            {"s": summary.summary, "t": list(summary.topics), "l": summary.label, "d": summary.date_in_file,
             "c": summary.course_content, "id": material_id},
        )

    def set_material_help(self, material_id: str, help_level: str | None, restricted: bool) -> None:
        with self.pool.connection() as conn, conn.transaction():
            conn.execute(
                "update materials set help_level = %(l)s, restricted = %(r)s where id = %(id)s",
                {"l": help_level, "r": restricted, "id": material_id},
            )
            conn.execute("update chunks set restricted = %(r)s where material_id = %(id)s",
                         {"r": restricted, "id": material_id})

    def set_material_status(self, material_id: str, status: MaterialStatus, error: str | None = None) -> None:
        self._execute(
            "update materials set status = %(s)s, error = %(e)s, "
            "progress = case when %(s)s = 'ready' then 100 else progress end where id = %(id)s",
            {"s": status, "e": error, "id": material_id},
        )

    def start_processing(self, material_id: str) -> None:
        self._execute(
            "update materials set status = 'processing', error = null, progress = 0, "
            "stage = 'Waiting to start', processing_started_at = now() where id = %(id)s",
            {"id": material_id},
        )

    def set_material_progress(self, material_id: str, progress: int, stage: str) -> None:
        self._execute(
            "update materials set progress = %(p)s, stage = %(st)s where id = %(id)s",
            {"p": progress, "st": stage, "id": material_id},
        )

    # ---- assignments ----

    def get_assignment(self, assignment_id: str) -> Assignment | None:
        row = self._one(
            "select id, course_id, title, short_title, material_id, due_at from assignments where id = %(id)s",
            {"id": assignment_id},
        )
        return Assignment(**row) if row else None

    def list_assignments(self, course_id: str) -> list[Assignment]:
        rows = self._all(
            "select id, course_id, title, short_title, material_id, due_at from assignments "
            "where course_id = %(c)s order by due_at nulls last, title",
            {"c": course_id},
        )
        return [Assignment(**r) for r in rows]

    def create_assignment(self, assignment: Assignment) -> Assignment:
        self._execute(
            "insert into assignments (id, course_id, title, short_title, material_id, due_at) "
            "values (%(id)s, %(course_id)s, %(title)s, %(short_title)s, %(material_id)s, %(due_at)s)",
            assignment.__dict__,
        )
        return assignment

    def update_assignment(self, assignment: Assignment) -> None:
        self._execute(
            "update assignments set title = %(title)s, short_title = %(short_title)s, due_at = %(due_at)s, "
            "material_id = %(material_id)s where id = %(id)s",
            assignment.__dict__,
        )

    # ---- Canvas ----

    def get_canvas_connection(self, user_id: str) -> CanvasConnection | None:
        row = self._one(
            "select user_id, base_url, token_ciphertext, canvas_user_name, connected_at "
            "from canvas_connections where user_id = %(u)s",
            {"u": user_id},
        )
        return CanvasConnection(**row) if row else None

    def save_canvas_connection(self, connection: CanvasConnection) -> None:
        self._execute(
            "insert into canvas_connections (user_id, base_url, token_ciphertext, canvas_user_name, connected_at) "
            "values (%(user_id)s, %(base_url)s, %(token_ciphertext)s, %(canvas_user_name)s, "
            "coalesce(%(connected_at)s, now())) "
            "on conflict (user_id) do update set base_url = excluded.base_url, "
            "token_ciphertext = excluded.token_ciphertext, canvas_user_name = excluded.canvas_user_name, "
            "connected_at = excluded.connected_at",
            connection.__dict__,
        )

    def delete_canvas_connection(self, user_id: str) -> None:
        self._execute("delete from canvas_connections where user_id = %(u)s", {"u": user_id})

    def get_canvas_link(self, course_id: str) -> CanvasLink | None:
        row = self._one(f"select {CANVAS_LINK_COLUMNS} from canvas_links where course_id = %(c)s", {"c": course_id})
        return CanvasLink(**row) if row else None

    def save_canvas_link(self, link: CanvasLink) -> None:
        self._execute(
            f"insert into canvas_links ({CANVAS_LINK_COLUMNS}) values (%(course_id)s, %(canvas_course_id)s, "
            "%(canvas_course_name)s, %(auto_sync)s, %(synced_at)s, %(items)s::jsonb, %(syllabus_hash)s, "
            "%(last_error)s) on conflict (course_id) do update set canvas_course_id = excluded.canvas_course_id, "
            "canvas_course_name = excluded.canvas_course_name, auto_sync = excluded.auto_sync, "
            "synced_at = excluded.synced_at, items = excluded.items, syllabus_hash = excluded.syllabus_hash, "
            "last_error = excluded.last_error",
            {**link.__dict__, "items": json.dumps(link.items)},
        )

    def delete_canvas_link(self, course_id: str) -> None:
        self._execute("delete from canvas_links where course_id = %(c)s", {"c": course_id})

    def claim_canvas_sync(self, course_id: str, synced_before: datetime, now: datetime) -> bool:
        return self._one(
            "update canvas_links set synced_at = %(now)s where course_id = %(c)s and auto_sync "
            "and (synced_at is null or synced_at < %(before)s) returning course_id",
            {"c": course_id, "before": synced_before, "now": now},
        ) is not None

    def list_canvas_links_due(self, synced_before: datetime) -> list[CanvasLink]:
        rows = self._all(
            f"select {CANVAS_LINK_COLUMNS} from canvas_links "
            "where auto_sync and (synced_at is null or synced_at < %(before)s)",
            {"before": synced_before},
        )
        return [CanvasLink(**r) for r in rows]

    # ---- chunks ----

    def list_chunks(self, material_id: str) -> list[Chunk]:
        rows = self._all(
            f"select {CHUNK_COLUMNS}, embedding from chunks where material_id = %(m)s order by page nulls first, id",
            {"m": material_id},
        )
        for row in rows:
            row["embedding"] = row["embedding"].to_list() if row["embedding"] is not None else None
        return [_chunk(r) for r in rows]

    def material_outlines(self, course_id: str) -> dict[str, MaterialOutline]:
        params = {"c": course_id, "n": OPENING_CHARS}
        openings = self._all(
            """
            select distinct on (material_id) material_id::text as material_id, left(content, %(n)s) as opening
            from chunks where course_id = %(c)s and not restricted
            order by material_id, page nulls first, id
            """,
            params,
        )
        outlines = {r["material_id"]: MaterialOutline(opening=r["opening"]) for r in openings}
        headings = self._all(
            """
            select material_id::text as material_id, heading
            from chunks where course_id = %(c)s and not restricted and heading is not null
            group by material_id, heading
            order by material_id, min(page) nulls first
            """,
            params,
        )
        for r in headings:
            outlines.setdefault(r["material_id"], MaterialOutline()).headings.append(r["heading"])
        return outlines

    def add_chunks(self, chunks: list[Chunk]) -> None:
        if not chunks:
            return
        with self.pool.connection() as conn, conn.cursor() as cur:
            cur.executemany(
                "insert into chunks (id, course_id, material_id, page, heading, content, restricted, embedding) "
                "values (%(id)s, %(course_id)s, %(material_id)s, %(page)s, %(heading)s, %(content)s, "
                "%(restricted)s, %(embedding)s)",
                [{**c.__dict__, "embedding": np.array(c.embedding, dtype=np.float32)} for c in chunks],
            )

    def delete_chunks(self, material_id: str) -> None:
        self._execute("delete from chunks where material_id = %(m)s", {"m": material_id})

    def search_chunks_by_embedding(
        self, course_id: str, embedding: list[float], limit: int, include_restricted: bool
    ) -> list[Chunk]:
        rows = self._all(
            f"select {CHUNK_COLUMNS} from chunks "
            "where course_id = %(c)s and (%(r)s or not restricted) "
            "order by embedding <=> %(e)s limit %(limit)s",
            {
                "c": course_id,
                "r": include_restricted,
                "e": np.array(embedding, dtype=np.float32),
                "limit": limit,
            },
        )
        return [_chunk(r) for r in rows]

    def search_chunks_by_keyword(
        self, course_id: str, query: str, limit: int, include_restricted: bool
    ) -> list[Chunk]:
        # websearch_to_tsquery ANDs the words, which misses most chat questions.
        # OR them instead so any shared word counts, then rank by how well they match.
        rows = self._all(
            f"""
            with q as (
              select to_tsquery('simple', string_agg(quote_literal(lexeme), ' | ')) as query
              from unnest(to_tsvector('english', %(q)s)) as t(lexeme)
            )
            select {', '.join('c.' + c.strip() for c in CHUNK_COLUMNS.split(','))}
            from chunks c, q
            where q.query is not null
              and c.course_id = %(c)s and (%(r)s or not c.restricted)
              and c.search @@ q.query
            order by ts_rank(c.search, q.query) desc
            limit %(limit)s
            """,
            {"q": query, "c": course_id, "r": include_restricted, "limit": limit},
        )
        return [_chunk(r) for r in rows]

    # ---- threads and messages ----

    def get_thread(self, thread_id: str) -> Thread | None:
        row = self._one(f"select {THREAD_COLUMNS} from threads where id = %(id)s", {"id": thread_id})
        return Thread(**row) if row else None

    def list_threads(self, user_id: str, query: str | None) -> list[Thread]:
        rows = self._all(
            f"select {THREAD_COLUMNS} from threads where user_id = %(u)s "
            "and (%(q)s::text is null or title ilike '%%' || %(q)s || '%%') order by updated_at desc",
            {"u": user_id, "q": query or None},
        )
        return [Thread(**r) for r in rows]

    def create_thread(self, thread: Thread) -> Thread:
        self._execute(
            "insert into threads (id, user_id, course_id, title, updated_at, assignment_id, owner_role) "
            "values (%(id)s, %(user_id)s, %(course_id)s, %(title)s, %(updated_at)s, %(assignment_id)s, "
            "%(owner_role)s)",
            thread.__dict__,
        )
        return thread

    def touch_thread(self, thread_id: str, updated_at: datetime) -> None:
        self._execute("update threads set updated_at = %(t)s where id = %(id)s", {"t": updated_at, "id": thread_id})

    def rename_thread(self, thread_id: str, title: str) -> None:
        self._execute("update threads set title = %(t)s where id = %(id)s", {"t": title, "id": thread_id})

    def get_message(self, message_id: str) -> Message | None:
        row = self._one(f"select {MESSAGE_COLUMNS} from messages where id = %(id)s", {"id": message_id})
        return _message(row) if row else None

    def list_messages(self, thread_id: str) -> list[Message]:
        rows = self._all(
            f"select {MESSAGE_COLUMNS} from messages where thread_id = %(t)s order by created_at, seq",
            {"t": thread_id},
        )
        return [_message(r) for r in rows]

    def add_message(self, message: Message) -> Message:
        citations = [{"materialId": c.material_id, "title": c.title, "page": c.page} for c in message.citations]
        self._execute(
            "insert into messages (id, thread_id, role, content, created_at, attachment_path, attachment_type, "
            "attachment_source, citations, retry_of) values (%(id)s, %(thread_id)s, %(role)s, %(content)s, "
            "%(created_at)s, %(attachment_path)s, %(attachment_type)s, %(attachment_source)s, %(citations)s::jsonb, "
            "%(retry_of)s)",
            {**message.__dict__, "citations": json.dumps(citations)},
        )
        return message

    # ---- flags ----

    def add_flag(self, flag: Flag) -> Flag:
        self._execute(
            "insert into flags (id, message_id, course_id, reason, created_at, note, status, correction, seen) "
            "values (%(id)s, %(message_id)s, %(course_id)s, %(reason)s, %(created_at)s, %(note)s, %(status)s, "
            "%(correction)s, %(seen)s)",
            flag.__dict__,
        )
        return flag

    def count_flags_for_message(self, message_id: str) -> int:
        return self._value("select count(*) from flags where message_id = %(m)s", {"m": message_id})

    def list_open_flags(self, course_id: str) -> list[Flag]:
        rows = self._all(
            f"""
            select * from (
              select distinct on (message_id) {FLAG_COLUMNS} from flags
              where course_id = %(c)s and status = 'open'
              order by message_id, created_at
            ) first_flags order by created_at desc
            """,
            {"c": course_id},
        )
        return [Flag(**r) for r in rows]

    def list_course_flags(self, course_id: str) -> list[Flag]:
        rows = self._all(
            f"select {FLAG_COLUMNS} from flags where course_id = %(c)s and status = 'open' order by created_at",
            {"c": course_id},
        )
        return [Flag(**r) for r in rows]

    def mark_flags_seen(self, message_id: str) -> None:
        self._execute("update flags set seen = true where message_id = %(m)s", {"m": message_id})

    # ---- stats ----

    def count_student_messages(self, user_id: str, with_photo: bool = False) -> int:
        return self._value(
            "select count(*) from messages m join threads t on t.id = m.thread_id "
            "where t.user_id = %(u)s and m.role = 'student' "
            "and (not %(photo)s or m.attachment_type = 'image')",
            {"u": user_id, "photo": with_photo},
        )

    def count_assignment_threads(self, user_id: str) -> int:
        return self._value(
            "select count(distinct assignment_id) from threads where user_id = %(u)s and assignment_id is not null",
            {"u": user_id},
        )

    def course_activity(self, course_id: str, since: datetime) -> tuple[int, int]:
        row = self._one(
            "select count(*) as questions, count(distinct t.user_id) as students "
            "from messages m join threads t on t.id = m.thread_id "
            "where t.course_id = %(c)s and t.owner_role = 'student' and m.role = 'student' "
            "and m.created_at >= %(since)s",
            {"c": course_id, "since": since},
        )
        return row["questions"], row["students"]

    def list_recent_student_threads(self, course_id: str, since: datetime) -> list[Thread]:
        rows = self._all(
            f"select {THREAD_COLUMNS} from threads where course_id = %(c)s and owner_role = 'student' "
            "and updated_at >= %(since)s",
            {"c": course_id, "since": since},
        )
        return [Thread(**r) for r in rows]
