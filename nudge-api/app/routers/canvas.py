"""Canvas endpoints: a teacher's Canvas connection, previewing and importing a Canvas
course, and keeping a course in sync. All the logic is in services/canvas.py."""

import secrets

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query
from fastapi.responses import Response

from app.deps import current_teacher, get_canvas_service, get_container
from app.domain import User
from app.errors import ApiError
from app.schemas.canvas import (
    CanvasConnectionResponse,
    CanvasCoursesResponse,
    CanvasImportRequest,
    CanvasImportResponse,
    CanvasLinkResponse,
    CanvasPreviewResponse,
    CanvasSyncDueResponse,
    CanvasSyncResponse,
    ConnectCanvasRequest,
    UpdateCanvasLinkRequest,
)
from app.services.canvas import CanvasService

router = APIRouter(tags=["canvas"])

Teacher = Depends(current_teacher)
Service = Depends(get_canvas_service)


@router.get("/teacher/canvas", response_model=CanvasConnectionResponse)
def get_connection(teacher: User = Teacher, canvas: CanvasService = Service):
    """Whether the teacher has connected Canvas, and as whom."""
    return canvas.get_connection(teacher)


@router.put("/teacher/canvas", response_model=CanvasConnectionResponse)
def connect(body: ConnectCanvasRequest, teacher: User = Teacher, canvas: CanvasService = Service):
    """Connect Canvas with an access token (Canvas > Account > Settings > New access token).
    Nudge checks it with Canvas, then stores it encrypted. It's never sent back."""
    return canvas.connect(teacher, body.canvas_url, body.token)


@router.delete("/teacher/canvas", response_model=CanvasConnectionResponse)
def disconnect(teacher: User = Teacher, canvas: CanvasService = Service):
    """Forget the teacher's Canvas token. Imported files stay; auto sync stops working."""
    return canvas.disconnect(teacher)


@router.get("/teacher/canvas/courses", response_model=CanvasCoursesResponse)
def list_courses(teacher: User = Teacher, canvas: CanvasService = Service):
    """The teacher's Canvas courses, newest first."""
    return canvas.list_courses(teacher)


@router.get("/teacher/canvas/courses/{canvas_course_id}/preview", response_model=CanvasPreviewResponse)
def preview(
    canvas_course_id: str,
    course_id: str | None = Query(None, alias="courseId", description="Compare with this Nudge course"),
    teacher: User = Teacher,
    canvas: CanvasService = Service,
):
    """Everything an import would bring in, so the teacher can pick. Each item says whether
    it's new, already in the Nudge course, left out before, or can't be imported."""
    return canvas.preview(teacher, canvas_course_id, course_id)


@router.post("/teacher/courses/{course_id}/canvas/import", response_model=CanvasImportResponse, status_code=202)
def start_import(
    course_id: str,
    body: CanvasImportRequest,
    background: BackgroundTasks,
    teacher: User = Teacher,
    canvas: CanvasService = Service,
):
    """Import the picked syllabus, files and deadlines, and link the course to Canvas.
    Files show up as 'processing' right away and are downloaded and read in the background."""
    response, pending = canvas.start_import(teacher, course_id, body)
    background.add_task(canvas.download_and_process, pending)
    return response


@router.get("/teacher/courses/{course_id}/canvas", response_model=CanvasLinkResponse)
def get_link(course_id: str, background: BackgroundTasks, teacher: User = Teacher, canvas: CanvasService = Service):
    """The Canvas course this course is linked to, auto sync, and the last sync."""
    response = canvas.get_link(teacher, course_id)
    background.add_task(canvas.sync_if_due, course_id)
    return response


@router.patch("/teacher/courses/{course_id}/canvas", response_model=CanvasLinkResponse)
def update_link(
    course_id: str, body: UpdateCanvasLinkRequest, teacher: User = Teacher, canvas: CanvasService = Service
):
    """Turn auto sync on or off."""
    return canvas.update_link(teacher, course_id, body.auto_sync)


@router.delete("/teacher/courses/{course_id}/canvas", response_model=CanvasLinkResponse)
def unlink(course_id: str, teacher: User = Teacher, canvas: CanvasService = Service):
    """Stop syncing with Canvas. Everything already imported stays."""
    return canvas.unlink(teacher, course_id)


@router.post("/teacher/courses/{course_id}/canvas/sync", response_model=CanvasSyncResponse, status_code=202)
def sync_now(course_id: str, background: BackgroundTasks, teacher: User = Teacher, canvas: CanvasService = Service):
    """Bring in what's new in Canvas now: new files and deadlines, changed due dates, a changed syllabus."""
    response, pending = canvas.sync_now(teacher, course_id)
    background.add_task(canvas.download_and_process, pending)
    return response


@router.get("/canvas/thumbnails/{token}", include_in_schema=False)
def thumbnail(token: str, canvas: CanvasService = Service):
    """A small JPEG of a Canvas file's first page, from a link in the preview (expires after a few hours)."""
    headers = {"Cache-Control": "private, max-age=86400"}
    return Response(canvas.thumbnail(token), media_type="image/jpeg", headers=headers)


@router.get("/canvas/previews/{token}", include_in_schema=False)
def preview_content(token: str, canvas: CanvasService = Service):
    """The whole file, page or assignment instructions, to look at before importing."""
    data, content_type, name = canvas.preview_content(token)
    filename = canvas.preview_filename(name, content_type).replace('"', "")
    return Response(
        data,
        media_type=content_type,
        headers={"Content-Disposition": f'inline; filename="{filename}"', "Cache-Control": "private, max-age=600"},
    )


@router.post("/canvas/sync-due", response_model=CanvasSyncDueResponse, include_in_schema=False)
def sync_due(
    background: BackgroundTasks,
    x_nudge_cron: str | None = Header(None),
    container=Depends(get_container),
):
    """For a scheduler (Cloud Scheduler): sync every course with auto sync on that's due.
    Needs the X-Nudge-Cron header to match NUDGE_CRON_SECRET."""
    expected = container.settings.cron_secret
    if not expected or not x_nudge_cron or not secrets.compare_digest(x_nudge_cron, expected):
        raise ApiError(404, "not_found", "Not found.")
    canvas = container.canvas_import
    background.add_task(canvas.sync_all_due)
    return CanvasSyncDueResponse(courses=canvas.count_due())
