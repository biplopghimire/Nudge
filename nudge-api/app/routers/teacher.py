"""/teacher endpoints. Each one checks the token belongs to a teacher, then
hands off to TeacherService."""

from typing import get_args
from urllib.parse import unquote

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, UploadFile

from app.deps import (
    current_teacher,
    get_canvas_service,
    get_ingestion_service,
    get_teacher_service,
    get_trending_service,
)
from app.domain import MaterialKind, User
from app.errors import ApiError, bad_request
from app.schemas.student import MaterialLinkResponse
from app.schemas.teacher import (
    CreateCourseRequest,
    DashboardResponse,
    MaterialResponse,
    NotificationsResponse,
    ReportResponse,
    ReportsResponse,
    SettingsResponse,
    TeacherCourseDetailResponse,
    TeacherCourseResponse,
    TeacherCoursesResponse,
    TeacherMeResponse,
    TopicDetailResponse,
    TrendingResponse,
    UpdateCourseRequest,
    UpdateCourseSettingsRequest,
    UpdateMaterialRequest,
    UpdateTeacherMeRequest,
)
from app.services.canvas import CanvasService
from app.services.ingestion import IngestionService
from app.services.teacher import TeacherService
from app.services.trending import TrendingService

router = APIRouter(prefix="/teacher", tags=["teacher"])

Teacher = Depends(current_teacher)
Service = Depends(get_teacher_service)


@router.get("/me", response_model=TeacherMeResponse)
def get_me(teacher: User = Teacher, service: TeacherService = Service):
    """The signed-in teacher, their profile counts and notification switches."""
    return service.get_me(teacher)


@router.patch("/me", response_model=NotificationsResponse)
def update_me(body: UpdateTeacherMeRequest, teacher: User = Teacher, service: TeacherService = Service):
    """Turn notification switches on or off. Send only the ones that changed."""
    return service.update_notifications(teacher, body.notifications)


@router.get("/courses", response_model=TeacherCoursesResponse)
def list_courses(teacher: User = Teacher, service: TeacherService = Service):
    """The teacher's courses grouped by semester, newest first."""
    return service.list_courses(teacher)


@router.post("/courses", response_model=TeacherCourseResponse, status_code=201)
def create_course(body: CreateCourseRequest, teacher: User = Teacher, service: TeacherService = Service):
    """Create a course and get its join code. Send copyFrom to reuse a past course."""
    return service.create_course(teacher, body.code, body.name, body.section, body.semester, body.copy_from)


@router.get("/courses/{course_id}", response_model=TeacherCourseDetailResponse)
def get_course(
    course_id: str,
    background: BackgroundTasks,
    teacher: User = Teacher,
    service: TeacherService = Service,
    canvas: CanvasService = Depends(get_canvas_service),
):
    """One course with its join code, Nudge settings and all materials.
    Also syncs it with Canvas in the background when auto sync is on and it's due."""
    response = service.get_course(teacher, course_id)
    background.add_task(canvas.sync_if_due, course_id)
    return response


@router.patch("/courses/{course_id}", response_model=TeacherCourseResponse)
def update_course(
    course_id: str,
    body: UpdateCourseRequest,
    teacher: User = Teacher,
    service: TeacherService = Service,
):
    """Rename the course. The name can't be empty."""
    return service.rename_course(teacher, course_id, body.name)


@router.patch("/courses/{course_id}/settings", response_model=SettingsResponse)
def update_settings(
    course_id: str,
    body: UpdateCourseSettingsRequest,
    teacher: User = Teacher,
    service: TeacherService = Service,
):
    """Change how Nudge helps in this course. Send only the switches that changed."""
    return service.update_settings(teacher, course_id, body.model_dump(exclude_none=True))


@router.post("/courses/{course_id}/materials", response_model=MaterialResponse, status_code=201)
def upload_material(
    course_id: str,
    background: BackgroundTasks,
    file: UploadFile = File(...),
    kind: str = Form("notes"),
    restricted: bool = Form(False, description="Solution keys and rubrics: never shown to students"),
    teacher: User = Teacher,
    service: TeacherService = Service,
    ingestion: IngestionService = Depends(get_ingestion_service),
):
    """Upload a PDF or photo. It starts as 'processing' and becomes 'ready'."""
    if kind not in get_args(MaterialKind):
        raise bad_request("invalid_kind", f"kind must be one of: {', '.join(get_args(MaterialKind))}")
    response = service.upload_material(
        teacher,
        course_id,
        unquote(file.filename or "") or "Untitled",  # Expo percent-encodes multipart file names
        file.file.read(),
        file.content_type,
        kind,
        restricted,
    )
    background.add_task(ingestion.process_material, response.material.id, file.content_type)
    return response


@router.patch("/materials/{material_id}", response_model=MaterialResponse)
def update_material(
    material_id: str, body: UpdateMaterialRequest, teacher: User = Teacher, service: TeacherService = Service
):
    """Change how Nudge helps with a file (info, learning, practice, assessment, or solution: a private key),
    or correct what Nudge knows about it: label, summary, topics, date. Send only what changes."""
    return service.update_material(teacher, material_id, body)


@router.post("/materials/{material_id}/summarize", response_model=MaterialResponse)
def summarize_material(
    material_id: str,
    teacher: User = Teacher,
    service: TeacherService = Service,
    ingestion: IngestionService = Depends(get_ingestion_service),
):
    """Have Nudge read a file again and rewrite its label, summary, topics and date. Replaces any edits."""
    material = service.own_material(teacher, material_id)
    if material.restricted:
        raise ApiError(400, "solution_key", "Solution keys aren't summarized, since students never see them.")
    if material.status != "ready":
        raise ApiError(409, "not_ready", "Nudge can describe this file once it has finished reading it.")
    if not ingestion.summarize(material):
        raise ApiError(503, "nudge_busy", "Nudge couldn't describe this file right now. Try again in a minute.")
    return service.material_response(material.id)


@router.post("/materials/{material_id}/retry", response_model=MaterialResponse)
def retry_material(
    material_id: str,
    background: BackgroundTasks,
    teacher: User = Teacher,
    service: TeacherService = Service,
    ingestion: IngestionService = Depends(get_ingestion_service),
):
    """Read a file that failed again, without uploading it again."""
    response = service.retry_material(teacher, material_id)
    background.add_task(ingestion.process_material, response.material.id)
    return response


@router.get("/materials/{material_id}/link", response_model=MaterialLinkResponse)
def material_link(
    material_id: str,
    page: int | None = Query(None, ge=1, description="Page to open, from the citation"),
    teacher: User = Teacher,
    service: TeacherService = Service,
):
    """A temporary link (15 minutes) to open one of your course files, from a test chat citation."""
    return service.material_link(teacher, material_id, page)


@router.get("/courses/{course_id}/dashboard", response_model=DashboardResponse)
def dashboard(course_id: str, teacher: User = Teacher, service: TeacherService = Service):
    """Question count, active students, flagged count, trending topics and answers to review."""
    return service.dashboard(teacher, course_id)


Trending = Depends(get_trending_service)


@router.get("/trending", response_model=TrendingResponse)
def trending(teacher: User = Teacher, service: TrendingService = Trending):
    """What students asked about most this week, across your current-semester courses. Student chats only."""
    return service.trending(teacher)


@router.get("/courses/{course_id}/trending/{topic_id}", response_model=TopicDetailResponse)
def trending_topic(course_id: str, topic_id: str, teacher: User = Teacher, service: TrendingService = Trending):
    """One trending topic: student and question counts, example questions (anonymous), the files
    Nudge cited, and an AI summary with common misconceptions."""
    return service.topic(teacher, course_id, topic_id)


@router.get("/reports", response_model=ReportsResponse)
def reports(teacher: User = Teacher, service: TeacherService = Service):
    """Replies students reported, across all your courses, newest first, with how many are unread."""
    return service.reports(teacher)


@router.post("/reports/{message_id}/read", response_model=ReportResponse)
def read_report(message_id: str, teacher: User = Teacher, service: TeacherService = Service):
    """Mark a reported reply as read once the teacher opens it."""
    return service.read_report(teacher, message_id)
