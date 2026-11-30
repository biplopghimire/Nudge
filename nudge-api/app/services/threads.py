"""Chats, for students and teachers. One method per /threads endpoint.

Students chat in courses they are enrolled in, teachers in courses they teach.
Each thread records its owner's role: "hints only" applies to student threads
only, and teacher threads are left out of dashboard counts.
"""

from app.domain import AttachmentSource, Course, Message, Thread, User
from app.errors import ApiError, bad_request, not_found
from app.integrations.ai import HISTORY_TURNS
from app.integrations.storage import StorageClient
from app.repositories.base import Repository
from app.schemas.threads import (
    RetryReplyResponse,
    SendMessageResponse,
    ThreadDetailResponse,
    ThreadResponse,
    ThreadsResponse,
)
from app.services.chat import ChatService, EarlierAttachment
from app.services.common import new_id, utc_now
from app.services.views import Views

ATTACHMENT_EXTENSIONS = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/heic": "heic",
    "image/webp": "webp",
    "application/pdf": "pdf",
}
MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
NEW_CHAT_TITLE = "New chat"
# Chats still called one of these are named by the AI after their first message.
DEFAULT_TITLES = {NEW_CHAT_TITLE, "Teacher chat"}


class ThreadService:
    def __init__(self, repo: Repository, storage: StorageClient, chat: ChatService, views: Views):
        self.repo = repo
        self.storage = storage
        self.chat = chat
        self.views = views

    # ---- access checks ----

    def _course_for(self, user: User, course_id: str) -> Course:
        course = self.repo.get_course(course_id)
        if user.role == "teacher":
            allowed = course is not None and course.teacher_id == user.id
        else:
            allowed = course is not None and self.repo.is_enrolled(user.id, course_id)
        if not allowed:
            raise not_found("Course")
        return course

    def _attachment_of(self, message: Message) -> tuple[bytes, str] | None:
        """A sent photo or PDF, read back from storage."""
        if not message.attachment_path:
            return None
        extension = message.attachment_path.rsplit(".", 1)[-1]
        mime_type = next((mime for mime, ext in ATTACHMENT_EXTENSIONS.items() if ext == extension), None)
        data = self.storage.download(message.attachment_path) if mime_type else b""
        return (data, mime_type) if data else None

    def _latest_attachment(self, history: list[Message]) -> EarlierAttachment | None:
        """The last photo or PDF still within the history the AI sees, so "what about step 3?" works."""
        message = next((m for m in reversed(history[-HISTORY_TURNS:]) if m.attachment_path), None)
        attached = self._attachment_of(message) if message else None
        return EarlierAttachment(message.id, *attached) if attached else None

    def _own_thread(self, user: User, thread_id: str) -> Thread:
        thread = self.repo.get_thread(thread_id)
        if not thread or thread.user_id != user.id:
            raise not_found("Chat")
        return thread

    # ---- chats ----

    def list_threads(self, user: User, query: str | None) -> ThreadsResponse:
        threads = self.repo.list_threads(user.id, query.strip() if query else None)
        return ThreadsResponse(threads=[self.views.thread(t) for t in threads])

    def create_thread(
        self, user: User, course_id: str, assignment_id: str | None, title: str | None
    ) -> ThreadResponse:
        self._course_for(user, course_id)
        assignment = None
        if assignment_id:
            assignment = self.repo.get_assignment(assignment_id)
            if not assignment or assignment.course_id != course_id:
                raise not_found("Assignment")
        if not title or not title.strip():
            title = assignment.title if assignment else NEW_CHAT_TITLE
        thread = self.repo.create_thread(
            Thread(
                id=new_id(),
                user_id=user.id,
                course_id=course_id,
                title=title.strip(),
                updated_at=utc_now(),
                assignment_id=assignment_id,
                owner_role=user.role,
            )
        )
        return ThreadResponse(thread=self.views.thread(thread))

    def get_thread(self, user: User, thread_id: str) -> ThreadDetailResponse:
        thread = self._own_thread(user, thread_id)
        return ThreadDetailResponse(
            thread=self.views.thread(thread),
            messages=[self.views.message(m) for m in self.repo.list_messages(thread.id)],
        )

    def send_message(
        self,
        user: User,
        thread_id: str,
        content: str,
        attachment: bytes | None,
        attachment_mime: str | None,
        attachment_source: AttachmentSource | None,
    ) -> SendMessageResponse:
        thread = self._own_thread(user, thread_id)
        course = self.repo.get_course(thread.course_id)
        content = content.strip()
        if not content and not attachment:
            raise bad_request("empty_message", "Type a question or add a photo or PDF.")

        attachment_path = attachment_type = None
        if attachment:
            extension = ATTACHMENT_EXTENSIONS.get(attachment_mime or "")
            if not extension:
                raise bad_request("unsupported_file", "Attach a photo or a PDF.")
            if len(attachment) > MAX_ATTACHMENT_BYTES:
                raise bad_request("file_too_large", "Attachments can be up to 20 MB.")
            if not attachment_source:
                raise bad_request("missing_source", "Say where the attachment came from: camera, library or files.")
            attachment_type = "pdf" if extension == "pdf" else "image"
            # Saved for the chat history only. It is not chunked, embedded or
            # added to the course materials.
            attachment_path = f"uploads/{user.id}/{new_id()}.{extension}"
            self.storage.upload(attachment_path, attachment, attachment_mime)

        history = current_versions(self.repo.list_messages(thread.id))
        earlier = None if attachment else self._latest_attachment(history)
        asked_at = utc_now()
        # Ask first, so a failed answer doesn't leave a question with no reply.
        answer = self.chat.answer(thread, course, content, history, attachment, attachment_mime, earlier)
        sent = self.repo.add_message(
            Message(
                id=new_id(),
                thread_id=thread.id,
                role=user.role,
                content=content,
                created_at=asked_at,
                attachment_path=attachment_path,
                attachment_type=attachment_type,
                attachment_source=attachment_source if attachment else None,
            )
        )
        reply = self.repo.add_message(
            Message(
                id=new_id(),
                thread_id=thread.id,
                role="nudge",
                content=answer.content,
                created_at=utc_now(),
                citations=answer.citations,
            )
        )
        if not history and thread.title in DEFAULT_TITLES:
            title = self.chat.title_for(content, attachment, attachment_mime)
            if title:
                self.repo.rename_thread(thread.id, title)
        self.repo.touch_thread(thread.id, reply.created_at)
        return SendMessageResponse(sent_message=self.views.message(sent), reply=self.views.message(reply))

    def retry_reply(self, user: User, thread_id: str, message_id: str) -> RetryReplyResponse:
        """Ask again for the chat's latest reply. Every version is kept as its own message, so a
        reported one still shows the teacher what was flagged and the app can switch between them."""
        thread = self._own_thread(user, thread_id)
        messages = self.repo.list_messages(thread.id)
        latest = messages[-1] if messages else None
        target = next((m for m in messages if m.id == message_id), None)
        if (
            not latest or latest.role != "nudge" or not target or target.role != "nudge"
            or _first_version(target) != _first_version(latest)
        ):
            raise ApiError(409, "not_latest_reply", "Only the latest reply can be retried.")
        asked_index = next((i for i in range(len(messages) - 1, -1, -1) if messages[i].role != "nudge"), None)
        if asked_index is None:
            raise ApiError(409, "not_latest_reply", "Only the latest reply can be retried.")
        question = messages[asked_index]
        history = current_versions(messages[:asked_index])
        attached = self._attachment_of(question)
        attachment, attachment_mime = attached if attached else (None, None)
        earlier = None if attached else self._latest_attachment(history)

        course = self.repo.get_course(thread.course_id)
        answer = self.chat.answer(thread, course, question.content, history, attachment, attachment_mime, earlier)
        reply = self.repo.add_message(
            Message(id=new_id(), thread_id=thread.id, role="nudge", content=answer.content,
                    created_at=utc_now(), citations=answer.citations, retry_of=_first_version(latest))
        )
        self.repo.touch_thread(thread.id, reply.created_at)
        return RetryReplyResponse(reply=self.views.message(reply))


def _first_version(message: Message) -> str:
    return message.retry_of or message.id


def current_versions(messages: list[Message]) -> list[Message]:
    """The chat as the AI sees it: a retried reply counts only as its newest version."""
    newest = {_first_version(m): m.id for m in messages if m.role == "nudge"}
    return [m for m in messages if m.role != "nudge" or newest[_first_version(m)] == m.id]
