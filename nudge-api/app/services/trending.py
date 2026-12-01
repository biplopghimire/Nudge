"""Trending topics: what students asked Nudge about most this week, and a closer look at one.

Student chats from the last 7 days are grouped by assignment, or by similar titles when a
chat has none (app/services/topics.py). A topic needs at least TRENDING_MIN_STUDENTS
different students; more chats from the same student don't make it trend. Teacher chats,
and chats still named "New chat", are left out.
"""

import logging
import re
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from app.config import Settings
from app.domain import Course, Message, Thread, User
from app.errors import not_found
from app.integrations.ai import AIClient, AIUnavailable, TopicQuestion, TopicRequest, TopicSummary
from app.repositories.base import Repository
from app.schemas.teacher import TopicDetailResponse, TopicMaterialOut, TrendingResponse, TrendingTopicOut
from app.services.common import utc_now
from app.services.threads import DEFAULT_TITLES
from app.services.topics import group_titles, key_words

log = logging.getLogger(__name__)

ACTIVITY_WINDOW = timedelta(days=7)
TRENDING_LIMIT = 5
TRENDING_MIN_STUDENTS = 2  # one student asking again and again isn't a trend
EXAMPLE_QUESTIONS = 5  # shown to the teacher, newest first
EXAMPLE_CHARS = 200
SUMMARY_QUESTIONS = 30  # newest questions (with Nudge's replies) the AI reads for the summary
RELATED_MATERIALS = 5
SUMMARY_CACHE_SIZE = 256

# Summaries by topic and its newest question: written once, again only when someone asks something new.
_summaries: OrderedDict[tuple, TopicSummary] = OrderedDict()

_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b")


@dataclass
class TopicGroup:
    id: str
    title: str
    threads: list[Thread] = field(default_factory=list)  # newest first
    students: set[str] = field(default_factory=set)
    latest: datetime | None = None
    exact: bool = True  # its title says just the topic, not a more specific question


def topic_groups(repo: Repository, course: Course) -> list[TopicGroup]:
    """Every topic in the course's student chats this week, most students first, then most recent."""
    threads = repo.list_recent_student_threads(course.id, utc_now() - ACTIVITY_WINDOW)
    threads = sorted(threads, key=lambda t: t.updated_at, reverse=True)
    titled = [t for t in threads if not t.assignment_id and t.title.strip() and t.title not in DEFAULT_TITLES]
    titled_ids = {t.id for t in titled}
    topic_of = group_titles(" ".join(t.title.split()) for t in titled)

    groups: dict[str, TopicGroup] = {}
    for thread in threads:
        assignment = repo.get_assignment(thread.assignment_id) if thread.assignment_id else None
        if assignment:
            key, title, exact = assignment.id, assignment.short_title or assignment.title, True
        elif thread.id in titled_ids:
            title = " ".join(thread.title.split())
            topic = topic_of[title]
            key = str(uuid.uuid5(uuid.NAMESPACE_URL, f"nudge:{course.id}:{' '.join(sorted(topic))}"))
            exact = key_words(title) == topic
        else:
            continue
        group = groups.setdefault(key, TopicGroup(key, title, latest=thread.updated_at, exact=exact))
        if exact and (not group.exact or len(title) < len(group.title)):
            group.title, group.exact = title, True  # name it after its shortest general title
        group.threads.append(thread)
        group.students.add(thread.user_id)
    return sorted(groups.values(), key=lambda g: (len(g.students), g.latest), reverse=True)


def trending_topics(repo: Repository, course: Course) -> list[TrendingTopicOut]:
    """The course's topics with enough different students to count as trending."""
    return [_topic_out(g, course) for g in topic_groups(repo, course) if len(g.students) >= TRENDING_MIN_STUDENTS]


def _topic_out(group: TopicGroup, course: Course) -> TrendingTopicOut:
    return TrendingTopicOut(
        id=group.id,
        course_id=course.id,
        course_code=course.code,
        section=course.section,
        title=group.title,
        student_count=len(group.students),
    )


class TrendingService:
    def __init__(self, repo: Repository, ai: AIClient, settings: Settings):
        self.repo = repo
        self.ai = ai
        self.settings = settings

    def trending(self, teacher: User) -> TrendingResponse:
        """The week's top topics across the teacher's current-semester courses, for Home."""
        topics = [
            topic
            for course in self.repo.list_courses_for_teacher(teacher.id)
            if course.semester == self.settings.current_semester
            for topic in trending_topics(self.repo, course)
        ]
        topics.sort(key=lambda t: t.student_count, reverse=True)  # stable: keeps each course's own order
        return TrendingResponse(topics=topics[:TRENDING_LIMIT])

    def topic(self, teacher: User, course_id: str, topic_id: str) -> TopicDetailResponse:
        """One topic up close: how many asked, example questions, the files Nudge cited, and an
        AI summary of where students get stuck. The summary is left empty if the AI can't write it."""
        course = self.repo.get_course(course_id)
        if not course or course.teacher_id != teacher.id:
            raise not_found("Course")
        group = next((g for g in topic_groups(self.repo, course) if g.id == topic_id), None)
        if not group:
            raise not_found("Topic")

        since = utc_now() - ACTIVITY_WINDOW
        asked: list[tuple[Message, Message | None, Thread]] = []  # (question, Nudge's reply, chat)
        cited: dict[str, dict] = {}
        for thread in group.threads:
            messages = self.repo.list_messages(thread.id)
            for index, message in enumerate(messages):
                if message.role == "nudge" and not message.retry_of and message.created_at >= since:
                    for citation in message.citations:
                        entry = cited.setdefault(citation.material_id, {"count": 0, "pages": set()})
                        entry["count"] += 1
                        if citation.page:
                            entry["pages"].add(citation.page)
                if message.role != "student" or message.created_at < since:
                    continue
                reply = next(
                    (m for m in messages[index + 1 :] if m.role == "nudge" and not m.retry_of),
                    None,
                )
                asked.append((message, reply, thread))
        asked.sort(key=lambda a: a[0].created_at, reverse=True)

        names = {thread.user_id: self._name_words(thread.user_id) for thread in group.threads}
        texts = [(self._anonymize(q.content, names[t.user_id]), r) for q, r, t in asked if q.content.strip()]
        materials = self._materials(course, group, cited)
        summary = self._summary(course, group, asked, texts, materials)
        return TopicDetailResponse(
            topic=_topic_out(group, course),
            question_count=len(asked),
            questions=self._examples([text for text, _ in texts]),
            overview=summary.overview if summary else None,
            misconceptions=summary.misconceptions if summary else [],
            materials=materials,
        )

    def _name_words(self, user_id: str) -> list[str]:
        user = self.repo.get_user(user_id)
        return [w for w in (user.name.split() if user else []) if len(w) > 1]

    @staticmethod
    def _anonymize(text: str, name_words: list[str]) -> str:
        """Questions are shown without who asked; also take the asker's own name and any email out of the text."""
        text = _EMAIL.sub("[email]", text)
        for word in name_words:
            text = re.sub(rf"\b{re.escape(word)}\b", "[student]", text, flags=re.IGNORECASE)
        return " ".join(text.split())

    @staticmethod
    def _examples(texts: list[str]) -> list[str]:
        seen: set[str] = set()
        examples = []
        for text in texts:
            short = text if len(text) <= EXAMPLE_CHARS else text[: EXAMPLE_CHARS - 1].rstrip() + "…"
            if short.lower() not in seen:
                seen.add(short.lower())
                examples.append(short)
            if len(examples) == EXAMPLE_QUESTIONS:
                break
        return examples

    def _materials(self, course: Course, group: TopicGroup, cited: dict[str, dict]) -> list[TopicMaterialOut]:
        """The assignment's own file first, then the files Nudge cited most in these chats."""
        order = sorted(cited, key=lambda m: cited[m]["count"], reverse=True)
        assignment = self.repo.get_assignment(group.id)
        if assignment and assignment.course_id == course.id and assignment.material_id:
            order = [assignment.material_id] + [m for m in order if m != assignment.material_id]
        out = []
        for material_id in order:
            material = self.repo.get_material(material_id)
            if not material or material.course_id != course.id:
                continue
            entry = cited.get(material_id, {"count": 0, "pages": set()})
            out.append(
                TopicMaterialOut(
                    id=material.id,
                    title=material.title,
                    kind=material.kind,
                    pages=sorted(entry["pages"]),
                    citation_count=entry["count"],
                )
            )
        return out[:RELATED_MATERIALS]

    def _summary(
        self,
        course: Course,
        group: TopicGroup,
        asked: list[tuple[Message, Message | None, Thread]],
        texts: list[tuple[str, Message | None]],
        materials: list[TopicMaterialOut],
    ) -> TopicSummary | None:
        if not texts:
            return None
        key = (course.id, group.id, asked[0][0].id, len(asked))
        if key in _summaries:
            _summaries.move_to_end(key)
            return _summaries[key]
        request = TopicRequest(
            title=group.title,
            questions=[
                TopicQuestion(text, reply.content if reply else None) for text, reply in texts[:SUMMARY_QUESTIONS]
            ],
            materials=[m.title for m in materials],
        )
        try:
            summary = self.ai.summarize_topic(request)
        except AIUnavailable as error:
            log.warning("Topic summary for %s couldn't be written: %s", group.id, error)
            return None
        _summaries[key] = summary
        while len(_summaries) > SUMMARY_CACHE_SIZE:
            _summaries.popitem(last=False)
        return summary
