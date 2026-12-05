from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from app.domain import MaterialKind
from app.schemas.common import (
    CamelModel,
    CourseOut,
    CourseSettingsOut,
    FlagOut,
    MaterialOut,
    TeacherCourseOut,
    UserOut,
)


class TeacherUserOut(UserOut):
    department: str | None = None


class TeacherStatsOut(CamelModel):
    sections_now: int
    students: int
    semesters: int


class TeacherNotifications(CamelModel):
    flagged_answers: bool | None = None
    weekly_digest: bool | None = None


class TeacherMeResponse(CamelModel):
    user: TeacherUserOut
    stats: TeacherStatsOut
    notifications: TeacherNotifications


class UpdateTeacherMeRequest(CamelModel):
    notifications: TeacherNotifications


class NotificationsResponse(CamelModel):
    notifications: TeacherNotifications


class SemesterGroupOut(CamelModel):
    name: str
    is_current: bool
    courses: list[CourseOut]


class TeacherCoursesResponse(CamelModel):
    semesters: list[SemesterGroupOut]


class CopyFrom(CamelModel):
    course_id: str
    materials: bool = True
    settings: bool = True
    shift_deadlines: bool = True


class CreateCourseRequest(CamelModel):
    code: str
    name: str
    section: str
    semester: str
    copy_from: CopyFrom | None = None


class UpdateCourseRequest(CamelModel):
    name: str


class TeacherCourseResponse(CamelModel):
    course: TeacherCourseOut


class TeacherCourseDetailResponse(CamelModel):
    course: TeacherCourseOut
    settings: CourseSettingsOut
    materials: list[MaterialOut]


class UpdateCourseSettingsRequest(CamelModel):
    hints_only: bool | None = None
    use_solution_keys: bool | None = None
    cite_materials: bool | None = None
    deadline_reminders: bool | None = None


class SettingsResponse(CamelModel):
    settings: CourseSettingsOut


class MaterialResponse(CamelModel):
    material: MaterialOut


Topic = Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)]


class UpdateMaterialRequest(CamelModel):
    """Send only what changes. An empty label or summary, or a null date, clears it."""

    help_level: Literal["info", "learning", "practice", "assessment", "solution"] | None = None
    label: str | None = Field(None, max_length=60)
    summary: str | None = Field(None, max_length=600)
    topics: list[Topic] | None = Field(None, max_length=8)
    date_in_file: date | None = None


class CourseStatsOut(CamelModel):
    question_count: int
    active_students: int
    flagged_count: int


class TrendingTopicOut(CamelModel):
    """What students in one course asked Nudge about most this week."""

    id: str  # the assignment's id, or one made from the chat title
    course_id: str
    course_code: str
    section: str  # "Sec 1": Home names it when the teacher has more than one current class or section
    title: str  # "PS 4", or a chat title like "Chain rule vs. u-sub"
    student_count: int  # distinct students who chatted about it this week


class TrendingResponse(CamelModel):
    topics: list[TrendingTopicOut]


class TopicMaterialOut(CamelModel):
    """A course file related to a trending topic: its assignment's file, or one Nudge cited."""

    id: str
    title: str
    kind: MaterialKind
    pages: list[int]  # pages Nudge cited, in order
    citation_count: int  # how many of Nudge's replies this week cited it


class TopicDetailResponse(CamelModel):
    """One trending topic up close, for the teacher."""

    topic: TrendingTopicOut
    question_count: int  # student questions about it this week
    questions: list[str]  # up to 5 recent ones, without who asked
    overview: str | None  # AI summary of where students get stuck; null when it couldn't be written
    misconceptions: list[str]
    materials: list[TopicMaterialOut]


class DashboardResponse(CamelModel):
    stats: CourseStatsOut
    trending: list[TrendingTopicOut]
    needs_review: list[FlagOut]


class ReportReasonOut(CamelModel):
    reason: Literal["wrong answer", "gave away answer", "other"]
    note: str | None = None
    created_at: datetime


class ReportOut(CamelModel):
    """A Nudge reply students reported, with every report on it."""

    id: str  # the reported reply's message id
    course_id: str
    course_code: str
    topic: str | None = None  # the assignment, or the chat's title
    question: str | None = None  # what the student asked
    reply: str
    reasons: list[ReportReasonOut]  # oldest first
    flag_count: int
    unread: bool  # a report the teacher hasn't opened yet
    created_at: datetime  # the latest report


class ReportsResponse(CamelModel):
    reports: list[ReportOut]  # newest first
    unread_count: int


class ReportResponse(CamelModel):
    report: ReportOut
