"""Canvas: connect a teacher's account, preview and import a Canvas course, keep it in sync.

Connecting: the teacher makes an access token in Canvas (Account > Settings > New access
token) and sends it with their Canvas address. Nudge checks it, encrypts it and keeps it
per teacher. Nudge only ever reads from Canvas.

Previewing (GET /teacher/canvas/courses/{id}/preview): every file, page and assignment in
the Canvas course, as items (services/canvas_items.py) with a tag (what it is, which sets
how Nudge helps with it), whether students can open it yet, and links for a thumbnail and
a full preview that work without logging in for a few hours.

Importing (POST /teacher/courses/{courseId}/canvas/import):
- the syllabus page becomes Syllabus.html (course info: Nudge answers directly),
- files become materials (downloaded in the background, then read like uploads),
- pages become materials (their text),
- assignments become deadlines, and their instructions become a material linked to the
  assignment, so chats about it know what it asks and how strict to be.
Each material gets the help level of its tag; solution keys are restricted (hidden from
students, never quoted or mentioned). Only items students can already open come in;
solution keys are the exception.

The import links the Nudge course to the Canvas course and remembers every item it saw,
including the ones the teacher left out. Syncing (by hand, or automatically with auto sync)
brings in only what is new since and has been published, updates changed due dates, and
reads the syllabus again when it changed. Left-out items and solution keys never come in
by sync. Auto sync runs when someone opens the course, at most every
NUDGE_CANVAS_SYNC_MINUTES, and from POST /canvas/sync-due (for a scheduler).
"""

import hashlib
import html
import ipaddress
import json
import logging
import mimetypes
import re
import threading
from dataclasses import dataclass, field
from datetime import timedelta
from urllib.parse import urlsplit

from app.config import Settings
from app.domain import Assignment, CanvasConnection, CanvasLink, Course, Material, User
from app.errors import ApiError, bad_request, not_found
from app.integrations.canvas import (
    CanvasAssignment,
    CanvasClient,
    CanvasCourse,
    CanvasError,
    CanvasForbidden,
    CanvasNotFound,
    CanvasUnauthorized,
    build_canvas_client,
)
from app.integrations.secrets import SecretBox
from app.integrations.storage import StorageClient
from app.integrations.thumbnails import render_thumbnail
from app.repositories.base import Repository
from app.schemas.canvas import (
    CanvasConnectionOut,
    CanvasConnectionResponse,
    CanvasCourseOut,
    CanvasCoursesResponse,
    CanvasImportRequest,
    CanvasImportResponse,
    CanvasItemOut,
    CanvasLinkOut,
    CanvasLinkResponse,
    CanvasModuleOut,
    CanvasPreviewResponse,
    CanvasSyllabusOut,
    CanvasSyncResponse,
)
from app.services.canvas_items import (
    GRADES_REASON,
    SYLLABUS_KEY,
    TAG_KIND,
    TAG_LEVEL,
    THUMBNAIL_TYPES,
    Item,
    Plan,
    Tag,
    _own_availability,
    assignment_tag,
    combine,
    doc_key,
    guess_tag,
    looks_like_grades,
    module_gates,
    module_item_key,
    snippet,
    unsupported_reason,
)
from app.services.common import new_id, utc_now
from app.services.ingestion import IngestionService

log = logging.getLogger(__name__)

SYLLABUS_TITLE = "Syllabus.html"
PREVIEW_TTL_SECONDS = 3 * 3600  # thumbnail and preview links stop working after this

_SHORT_TITLE = re.compile(
    r"^((?:lab|homework|hw|problem set|ps|project|phase|sprint|quiz|exam|midterm|chapter|unit)\s*\d+)\b",
    re.IGNORECASE,
)

# One sync or import at a time per course in this process.
_course_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def _lock_for(course_id: str) -> threading.Lock:
    with _locks_guard:
        return _course_locks.setdefault(course_id, threading.Lock())


def short_title(name: str) -> str | None:
    match = _SHORT_TITLE.match(name.strip())
    return match.group(1) if match else None


def html_document(title: str, body: str, subtitle: str | None = None) -> bytes:
    """A small readable web page, for imported Canvas text and for previews."""
    heading = f"<h1>{html.escape(title)}</h1>" + (f"<p><em>{html.escape(subtitle)}</em></p>" if subtitle else "")
    return (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{html.escape(title)}</title>"
        "<style>body{font:17px/1.5 -apple-system,system-ui,sans-serif;margin:24px;color:#111;max-width:720px}"
        "img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}</style>"
        f"</head><body>{heading}{body}</body></html>"
    ).encode()


def syllabus_document(course_name: str, body: str) -> bytes:
    return html_document(f"{course_name} syllabus", body)


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def normalize_canvas_url(raw: str) -> str:
    """'canvas.cmu.edu' or 'https://canvas.cmu.edu/courses/1' -> 'https://canvas.cmu.edu'.
    Only public https addresses, since the server sends the token there."""
    raw = raw.strip()
    if "://" not in raw:
        raw = "https://" + raw
    try:
        parts = urlsplit(raw)
        host = (parts.hostname or "").lower()
        port = parts.port
    except ValueError:
        host, port, parts = "", None, None
    try:
        ipaddress.ip_address(host)
        is_ip = True
    except ValueError:
        is_ip = False
    if (
        not parts
        or parts.scheme != "https"
        or "." not in host
        or is_ip
        or host.endswith((".internal", ".local", ".localhost"))
    ):
        raise bad_request("invalid_canvas_url", "Enter your school's Canvas address, like canvas.cmu.edu.")
    return f"https://{host}" + (f":{port}" if port else "")


@dataclass
class PendingDownload:
    material_id: str
    canvas_file_id: str | None  # None: already in storage (pages, instructions, the syllabus)
    content_type: str


@dataclass
class Choice:
    """What to bring in. None means "everything new and published, except solution keys"."""

    syllabus: bool | None = None
    item_keys: set[str] | None = None
    tags: dict[str, Tag] = field(default_factory=dict)  # the teacher's corrections
    only_unseen: bool = False  # sync: only what Canvas added since the last look


class CanvasService:
    def __init__(
        self,
        repo: Repository,
        storage: StorageClient,
        ingestion: IngestionService,
        settings: Settings,
        secrets: SecretBox,
    ):
        self.repo = repo
        self.storage = storage
        self.ingestion = ingestion
        self.settings = settings
        self.secrets = secrets

    # ---- helpers ----

    def _own_course(self, teacher: User, course_id: str) -> Course:
        course = self.repo.get_course(course_id)
        if not course or course.teacher_id != teacher.id:
            raise not_found("Course")
        return course

    def _client_for(self, user_id: str) -> CanvasClient | None:
        connection = self.repo.get_canvas_connection(user_id)
        token = self.secrets.decrypt(connection.token_ciphertext) if connection else None
        if not connection or not token:
            return None
        return build_canvas_client(self.settings.canvas, connection.base_url, token)

    def _client(self, teacher: User) -> CanvasClient:
        client = self._client_for(teacher.id)
        if not client:
            raise ApiError(409, "canvas_not_connected", "Connect your Canvas account first.")
        return client

    @staticmethod
    def _canvas_error(error: CanvasError) -> ApiError:
        if isinstance(error, CanvasUnauthorized):
            return ApiError(
                409, "canvas_token_expired", "Canvas didn't accept your access token. Connect Canvas again."
            )
        if isinstance(error, CanvasNotFound):
            return ApiError(404, "canvas_course_not_found", "That Canvas course wasn't found.")
        if isinstance(error, CanvasForbidden):
            return ApiError(403, "canvas_forbidden", "Your Canvas account can't open that course.")
        log.warning("Canvas error: %s", error)
        return ApiError(502, "canvas_unavailable", "Couldn't reach Canvas. Try again in a minute.")

    @staticmethod
    def _link_out(link: CanvasLink) -> CanvasLinkOut:
        return CanvasLinkOut(
            canvas_course_id=link.canvas_course_id,
            canvas_course_name=link.canvas_course_name,
            auto_sync=link.auto_sync,
            synced_at=link.synced_at,
            last_error=link.last_error,
        )

    # ---- connection: GET / PUT / DELETE /teacher/canvas ----

    def _connection_out(self, user_id: str) -> CanvasConnectionResponse:
        connection = self.repo.get_canvas_connection(user_id)
        if not connection or self.secrets.decrypt(connection.token_ciphertext) is None:
            return CanvasConnectionResponse(connection=CanvasConnectionOut(connected=False))
        return CanvasConnectionResponse(
            connection=CanvasConnectionOut(
                connected=True,
                canvas_url=connection.base_url,
                user_name=connection.canvas_user_name,
                connected_at=connection.connected_at,
            )
        )

    def get_connection(self, teacher: User) -> CanvasConnectionResponse:
        return self._connection_out(teacher.id)

    def connect(self, teacher: User, canvas_url: str, token: str) -> CanvasConnectionResponse:
        base_url = normalize_canvas_url(canvas_url)
        token = token.strip()
        if not token or len(token) > 512 or any(c.isspace() for c in token):
            raise bad_request("canvas_token_invalid", "Paste the whole access token from Canvas.")
        try:
            name = build_canvas_client(self.settings.canvas, base_url, token).user_name()
        except CanvasUnauthorized:
            raise bad_request(
                "canvas_token_invalid",
                "Canvas didn't accept that token. Make a new one and copy all of it (Canvas shows it only once).",
            )
        except CanvasError:
            raise bad_request(
                "canvas_unreachable", f"Couldn't reach Canvas at {urlsplit(base_url).hostname}. Check the address."
            )
        self.repo.save_canvas_connection(
            CanvasConnection(
                user_id=teacher.id,
                base_url=base_url,
                token_ciphertext=self.secrets.encrypt(token),
                canvas_user_name=name,
                connected_at=utc_now(),
            )
        )
        return self._connection_out(teacher.id)

    def disconnect(self, teacher: User) -> CanvasConnectionResponse:
        self.repo.delete_canvas_connection(teacher.id)
        return self._connection_out(teacher.id)

    # ---- GET /teacher/canvas/courses ----

    def list_courses(self, teacher: User) -> CanvasCoursesResponse:
        client = self._client(teacher)
        try:
            courses = client.list_courses()
        except CanvasError as error:
            raise self._canvas_error(error)
        return CanvasCoursesResponse(courses=[self._course_out(c) for c in courses])

    @staticmethod
    def _course_out(course: CanvasCourse) -> CanvasCourseOut:
        return CanvasCourseOut(
            id=course.id, name=course.name, course_code=course.course_code, term=course.term, role=course.role
        )

    # ---- the plan: everything in the Canvas course, compared with the Nudge course ----

    def _plan(self, client: CanvasClient, canvas_course_id: str, course: Course | None) -> Plan:
        now = utc_now()
        canvas_course = client.get_course(canvas_course_id)
        link = self.repo.get_canvas_link(course.id) if course else None
        seen = link.items if link and link.canvas_course_id == canvas_course.id else {}
        materials = self.repo.list_materials(course.id, include_restricted=True) if course else []
        assignments = self.repo.list_assignments(course.id) if course else []
        existing = {m.id for m in materials} | {a.id for a in assignments}
        by_title = {m.title: m.id for m in materials} | {a.title: a.id for a in assignments}

        def compare(item: Item, title: str) -> Item:
            if item.key in seen:
                target = seen[item.key]
                item.unseen = False
                if target is None:
                    item.status = "skipped"
                    return item
                if target in existing:
                    item.status, item.target_id = "imported", target
                    return item
            if title in by_title:
                item.status, item.target_id = "imported", by_title[title]
            return item

        warnings: list[str] = []

        def optional(fetch, what: str):
            """Files, pages and modules can be turned off or hidden in a course: skip them, don't fail."""
            try:
                return fetch(canvas_course.id)
            except CanvasForbidden:
                if what == "files":
                    warnings.append("Canvas didn't allow listing this course's files.")
                return []
            except CanvasNotFound:
                return []

        modules = optional(client.list_modules, "modules")
        gates = module_gates(modules, now)

        syllabus_html = client.syllabus_html(canvas_course.id)
        syllabus = Item(SYLLABUS_KEY, "page", SYLLABUS_KEY, "Syllabus", "syllabus", "published", None)
        if syllabus_html:
            compare(syllabus, SYLLABUS_TITLE)
        else:
            syllabus.status, syllabus.reason = "unsupported", "No syllabus page in Canvas"

        items: list[Item] = []
        for file in optional(client.list_files, "files"):
            key = f"file:{file.id}"
            availability = combine(_own_availability(not file.unpublished, file.unlock_at, now), gates.get(key))
            item = Item(
                key, "file", file.id, file.name,
                guess_tag(file.name, file.folder, is_image=file.content_type.startswith("image/")),
                *availability, file=file,
            )
            reason = unsupported_reason(file)
            if reason:
                item.status, item.reason, item.unseen = "unsupported", reason, key not in seen
            else:
                compare(item, file.name)
            items.append(item)

        for page in optional(client.list_pages, "pages"):
            key = f"page:{page.url}"
            availability = combine(_own_availability(page.published, page.publish_at, now), gates.get(key))
            item = Item(key, "page", page.url, page.title, guess_tag(page.title), *availability, page=page)
            if looks_like_grades(page.title):
                item.status, item.reason = "unsupported", GRADES_REASON
                items.append(item)
            else:
                items.append(compare(item, item.material_title()))

        quiz_keys: dict[str, str] = {}  # "quiz:ID" in modules -> its assignment's key
        for assignment in client.list_assignments(canvas_course.id):
            key = f"assignment:{assignment.id}"
            if assignment.quiz_id:
                quiz_keys[f"quiz:{assignment.quiz_id}"] = key
            gate = gates.get(key) or gates.get(f"quiz:{assignment.quiz_id}" if assignment.quiz_id else "")
            availability = combine(_own_availability(assignment.published, assignment.unlock_at, now), gate)
            item = Item(
                key, "assignment", assignment.id, assignment.name, assignment_tag(assignment), *availability,
                assignment=assignment,
            )
            if not assignment.due_at and not assignment.description:
                item.status, item.reason = "unsupported", "No due date or instructions in Canvas"
            else:
                compare(item, assignment.name)
            items.append(item)

        keys = {i.key for i in items}
        module_keys = {
            m.id: [
                k for k in (
                    quiz_keys.get(key, key)
                    for key in (module_item_key(i.kind, i.content_id, i.page_url) for i in m.items)
                    if key
                )
                if k in keys
            ]
            for m in modules
        }
        return Plan(canvas_course, syllabus_html, syllabus, items, modules, module_keys, warnings)

    # ---- GET /teacher/canvas/courses/{canvasCourseId}/preview ----

    def preview(self, teacher: User, canvas_course_id: str, course_id: str | None) -> CanvasPreviewResponse:
        course = self._own_course(teacher, course_id) if course_id else None
        if course:
            link = self.repo.get_canvas_link(course.id)
            if link and link.canvas_course_id != canvas_course_id:
                raise self._linked_elsewhere(link)
        try:
            plan = self._plan(self._client(teacher), canvas_course_id, course)
        except CanvasError as error:
            raise self._canvas_error(error)

        def sign(item_key: str, **extra) -> str:
            return self._sign(teacher.id, {"c": plan.course.id, "k": item_key, **extra})

        out = []
        for item in plan.items:
            file, assignment = item.file, item.assignment
            stamp = (file.updated_at.isoformat() if file and file.updated_at else "") if file else ""
            out.append(
                CanvasItemOut(
                    key=item.key,
                    kind=item.kind,
                    name=item.name,
                    tag=item.tag,
                    availability=item.availability,
                    available_from=item.available_from,
                    status=item.status,
                    reason=item.reason,
                    folder=file.folder if file else None,
                    content_type=file.content_type if file else None,
                    size_bytes=file.size if file else None,
                    due_at=assignment.due_at if assignment else None,
                    snippet=snippet(assignment.description) if assignment else None,
                    updated_at=(file.updated_at if file else item.page.updated_at if item.page else None),
                    thumbnail_path=(
                        f"/canvas/thumbnails/{sign(item.key, t=stamp, m=file.content_type)}"
                        if file and file.content_type in THUMBNAIL_TYPES and item.status != "unsupported"
                        else None
                    ),
                    preview_path=(
                        f"/canvas/previews/{sign(item.key, m=file.content_type if file else 'text/html')}"
                        if item.status != "unsupported" or item.kind == "assignment"
                        else None
                    ),
                )
            )
        return CanvasPreviewResponse(
            course=self._course_out(plan.course),
            syllabus=CanvasSyllabusOut(
                status=plan.syllabus.status,
                reason=plan.syllabus.reason,
                preview_path=f"/canvas/previews/{sign(SYLLABUS_KEY)}" if plan.syllabus_html else None,
            ),
            items=out,
            modules=[
                CanvasModuleOut(id=m.id, name=m.name, published=m.published, item_keys=plan.module_keys.get(m.id, []))
                for m in plan.modules
            ],
            max_files=self.settings.canvas_max_files,
            warnings=plan.warnings,
        )

    @staticmethod
    def _linked_elsewhere(link: CanvasLink) -> ApiError:
        return ApiError(
            409,
            "canvas_already_linked",
            f"This course is linked to {link.canvas_course_name} in Canvas. Unlink it first to use another.",
        )

    # ---- POST /teacher/courses/{courseId}/canvas/import ----

    def start_import(
        self, teacher: User, course_id: str, request: CanvasImportRequest
    ) -> tuple[CanvasImportResponse, list[PendingDownload]]:
        course = self._own_course(teacher, course_id)
        client = self._client(teacher)
        link = self.repo.get_canvas_link(course.id)
        if link and link.canvas_course_id != request.canvas_course_id:
            raise self._linked_elsewhere(link)
        choice = Choice(
            syllabus=request.syllabus,
            item_keys=set(request.item_keys) if request.item_keys is not None else None,
            tags=dict(request.tags or {}),
        )
        with _lock_for(course.id):
            try:
                plan = self._plan(client, request.canvas_course_id, course)
                link = link or CanvasLink(
                    course_id=course.id, canvas_course_id=plan.course.id, canvas_course_name=plan.course.name
                )
                link.canvas_course_name = plan.course.name
                link.auto_sync = request.auto_sync
                result, pending = self._apply(course, link, plan, choice, client)
            except CanvasError as error:
                raise self._canvas_error(error)
            link.synced_at = utc_now()
            link.last_error = None
            self.repo.save_canvas_link(link)
        return result, pending

    def _apply(
        self, course: Course, link: CanvasLink, plan: Plan, choice: Choice, client: CanvasClient
    ) -> tuple[CanvasImportResponse, list[PendingDownload]]:
        """Bring in what `choice` picks, update what changed, and remember every item seen.

        Only items students can already open in Canvas come in, so nothing is posted early;
        unpublished and scheduled ones stay "new" and a sync brings them in once released.
        Solution keys are the exception: they stay hidden from students in Nudge anyway, and
        they only come in when the teacher picks them (never by default or by sync)."""
        result = CanvasImportResponse(
            materials_imported=0, materials_updated=0, assignments_imported=0, assignments_updated=0,
            skipped=0, warnings=list(plan.warnings),
        )
        pending: list[PendingDownload] = []

        def tag_of(item: Item) -> Tag:
            return choice.tags.get(item.key) or item.tag

        def wanted(item: Item) -> bool:
            if item.status not in ("new", "skipped"):
                return False
            solution = tag_of(item) == "solution"
            if choice.only_unseen:
                return item.unseen and item.status == "new" and item.released and not solution
            if choice.item_keys is None:
                return item.status == "new" and item.released and not solution
            return item.key in choice.item_keys and (item.released or solution)

        # Syllabus
        syllabus = plan.syllabus
        if syllabus.status != "unsupported":
            if choice.only_unseen:
                take = syllabus.unseen and syllabus.status == "new"
            elif choice.syllabus is None:
                take = syllabus.status == "new"
            else:
                take = choice.syllabus and syllabus.status in ("new", "skipped")
            syllabus_hash = _hash(plan.syllabus_html or "")
            if take:
                pending.append(self._save_html(
                    course, SYLLABUS_TITLE, syllabus_document(plan.course.name, plan.syllabus_html or ""), "syllabus"
                ))
                link.items[SYLLABUS_KEY] = pending[-1].material_id
                link.syllabus_hash = syllabus_hash
                result.materials_imported += 1
            elif syllabus.status == "imported":
                link.items[SYLLABUS_KEY] = syllabus.target_id
                if link.syllabus_hash and link.syllabus_hash != syllabus_hash and syllabus.target_id:
                    pending.append(self._update_html(
                        syllabus.target_id, syllabus_document(plan.course.name, plan.syllabus_html or "")
                    ))
                    result.materials_updated += 1
                link.syllabus_hash = syllabus_hash
            elif syllabus.unseen or not choice.only_unseen:
                link.items[SYLLABUS_KEY] = None  # left out by the teacher

        held = [
            i for i in plan.items
            if choice.item_keys and i.key in choice.item_keys and i.status in ("new", "skipped")
            and not i.released and tag_of(i) != "solution"
        ]
        if held:
            result.warnings.append(
                f"{len(held)} {'item isn’t' if len(held) == 1 else 'items aren’t'} published in Canvas yet. "
                "Auto sync brings them in when you publish them."
            )

        chosen = [i for i in plan.items if wanted(i)]
        limit = self.settings.canvas_max_files
        files = [i for i in chosen if i.kind == "file"]
        later = {i.key for i in files[limit:]}
        if later:
            result.warnings.append(f"Imported {limit} files. Sync again to bring in the rest.")
        chosen_keys = {i.key for i in chosen} - later

        for item in plan.items:
            tag = tag_of(item)
            if item.key in chosen_keys:
                self._bring_in(course, link, item, tag, client, plan, pending, result)
            elif item.status == "imported":
                link.items[item.key] = item.target_id
                if item.kind == "assignment":
                    self._refresh_assignment(course, link, item, tag, plan, pending, result)
            elif item.key in later:
                continue  # over the limit: stays new for the next sync
            elif item.status == "unsupported":
                result.skipped += 1
                if item.kind == "file":
                    link.items.setdefault(item.key, None)
                # undated assignments without instructions aren't remembered, so a due date added later counts
            elif not item.released and tag != "solution":
                continue  # not released yet: stays new, so a sync brings it in once it's published
            elif item.unseen or (choice.item_keys is not None and not choice.only_unseen):
                link.items[item.key] = None  # left out by the teacher
        return result, pending

    def _bring_in(
        self, course: Course, link: CanvasLink, item: Item, tag: Tag, client: CanvasClient, plan: Plan,
        pending: list[PendingDownload], result: CanvasImportResponse,
    ) -> None:
        if item.kind == "file":
            pending.append(self._create_file_material(course, item, tag))
            link.items[item.key] = pending[-1].material_id
            result.materials_imported += 1
        elif item.kind == "page":
            body = client.page_html(plan.course.id, item.canvas_id)
            pending.append(self._save_html(course, item.material_title(), html_document(item.name, body), tag))
            link.items[item.key] = pending[-1].material_id
            result.materials_imported += 1
        else:
            assignment = item.assignment
            material_id = None
            if assignment.description and item.released:
                pending.append(self._save_html(
                    course, item.material_title(), self._instructions(assignment), tag
                ))
                material_id = pending[-1].material_id
                link.items[doc_key(item.key)] = material_id
                result.materials_imported += 1
            if assignment.due_at:
                created = self.repo.create_assignment(
                    Assignment(
                        id=new_id(),
                        course_id=course.id,
                        title=assignment.name,
                        short_title=short_title(assignment.name),
                        material_id=material_id,
                        due_at=assignment.due_at,
                    )
                )
                link.items[item.key] = created.id
                result.assignments_imported += 1
            else:
                link.items[item.key] = material_id

    def _refresh_assignment(
        self, course: Course, link: CanvasLink, item: Item, tag: Tag, plan: Plan,
        pending: list[PendingDownload], result: CanvasImportResponse,
    ) -> None:
        """An assignment already in Nudge: update a changed due date or title, and add its
        instructions once they're open to students (if they weren't when it came in)."""
        assignment = item.assignment
        current = self.repo.get_assignment(item.target_id) if item.target_id else None
        if current and (current.title != assignment.name or current.due_at != assignment.due_at):
            current.title = assignment.name
            current.short_title = short_title(assignment.name) or current.short_title
            current.due_at = assignment.due_at
            self.repo.update_assignment(current)
            result.assignments_updated += 1
        if assignment.description and item.released and doc_key(item.key) not in link.items:
            pending.append(self._save_html(course, item.material_title(), self._instructions(assignment), tag))
            link.items[doc_key(item.key)] = pending[-1].material_id
            result.materials_imported += 1
            if current and not current.material_id:
                current.material_id = pending[-1].material_id
                self.repo.update_assignment(current)

    @staticmethod
    def _instructions(assignment: CanvasAssignment) -> bytes:
        due = assignment.due_at.strftime("Due %b %-d, %Y") if assignment.due_at else None
        return html_document(assignment.name, assignment.description or "", due)

    def _new_material(self, course: Course, title: str, tag: Tag, size: int, content_type: str) -> Material:
        material_id = new_id()
        restricted = tag == "solution"
        folder = "restricted" if restricted else "materials"
        material = self.repo.create_material(
            Material(
                id=material_id,
                course_id=course.id,
                title=title,
                kind=TAG_KIND[tag],
                size_bytes=size,
                storage_path=f"courses/{course.id}/{folder}/{material_id}/{title}",
                restricted=restricted,
                status="processing",
                uploaded_at=utc_now(),
                help_level=None if restricted else TAG_LEVEL[tag],
            )
        )
        self.repo.start_processing(material_id)
        return material

    def _save_html(self, course: Course, title: str, document: bytes, tag: Tag) -> PendingDownload:
        material = self._new_material(course, title, tag, len(document), "text/html")
        self.storage.upload(material.storage_path, document, "text/html")
        return PendingDownload(material.id, None, "text/html")

    def _update_html(self, material_id: str, document: bytes) -> PendingDownload:
        material = self.repo.get_material(material_id)
        self.storage.upload(material.storage_path, document, "text/html")
        self.repo.start_processing(material_id)
        return PendingDownload(material_id, None, "text/html")

    def _create_file_material(self, course: Course, item: Item, tag: Tag) -> PendingDownload:
        material = self._new_material(course, item.name, tag, item.file.size, item.file.content_type)
        self.repo.set_material_progress(material.id, 1, "Downloading from Canvas")
        return PendingDownload(material.id, item.canvas_id, item.file.content_type)

    # ---- thumbnails and previews (links that work without logging in, for a few hours) ----

    def _sign(self, user_id: str, ref: dict) -> str:
        return self.secrets.encrypt(json.dumps({"u": user_id, **ref}, separators=(",", ":")))

    def _open(self, token: str) -> dict:
        plain = self.secrets.decrypt(token, ttl=PREVIEW_TTL_SECONDS)
        if not plain:
            raise not_found("Preview")
        return json.loads(plain)

    def _preview_client(self, ref: dict) -> CanvasClient:
        client = self._client_for(ref["u"])
        if not client:
            raise not_found("Preview")
        return client

    def thumbnail(self, token: str) -> bytes:
        """A JPEG of a Canvas file's first page (or the photo), cached in storage."""
        ref = self._open(token)
        kind, _, file_id = ref["k"].partition(":")
        if kind != "file":
            raise not_found("Preview")
        path = f"canvas-thumbnails/{file_id}-{_hash(ref.get('t', ''))[:12]}.jpg"
        try:
            cached = self.storage.download(path)
            if cached:
                return cached
        except Exception:
            pass
        try:
            data = self._preview_client(ref).download_file(file_id)
        except CanvasError:
            raise not_found("Preview")
        picture = render_thumbnail(data, ref.get("m", ""))
        if not picture:
            raise not_found("Preview")
        try:
            self.storage.upload(path, picture, "image/jpeg")
        except Exception:
            log.warning("Couldn't cache thumbnail %s", path)
        return picture

    def preview_content(self, token: str) -> tuple[bytes, str, str]:
        """The whole item to look at: (bytes, content type, file name)."""
        ref = self._open(token)
        client = self._preview_client(ref)
        kind, _, ident = ref["k"].partition(":")
        course_id = ref["c"]
        try:
            if kind == "file":
                data = client.download_file(ident)
                return data, ref.get("m") or "application/octet-stream", "file"
            if ref["k"] == SYLLABUS_KEY:
                course = client.get_course(course_id)
                return syllabus_document(course.name, client.syllabus_html(course_id) or ""), "text/html", "syllabus"
            if kind == "page":
                pages = {p.url: p for p in client.list_pages(course_id)}
                title = pages[ident].title if ident in pages else "Page"
                return html_document(title, client.page_html(course_id, ident)), "text/html", ident
            if kind == "assignment":
                assignment = next((a for a in client.list_assignments(course_id) if a.id == ident), None)
                if assignment:
                    body = self._instructions(assignment) if assignment.description else html_document(
                        assignment.name, "<p>No instructions in Canvas.</p>",
                        assignment.due_at.strftime("Due %b %-d, %Y") if assignment.due_at else None,
                    )
                    return body, "text/html", ident
        except CanvasError:
            pass
        raise not_found("Preview")

    @staticmethod
    def preview_filename(name: str, content_type: str) -> str:
        extension = mimetypes.guess_extension(content_type) or ""
        return name if name.endswith(extension) else f"{name}{extension}"

    # ---- the course's link: GET / PATCH / DELETE /teacher/courses/{courseId}/canvas ----

    def get_link(self, teacher: User, course_id: str) -> CanvasLinkResponse:
        course = self._own_course(teacher, course_id)
        link = self.repo.get_canvas_link(course.id)
        return CanvasLinkResponse(link=self._link_out(link) if link else None)

    def update_link(self, teacher: User, course_id: str, auto_sync: bool) -> CanvasLinkResponse:
        course = self._own_course(teacher, course_id)
        link = self.repo.get_canvas_link(course.id)
        if not link:
            raise not_found("Canvas link")
        link.auto_sync = auto_sync
        self.repo.save_canvas_link(link)
        return CanvasLinkResponse(link=self._link_out(link))

    def unlink(self, teacher: User, course_id: str) -> CanvasLinkResponse:
        """Stops syncing. Everything already imported stays in the course."""
        course = self._own_course(teacher, course_id)
        self.repo.delete_canvas_link(course.id)
        return CanvasLinkResponse(link=None)

    # ---- syncing ----

    def sync_now(self, teacher: User, course_id: str) -> tuple[CanvasSyncResponse, list[PendingDownload]]:
        course = self._own_course(teacher, course_id)
        if not self.repo.get_canvas_link(course.id):
            raise not_found("Canvas link")
        client = self._client(teacher)
        with _lock_for(course.id):
            link = self.repo.get_canvas_link(course.id)
            try:
                result, pending = self._sync(course, link, client)
            except CanvasError as error:
                link.last_error = self._sync_error(error)
                self.repo.save_canvas_link(link)
                raise self._canvas_error(error)
        return CanvasSyncResponse(result=result, link=self._link_out(link)), pending

    def _sync(
        self, course: Course, link: CanvasLink, client: CanvasClient
    ) -> tuple[CanvasImportResponse, list[PendingDownload]]:
        plan = self._plan(client, link.canvas_course_id, course)
        result, pending = self._apply(course, link, plan, Choice(only_unseen=True), client)
        link.canvas_course_name = plan.course.name
        link.synced_at = utc_now()
        link.last_error = None
        self.repo.save_canvas_link(link)
        return result, pending

    @staticmethod
    def _sync_error(error: CanvasError) -> str:
        if isinstance(error, CanvasUnauthorized):
            return "Canvas didn't accept your access token. Connect Canvas again."
        if isinstance(error, (CanvasNotFound, CanvasForbidden)):
            return "Your Canvas account can't open the linked course anymore."
        return "Couldn't reach Canvas during the last sync."

    def sync_if_due(self, course_id: str) -> None:
        """Background: sync a course with auto sync on if it wasn't synced recently."""
        now = utc_now()
        before = now - timedelta(minutes=self.settings.canvas_sync_minutes)
        if not self.repo.claim_canvas_sync(course_id, before, now):
            return
        lock = _lock_for(course_id)
        if not lock.acquire(blocking=False):
            return
        try:
            link = self.repo.get_canvas_link(course_id)
            course = self.repo.get_course(course_id)
            if not link or not course:
                return
            client = self._client_for(course.teacher_id)
            if not client:
                link.last_error = "Connect Canvas again to keep this course in sync."
                self.repo.save_canvas_link(link)
                return
            try:
                _, pending = self._sync(course, link, client)
            except CanvasError as error:
                link.last_error = self._sync_error(error)
                self.repo.save_canvas_link(link)
                return
        except Exception:
            log.exception("Canvas auto sync failed for course %s", course_id)
            return
        finally:
            lock.release()
        self.download_and_process(pending)

    def _due_before(self):
        return utc_now() - timedelta(minutes=self.settings.canvas_sync_minutes)

    def count_due(self) -> int:
        return len(self.repo.list_canvas_links_due(self._due_before()))

    def sync_all_due(self) -> None:
        for link in self.repo.list_canvas_links_due(self._due_before()):
            self.sync_if_due(link.course_id)

    def download_and_process(self, pending: list[PendingDownload]) -> None:
        """Runs after the response: download each file, then process it like an upload."""
        clients: dict[str, CanvasClient | None] = {}
        for item in pending:
            material = self.repo.get_material(item.material_id)
            if not material:
                continue
            if item.canvas_file_id:
                course = self.repo.get_course(material.course_id)
                if course.teacher_id not in clients:
                    clients[course.teacher_id] = self._client_for(course.teacher_id)
                client = clients[course.teacher_id]
                try:
                    if not client:
                        raise CanvasUnauthorized("Not connected")
                    data = client.download_file(item.canvas_file_id)
                    self.storage.upload(material.storage_path, data, item.content_type)
                except Exception:
                    log.exception("Canvas download failed for material %s", material.id)
                    self.repo.set_material_status(
                        material.id, "failed", "Couldn't download this file from Canvas. Upload it by hand."
                    )
                    continue
            self.ingestion.process_material(material.id, item.content_type)
