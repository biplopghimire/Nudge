"""The Nudge engine pieces: Gemini client, ingestion, retrieval and citations."""

import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from app.domain import Chunk, Course, CourseSettings, Material, Message, Thread
from app.integrations.ai import (
    AIUnavailable,
    MockAIClient,
    ReplyRequest,
    Source,
    Turn,
    build_instructions,
    format_sources,
)
from app.integrations.gemini import GeminiClient, split_pdf
from app.integrations.storage import LocalStorage
from app.repositories.memory import InMemoryRepository
from app.services.chat import ChatService, merge_rankings
from app.services.common import citation_title
from app.services.ingestion import IngestionService, split_into_chunks
from tests.test_threads import C272, PROBLEM_3, send

LECTURE = Path(__file__).resolve().parent.parent / "samples" / "lecture-7-integration-by-parts.pdf"


# ---- a fake Gemini ----

def reply_body(payload: dict) -> dict:
    return {"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}, "finishReason": "STOP"}]}


def fake_gemini(handler, **kwargs) -> GeminiClient:
    return GeminiClient("test-key", transport=httpx.MockTransport(handler), **kwargs)


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    monkeypatch.setattr("app.integrations.gemini.time.sleep", lambda _: None)


def request_for(sources: list[Source], **kwargs) -> ReplyRequest:
    return ReplyRequest(question="How do I pick u?", settings=CourseSettings(), sources=sources, **kwargs)


def test_busy_model_falls_back_to_the_next():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        model = request.url.path.split("/models/")[1].split(":")[0]
        calls.append(model)
        if model == "busy":
            return httpx.Response(503, json={"error": {"message": "high demand"}})
        return httpx.Response(200, json=reply_body({"reply": "Try LIATE.", "sources": [1]}))

    client = fake_gemini(handler, chat_models=["busy", "backup"])
    reply = client.generate_reply(request_for([Source(1, "Lecture 7", 2, "LIATE rule")]))
    assert reply.text == "Try LIATE."
    assert reply.used_sources == [1]
    assert calls == ["busy", "backup"]


def test_all_models_down_raises_ai_unavailable():
    client = fake_gemini(lambda r: httpx.Response(503, json={"error": {"message": "busy"}}), chat_models=["a", "b"])
    with pytest.raises(AIUnavailable):
        client.generate_reply(request_for([]))


def test_bad_request_is_not_retried():
    calls = []

    def handler(request):
        calls.append(1)
        return httpx.Response(400, json={"error": {"message": "bad key"}})

    with pytest.raises(AIUnavailable):
        fake_gemini(handler, chat_models=["a", "b"]).generate_reply(request_for([]))
    assert len(calls) == 1


def test_restricted_sources_are_never_reported_as_used():
    handler = lambda r: httpx.Response(200, json=reply_body({"reply": "Check your last line.", "sources": [1, 2, 9]}))  # noqa: E731
    sources = [Source(1, "PS 4 Solutions", 1, "answer", restricted=True), Source(2, "Lecture 6", 4, "u-sub")]
    reply = fake_gemini(handler, chat_models=["m"]).generate_reply(request_for(sources))
    assert reply.used_sources == [2]


def test_gemini_names_a_chat():
    seen = []

    def handler(request):
        seen.append(json.loads(request.content))
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "Integration by parts"}]}}]})

    assert fake_gemini(handler, chat_models=["m"]).generate_title("How do I pick u?") == "Integration by parts"
    assert seen[0]["contents"][0]["parts"] == [{"text": "How do I pick u?"}]

    fake_gemini(handler, chat_models=["m"]).generate_title("", b"photo", "image/jpeg")
    assert seen[1]["contents"][0]["parts"][1]["inline_data"]["mime_type"] == "image/jpeg"


def test_busy_title_tries_each_model_once():
    calls = []

    def handler(request):
        calls.append(1)
        return httpx.Response(503, json={"error": {"message": "busy"}})

    with pytest.raises(AIUnavailable):
        fake_gemini(handler, chat_models=["a", "b"]).generate_title("How do I pick u?")
    assert len(calls) == 2


def test_chat_titles_are_cleaned_up_or_fall_back_to_the_question(monkeypatch):
    ai = MockAIClient()
    chat = ChatService(InMemoryRepository(), ai)
    question = "Can you explain the chain rule from lecture 5 again please?"

    monkeypatch.setattr(ai, "generate_title", lambda *args: '"Chain rule review."\n')
    assert chat.title_for(question) == "Chain rule review"

    monkeypatch.setattr(ai, "generate_title", lambda *args: "x" * 200)
    assert chat.title_for(question) == "Can you explain the chain rule"

    def down(*args):
        raise AIUnavailable("down")

    monkeypatch.setattr(ai, "generate_title", down)
    assert chat.title_for(question) == "Can you explain the chain rule"
    assert chat.title_for("", b"photo", "image/jpeg") is None  # a photo alone keeps "New chat"


def test_embeddings_are_batched_and_unit_length():
    sizes = []

    def handler(request):
        batch = json.loads(request.content)["requests"]
        sizes.append(len(batch))
        assert batch[0]["outputDimensionality"] == 768
        return httpx.Response(200, json={"embeddings": [{"values": [3.0, 4.0] + [0.0] * 766} for _ in batch]})

    vectors = fake_gemini(handler, chat_models=["m"]).embed(["text"] * 150, task="query")
    assert sizes == [50, 50, 50]
    assert len(vectors) == 150 and len(vectors[0]) == 768
    assert vectors[0][:2] == pytest.approx([0.6, 0.8])


def test_transcription_numbers_pages_across_parts():
    def handler(request):
        prompt = json.loads(request.content)["contents"][0]["parts"][1]["text"]
        first = int(prompt.rsplit("numbered from ", 1)[1].split(",")[0])
        return httpx.Response(200, json=reply_body({"pages": [{"page": first, "text": f"page {first}"}]}))

    client = fake_gemini(handler, chat_models=["m"])
    pages = client.transcribe(b"%PDF fake", "image/jpeg")
    assert [(p.page, p.text) for p in pages] == [(1, "page 1")]


def test_split_pdf_keeps_every_page():
    parts = split_pdf(LECTURE.read_bytes(), pages_per_part=3)
    assert [first for first, _ in parts] == [1, 4]


# ---- instructions ----

def test_instructions_follow_settings():
    hints = build_instructions(request_for([]))
    assert "HINTS ONLY" in hints
    full = build_instructions(ReplyRequest(question="q", settings=CourseSettings(hints_only=False), sources=[]))
    assert "HINTS ONLY" not in full
    teacher = build_instructions(request_for([], asker_role="teacher"))
    assert "HINTS ONLY" not in teacher and "teacher" in teacher
    restricted = build_instructions(request_for([Source(1, "Key", 1, "x", restricted=True)]))
    assert "SOLUTION KEY" in restricted


def test_hints_only_is_for_graded_problems_not_logistics():
    hints = build_instructions(request_for([]))
    assert "HOMEWORK" in hints
    assert "SYLLABUS questions plainly" in hints
    assert "PRACTICE exam solutions" in hints


def test_sources_are_numbered_and_tagged():
    text = format_sources([
        Source(1, "Lecture 7", 2, "LIATE", kind="slides"),
        Source(2, "PS 4 Solutions", 1, "x", restricted=True),
        Source(3, "Syllabus", 1, "Office hours", kind="syllabus"),
        Source(4, "Practice Midterm Solutions", 2, "u = x²", kind="practice"),
    ])
    assert "[1] SLIDES · Lecture 7, page 2\nLIATE" in text
    assert "[2] SOLUTION KEY · PS 4 Solutions, page 1" in text
    assert "[3] SYLLABUS · Syllabus, page 1" in text
    assert "[4] PRACTICE · Practice Midterm Solutions, page 2" in text


# ---- file kinds in chat ----

KINDS_COURSE = "course-with-every-kind"


def chat_with(files: dict[str, tuple[str, str]]) -> tuple[ChatService, Course, Thread]:
    """A course whose files are {kind: (title, text)}; solution keys are restricted."""
    repo, ai = InMemoryRepository(), MockAIClient()
    for kind, (title, text) in files.items():
        restricted = kind == "solution_key"
        repo.create_material(Material(kind, KINDS_COURSE, title, kind, 1, f"x/{kind}", restricted, "ready"))
        repo.add_chunks([Chunk(f"chunk-{kind}", KINDS_COURSE, kind, text, page=1, restricted=restricted,
                               embedding=ai.embed([text])[0])])
    course = Course(KINDS_COURSE, "67-272", "Sec 1", "Fall 2026", "prof", "ABC123",
                    settings=CourseSettings(hints_only=True, use_solution_keys=True))
    thread = Thread("t", "sam", KINDS_COURSE, "Chat", datetime.now(UTC))
    return ChatService(repo, ai), course, thread


def test_sources_carry_their_file_kind():
    chat, _, _ = chat_with({
        "syllabus": ("Syllabus.pdf", "Office hours are Tuesday"),
        "solution_key": ("PS 4 Solutions.pdf", "answer is 7"),
    })
    chunks = chat.retrieve(KINDS_COURSE, "office hours answer", include_restricted=True)
    kinds = {s.title: s.kind for s in chat._sources(chunks)}
    assert kinds == {"Syllabus": "syllabus", "PS 4": "solution_key"}


def test_syllabus_questions_get_a_direct_answer_with_hints_only_on():
    chat, course, thread = chat_with({"syllabus": ("Syllabus.pdf", "Office hours are Tuesday 4pm")})
    answer = chat.answer(thread, course, "When are office hours?", [])
    assert "Office hours are Tuesday 4pm" in answer.content
    assert [c.title for c in answer.citations] == ["Syllabus"]


def test_practice_exam_solutions_are_cited_but_homework_keys_never_are():
    chat, course, thread = chat_with({
        "practice": ("Practice Midterm Solutions.pdf", "integral substitution u equals x squared"),
        "solution_key": ("PS 4 Solutions.pdf", "integral substitution u equals x squared answer"),
    })
    answer = chat.answer(thread, course, "integral substitution", [], attachment=b"img", attachment_mime="image/png")
    assert [c.title for c in answer.citations] == ["Practice Midterm Solutions"]


# ---- ingestion ----

def test_chunks_are_capped_at_400_words():
    pieces = split_into_chunks("word " * 900 + "\n\nshort section")
    assert [len(p.split()) for p in pieces] == [400, 400, 100, 2]


def test_ingesting_a_real_pdf(tmp_path):
    repo = InMemoryRepository()
    storage = LocalStorage(str(tmp_path), "bucket")
    storage.upload("courses/x/lecture7.pdf", LECTURE.read_bytes(), "application/pdf")
    material = repo.create_material(
        Material("m7", C272, "lecture-7-integration-by-parts.pdf", "slides", 1, "courses/x/lecture7.pdf")
    )
    IngestionService(repo, MockAIClient(), storage).process_material(material.id)

    assert repo.get_material("m7").status == "ready"
    chunks = repo.list_chunks("m7")
    assert [c.page for c in chunks] == [1, 2, 3, 4]
    assert chunks[1].content.startswith("Lecture 7, page 2. ")
    assert "LIATE" in chunks[1].content
    assert all(len(c.embedding) == 768 for c in chunks)


def test_missing_file_marks_material_failed(tmp_path):
    repo = InMemoryRepository()
    material = repo.create_material(Material("m8", C272, "Gone.pdf", "notes", 1, "nowhere.pdf"))
    IngestionService(repo, MockAIClient(), LocalStorage(str(tmp_path), "b")).process_material(material.id)
    assert repo.get_material("m8").status == "failed"


def test_local_storage_rejects_paths_outside_its_folder(tmp_path):
    with pytest.raises(ValueError):
        LocalStorage(str(tmp_path), "b").upload("../escape.txt", b"x", None)


# ---- retrieval and citations ----

def test_merge_prefers_chunks_found_both_ways():
    a, b, c = (Chunk(i, C272, "m", i) for i in "abc")
    assert [x.id for x in merge_rankings([a, b], [b, c])][0] == "b"


def test_citation_titles():
    assert citation_title("Lecture 6 - Substitution.pdf") == "Lecture 6"
    assert citation_title("lecture-7-integration-by-parts.pdf") == "Lecture 7"
    assert citation_title("Problem_Set_4.pdf") == "Problem Set 4"
    assert citation_title("Syllabus.pdf") == "Syllabus"
    screenshot = "Screenshot 2026-10-29 at 12.25.36 AM-70B62FA5-76AA-41FD-B35E-BB958B925F72.png"
    assert citation_title(screenshot) == "Screenshot Oct 29"
    assert citation_title("IMG_0042-70B62FA5-76AA-41FD-B35E-BB958B925F72.jpg") == "IMG 0042"


def test_ai_outage_returns_503_and_saves_nothing(client, sam, monkeypatch):
    def down(*args, **kwargs):
        raise AIUnavailable("down")

    monkeypatch.setattr(client.app.state.container.ai, "generate_reply", down)
    before = len(client.get(f"/threads/{PROBLEM_3}", headers=sam).json()["messages"])
    response = send(client, sam, PROBLEM_3, "Is this right?")
    assert response.status_code == 503
    assert response.json()["error"] == "nudge_busy"
    assert len(client.get(f"/threads/{PROBLEM_3}", headers=sam).json()["messages"]) == before


def test_upload_embeddings_wait_out_the_rate_limit(monkeypatch):
    waits = []
    monkeypatch.setattr("app.integrations.gemini.time.sleep", waits.append)
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) == 1:
            return httpx.Response(429, json={"error": {"message": "quota", "details": [{"retryDelay": "12s"}]}})
        batch = json.loads(request.content)["requests"]
        return httpx.Response(200, json={"embeddings": [{"values": [1.0] + [0.0] * 767} for _ in batch]})

    vectors = fake_gemini(handler, chat_models=["m"]).embed(["a", "b"], task="document")
    assert len(vectors) == 2
    assert waits == [12.0]


def test_question_embeddings_do_not_wait_long():
    handler = lambda r: httpx.Response(429, json={"error": {"message": "quota"}})  # noqa: E731
    with pytest.raises(AIUnavailable):
        fake_gemini(handler, chat_models=["m"]).embed(["question"], task="query")


class RateLimitedAI(MockAIClient):
    def embed(self, texts, task="document"):
        error = AIUnavailable("quota")
        error.rate_limited = True
        raise error


def test_failed_file_records_a_reason_and_progress(tmp_path):
    repo = InMemoryRepository()
    storage = LocalStorage(str(tmp_path), "bucket")
    storage.upload("courses/x/l7.pdf", LECTURE.read_bytes(), "application/pdf")
    repo.create_material(Material("m9", C272, "Lecture 7.pdf", "slides", 1, "courses/x/l7.pdf"))
    repo.start_processing("m9")
    IngestionService(repo, RateLimitedAI(), storage).process_material("m9")

    material = repo.get_material("m9")
    assert material.status == "failed"
    assert "usage limit" in material.error
    assert material.progress >= 75  # it got through reading the pages first


def test_missing_text_reason(tmp_path):
    repo = InMemoryRepository()
    repo.create_material(Material("m10", C272, "Gone.pdf", "notes", 1, "nowhere.pdf"))
    IngestionService(repo, MockAIClient(), LocalStorage(str(tmp_path), "b")).process_material("m10")
    assert repo.get_material("m10").error == "The uploaded file couldn't be found. Upload it again."


def test_teacher_can_retry_a_failed_file(client, prof_h):
    lecture = "d0000000-0006-4000-8000-000000000001"
    repo = client.app.state.container.repo
    repo.set_material_status(lecture, "failed", "The AI service was busy while reading this file.")

    detail = client.get(f"/teacher/courses/{C272}", headers=prof_h).json()
    failed = next(m for m in detail["materials"] if m["id"] == lecture)
    assert failed["status"] == "failed" and "busy" in failed["error"]

    retried = client.post(f"/teacher/materials/{lecture}/retry", headers=prof_h)
    assert retried.status_code == 200
    assert retried.json()["material"]["status"] == "processing"
    assert retried.json()["material"]["error"] is None


def test_students_cannot_retry(client, sam):
    lecture = "d0000000-0006-4000-8000-000000000001"
    assert client.post(f"/teacher/materials/{lecture}/retry", headers=sam).status_code == 403


# ---- follow-ups ----

def test_follow_up_searches_with_the_conversation():
    """'Can I have the answer?' names no topic; the earlier messages do."""
    repo, ai, COURSE = InMemoryRepository(), MockAIClient(), "course-with-three-chunks"
    texts = {
        "interval": "2D interval counting: build a persistent tree of segments sorted by y coordinate",
        "parens": "Paren matching: reduce each subtree to unmatched open and close counts",
        "answer": "Can you give the answer to the select function? It returns the answer by index",
    }
    repo.add_chunks([Chunk(key, COURSE, key, text, embedding=ai.embed([text])[0]) for key, text in texts.items()])
    history = [
        Message("1", "t", "teacher", "Explain the 2D interval counting problem", None),
        Message("2", "t", "nudge", "It counts the segments below a query point using a persistent tree.", None),
    ]
    chat = ChatService(repo, ai)
    question = "Can I have the answer?"
    alone = chat.retrieve(COURSE, question, False)
    with_context = chat.retrieve(COURSE, question, False, chat._search_context(history))
    assert alone[0].id == "answer"
    assert with_context[0].id == "interval"


def test_earlier_photo_is_resent_with_follow_ups(client, sam, monkeypatch):
    seen = []
    ai = client.app.state.container.ai
    original = ai.generate_reply
    monkeypatch.setattr(ai, "generate_reply", lambda request: seen.append(request) or original(request))

    send(client, sam, PROBLEM_3, attachment=("work.png", b"png-bytes", "image/png"), source="camera")
    send(client, sam, PROBLEM_3, "What about step 3?")

    follow_up = seen[-1]
    assert follow_up.attachment is None
    photo_turns = [t for t in follow_up.history if t.attachment]
    assert len(photo_turns) == 1
    assert photo_turns[0].attachment == b"png-bytes"
    assert photo_turns[0].text.startswith("[sent a photo]")


def test_gemini_gets_history_with_attachments():
    bodies = []

    def handler(request):
        bodies.append(json.loads(request.content))
        return httpx.Response(200, json=reply_body({"reply": "Step 3 drops a sign.", "sources": []}))

    history = [
        Turn("student", "[sent a photo]", b"img", "image/png"),
        Turn("nudge", "Step 2 looks right."),
    ]
    fake_gemini(handler, chat_models=["m"]).generate_reply(request_for([], history=history))
    contents = bodies[0]["contents"]
    assert [c["role"] for c in contents] == ["user", "model", "user"]
    assert contents[0]["parts"][1]["inline_data"]["mime_type"] == "image/png"


def test_instructions_cover_follow_ups():
    assert "follow-ups" in build_instructions(request_for([]))
