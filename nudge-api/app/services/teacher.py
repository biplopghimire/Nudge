"""Everything a teacher can do. One method per /teacher endpoint."""

import secrets
from dataclasses import replace
from datetime import timedelta

from app.config import Settings
from app.domain import Assignment, Course, CourseSettings, Material, MaterialKind, MaterialSummary, User
from app.errors import ApiError, bad_request, not_found
from app.integrations.storage import StorageClient
from app.repositories.base import Repository
from app.schemas.student import MaterialLinkResponse
from app.schemas.teacher import (
    CopyFrom,
    CourseStatsOut,
    DashboardResponse,
    MaterialResponse,
    NotificationsResponse,
    ReportResponse,
    ReportsResponse,
    SemesterGroupOut,
    SettingsResponse,
    TeacherCourseDetailResponse,
    TeacherCourseResponse,
    TeacherCoursesResponse,
    TeacherMeResponse,
    TeacherNotifications,
    TeacherStatsOut,
    TeacherUserOut,
    UpdateMaterialRequest,
)
from app.services.canvas_items import label_upload
from app.services.common import new_id, normalize_course_code, semester_sort_key, semester_start, utc_now
from app.services.trending import ACTIVITY_WINDOW, TRENDING_LIMIT, trending_topics
from app.services.views import Views

JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I
JOIN_CODE_LENGTH = 6
COURSE_NAME_MAX = 120
ALLOWED_UPLOADS = {"application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"}
MAX_UPLOAD_BYTES = 50 * 1024 * 1024


class TeacherService:
    def __init__(self, repo: Repository, storage: StorageClient, views: Views, settings: Settings):
        self.repo = repo
        self.storage = storage
        self.views = views
        self.settings = settings

    def _own_course(self, teacher: User, course_id: str) -> Course:
        course = self.repo.get_course(course_id)
        if not course or course.teacher_id != teacher.id:
            raise not_found("Course")
        return course

    # ---- profile ----

    def get_me(self, teacher: User) -> TeacherMeResponse:
        courses = self.repo.list_courses_for_teacher(teacher.id)
        current = [c for c in courses if c.semester == self.settings.current_semester]
        return TeacherMeResponse(
            user=TeacherUserOut(
                id=teacher.id,
                name=teacher.name,
                email=teacher.email,
                role=teacher.role,
                department=teacher.department,
            ),
            stats=TeacherStatsOut(
                sections_now=len(current),
                students=sum(self.repo.count_students(c.id) for c in current),
                semesters=len({c.semester for c in courses}),
            ),
            notifications=TeacherNotifications.model_validate(teacher.notifications),
        )

    def update_notifications(self, teacher: User, changes: TeacherNotifications) -> NotificationsResponse:
        updated = self.repo.update_user_notifications(
            teacher.id, changes.model_dump(by_alias=True, exclude_none=True)
        )
        return NotificationsResponse(notifications=TeacherNotifications.model_validate(updated))

    # ---- courses ----

    def list_courses(self, teacher: User) -> TeacherCoursesResponse:
        groups: dict[str, list[Course]] = {}
        for course in self.repo.list_courses_for_teacher(teacher.id):
            groups.setdefault(course.semester, []).append(course)
        semesters = [
            SemesterGroupOut(
                name=name,
                is_current=name == self.settings.current_semester,
                courses=[
                    self.views.course(c)
                    for c in sorted(groups[name], key=lambda c: (c.code, c.section))
                ],
            )
            for name in sorted(groups, key=semester_sort_key, reverse=True)
        ]
        return TeacherCoursesResponse(semesters=semesters)

    def create_course(
        self,
        teacher: User,
        code: str,
        name: str,
        section: str,
        semester: str,
        copy_from: CopyFrom | None,
    ) -> TeacherCourseResponse:
        code, section, semester = code.strip(), section.strip(), semester.strip()
        if not code or not name.strip() or not section or not semester:
            raise bad_request("missing_fields", "Course code, name, section and semester are required.")
        name = self._course_name(name)
        try:
            code = normalize_course_code(code)
        except ValueError:
            raise bad_request("invalid_course_code", "Course code should look like 'xx-xxx'.")
        try:
            semester_start(semester)
        except ValueError:
            raise bad_request("invalid_semester", "Semester should look like 'Fall 2026'.")

        source = self._own_course(teacher, copy_from.course_id) if copy_from else None
        course = self.repo.create_course(
            Course(
                id=new_id(),
                code=code,
                name=name,
                section=section,
                semester=semester,
                teacher_id=teacher.id,
                join_code=self._new_join_code(),
                settings=replace(source.settings) if source and copy_from.settings else CourseSettings(),
                office_hours=source.office_hours if source else None,
            )
        )
        if source:
            self._copy_course_content(source, course, copy_from)
        return TeacherCourseResponse(course=self.views.teacher_course(course))

    def rename_course(self, teacher: User, course_id: str, name: str) -> TeacherCourseResponse:
        course = self._own_course(teacher, course_id)
        if not name.strip():
            raise bad_request("missing_fields", "Course name is required.")
        course.name = self._course_name(name)
        self.repo.rename_course(course.id, course.name)
        return TeacherCourseResponse(course=self.views.teacher_course(course))

    @staticmethod
    def _course_name(name: str) -> str:
        """Single spaces, trimmed, and not too long. Callers check it isn't empty."""
        name = " ".join(name.split())
        if len(name) > COURSE_NAME_MAX:
            raise bad_request("name_too_long", f"Course name should be at most {COURSE_NAME_MAX} characters.")
        return name

    def _new_join_code(self) -> str:
        while True:
            code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(JOIN_CODE_LENGTH))
            if not self.repo.get_course_by_join_code(code):
                return code

    def _copy_course_content(self, source: Course, target: Course, options: CopyFrom) -> None:
        material_ids: dict[str, str] = {}
        if options.materials:
            for material in self.repo.list_materials(source.id, include_restricted=True):
                material_ids[material.id] = self._copy_material(material, target)

        shift = semester_start(target.semester) - semester_start(source.semester)
        for assignment in self.repo.list_assignments(source.id):
            due_at = assignment.due_at + shift if assignment.due_at and options.shift_deadlines else None
            self.repo.create_assignment(
                Assignment(
                    id=new_id(),
                    course_id=target.id,
                    title=assignment.title,
                    short_title=assignment.short_title,
                    material_id=material_ids.get(assignment.material_id or ""),
                    due_at=due_at,
                )
            )

    def _copy_material(self, material: Material, target: Course) -> str:
        new_material_id = new_id()
        folder = "restricted" if material.restricted else "materials"
        path = f"courses/{target.id}/{folder}/{new_material_id}/{material.title}"
        self.storage.copy(material.storage_path, path)
        self.repo.create_material(
            replace(material, id=new_material_id, course_id=target.id, storage_path=path,
                    uploaded_at=utc_now())
        )
        self.repo.add_chunks(
            [
                replace(chunk, id=new_id(), course_id=target.id, material_id=new_material_id)
                for chunk in self.repo.list_chunks(material.id)
            ]
        )
        return new_material_id

    def get_course(self, teacher: User, course_id: str) -> TeacherCourseDetailResponse:
        course = self._own_course(teacher, course_id)
        return TeacherCourseDetailResponse(
            course=self.views.teacher_course(course),
            settings=self.views.settings_out(course),
            materials=[
                self.views.material(m) for m in self.repo.list_materials(course.id, include_restricted=True)
            ],
        )

    def update_settings(self, teacher: User, course_id: str, changes: dict[str, bool]) -> SettingsResponse:
        course = self._own_course(teacher, course_id)
        if changes:
            course.settings = self.repo.update_course_settings(course.id, changes)
        return SettingsResponse(settings=self.views.settings_out(course))

    def upload_material(
        self,
        teacher: User,
        course_id: str,
        filename: str,
        data: bytes,
        content_type: str | None,
        kind: MaterialKind,
        restricted: bool,
    ) -> MaterialResponse:
        course = self._own_course(teacher, course_id)
        if content_type not in ALLOWED_UPLOADS:
            raise bad_request("unsupported_file", "Upload a PDF or a photo.")
        if not data:
            raise bad_request("empty_file", "That file is empty.")
        if len(data) > MAX_UPLOAD_BYTES:
            raise bad_request("file_too_large", "Files can be up to 50 MB.")

        kind, restricted, help_level = label_upload(filename, content_type, kind, restricted)
        material_id = new_id()
        folder = "restricted" if restricted else "materials"
        path = f"courses/{course.id}/{folder}/{material_id}/{filename}"
        self.storage.upload(path, data, content_type)
        material = self.repo.create_material(
            Material(
                id=material_id,
                course_id=course.id,
                title=filename,
                kind=kind,
                size_bytes=len(data),
                storage_path=path,
                restricted=restricted,
                status="processing",
                uploaded_at=utc_now(),
                help_level=help_level,
            )
        )
        self.repo.start_processing(material.id)
        return MaterialResponse(material=self.views.material(self.repo.get_material(material.id)))

    def retry_material(self, teacher: User, material_id: str) -> MaterialResponse:
        material = self.repo.get_material(material_id)
        if not material:
            raise not_found("File")
        self._own_course(teacher, material.course_id)
        if material.status == "processing":
            raise ApiError(409, "already_processing", "This file is still being read.")
        self.repo.start_processing(material.id)
        return MaterialResponse(material=self.views.material(self.repo.get_material(material.id)))

    def update_material(self, teacher: User, material_id: str, changes: UpdateMaterialRequest) -> MaterialResponse:
        """Change how Nudge helps with a file ("solution" makes it a private key, hidden from students),
        or correct what Nudge knows about it: its label, summary, topics and date. Only sent fields change."""
        material = self.own_material(teacher, material_id)
        sent = changes.model_fields_set
        if "help_level" in sent and changes.help_level:
            restricted = changes.help_level == "solution"
            self.repo.set_material_help(material.id, None if restricted else changes.help_level, restricted)
        if sent & {"label", "summary", "topics", "date_in_file"}:
            def text(field: str, current: str | None) -> str | None:
                value = getattr(changes, field) if field in sent else current
                return " ".join((value or "").split()) or None

            topics = (changes.topics or []) if "topics" in sent else material.topics
            self.repo.set_material_summary(
                material.id,
                MaterialSummary(
                    summary=text("summary", material.summary),
                    topics=list(dict.fromkeys(t for t in topics if t)),
                    label=text("label", material.label),
                    date_in_file=changes.date_in_file if "date_in_file" in sent else material.date_in_file,
                    course_content=material.course_content,
                ),
            )
        return self.material_response(material.id)

    def own_material(self, teacher: User, material_id: str) -> Material:
        material = self.repo.get_material(material_id)
        if not material:
            raise not_found("File")
        self._own_course(teacher, material.course_id)
        return material

    def material_response(self, material_id: str) -> MaterialResponse:
        return MaterialResponse(material=self.views.material(self.repo.get_material(material_id)))

    def material_link(self, teacher: User, material_id: str, page: int | None) -> MaterialLinkResponse:
        """Teachers can open any file in their own course, hidden ones included."""
        material = self.repo.get_material(material_id)
        if not material:
            raise not_found("File")
        self._own_course(teacher, material.course_id)
        url, expires_at = self.storage.signed_url(
            material.storage_path, timedelta(minutes=self.settings.signed_url_minutes)
        )
        return MaterialLinkResponse(url=url, page=page, expires_at=expires_at)

    def dashboard(self, teacher: User, course_id: str) -> DashboardResponse:
        course = self._own_course(teacher, course_id)
        questions, students = self.repo.course_activity(course.id, utc_now() - ACTIVITY_WINDOW)
        flags = self.repo.list_open_flags(course.id)
        return DashboardResponse(
            stats=CourseStatsOut(question_count=questions, active_students=students, flagged_count=len(flags)),
            trending=trending_topics(self.repo, course)[:TRENDING_LIMIT],
            needs_review=[self.views.flag(f) for f in flags],
        )

    # ---- reports ----

    def reports(self, teacher: User) -> ReportsResponse:
        """Every reported reply across the teacher's courses, newest report first."""
        reports = []
        for course in self.repo.list_courses_for_teacher(teacher.id):
            by_message: dict[str, list] = {}
            for flag in self.repo.list_course_flags(course.id):
                by_message.setdefault(flag.message_id, []).append(flag)
            for message_id, flags in by_message.items():
                message = self.repo.get_message(message_id)
                if message:
                    reports.append(self.views.report(course, message, flags))
        reports.sort(key=lambda r: r.created_at, reverse=True)
        return ReportsResponse(reports=reports, unread_count=sum(r.unread for r in reports))

    def read_report(self, teacher: User, message_id: str) -> ReportResponse:
        """The teacher opened a report: it no longer counts as unread."""
        message = self.repo.get_message(message_id)
        thread = self.repo.get_thread(message.thread_id) if message else None
        course = self.repo.get_course(thread.course_id) if thread else None
        flags = [f for f in self.repo.list_course_flags(course.id) if f.message_id == message_id] if course else []
        if not course or course.teacher_id != teacher.id or not flags:
            raise not_found("Report")
        self.repo.mark_flags_seen(message_id)
        for flag in flags:
            flag.seen = True
        return ReportResponse(report=self.views.report(course, message, flags))
