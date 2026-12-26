"""The Nudge engine pieces: Gemini client, ingestion, retrieval and citations."""

import json
from pathlib import Path

import httpx
import pytest

from app.domain import Chunk, CourseSettings, Material, Message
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

def test_instructions_follow_the_help_level():
    def rules(level: str) -> str:
        return build_instructions(request_for([], help_level=level))

    assert "directly and completely" in rules("info")
    assert "Explain clearly" in rules("learning")
    assert "PRACTICE" in rules("practice") and "Never give the final answer" in rules("practice")
    assert "never see the course's quizzes or exams" in rules("learning")
    teacher = build_instructions(request_for([], asker_role="teacher", help_level="assessment"))
    assert "never see the course's quizzes" not in teacher and "teacher" in teacher
    restricted = build_instructions(request_for([Source(1, "Key", 1, "x", restricted=True)]))
    assert "never mention that they exist" in restricted


def test_sources_are_numbered_and_tagged():
    text = format_sources([
        Source(1, "Lecture 7", 2, "LIATE", level="learning"),
        Source(2, "PS 4 Solutions", 1, "x", restricted=True),
        Source(3, "Quiz 2", None, "q", level="assessment"),
    ])
    assert "[1] LEARNING MATERIAL, explain freely Lecture 7, page 2\nLIATE" in text
    assert "[2] SOLUTION KEY (private) PS 4 Solutions, page 1" in text
    assert "[3] QUIZ/EXAM Quiz 2" in text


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


# ---- the course's materials and today's date ----

def test_materials_list_names_files_dates_and_due_dates():
    from datetime import date

    from app.integrations.ai import MaterialEntry, format_materials

    text = format_materials(
        [
            MaterialEntry("Syllabus", "syllabus", "info", date(2026, 8, 25)),
            MaterialEntry("Lecture 10 - Augmented BSTs", "slides", "learning", date(2026, 11, 30)),
            MaterialEntry("RangeLab", "homework", "practice", date(2026, 11, 20), due=date(2026, 12, 4)),
            MaterialEntry("Lecture 11", "slides", processing=True),
        ],
        today=date(2026, 12, 1),
    )
    assert "TODAY: Tue Dec 1, 2026" in text
    assert "- Lecture 10 - Augmented BSTs (slides; added Mon Nov 30, 2026" in text
    assert "due Fri Dec 4, 2026" in text
    assert "still being processed" in text
    assert text.index("Lecture 10") < text.index("RangeLab") < text.index("Syllabus")  # newest first


def test_every_reply_gets_the_materials_list_without_solution_keys(client, sam, monkeypatch):
    seen = []
    ai = client.app.state.container.ai
    original = ai.generate_reply
    monkeypatch.setattr(ai, "generate_reply", lambda request: seen.append(request) or original(request))

    send(client, sam, PROBLEM_3, "What does the syllabus say about late work?")

    request = seen[-1]
    titles = [m.title for m in request.materials]
    assert titles and request.today is not None
    assert not any("Solutions" in t for t in titles)
    assert all(not t.lower().endswith(".pdf") for t in titles)


def test_gemini_prompt_lists_materials_and_today():
    from datetime import date

    from app.integrations.ai import MaterialEntry

    bodies = []

    def handler(request):
        bodies.append(json.loads(request.content))
        return httpx.Response(200, json=reply_body({"reply": "Lecture 10 covers it.", "sources": []}))

    request = request_for([], materials=[MaterialEntry("Lecture 10", "slides")], today=date(2026, 12, 1))
    fake_gemini(handler, chat_models=["m"]).generate_reply(request)
    prompt = bodies[0]["contents"][-1]["parts"][0]["text"]
    assert prompt.index("TODAY") < prompt.index("COURSE MATERIALS") < prompt.index("SOURCES")
    assert "- Lecture 10 (slides)" in prompt


def test_instructions_never_send_students_elsewhere():
    rules = build_instructions(request_for([]))
    assert "COURSE MATERIALS" in rules and "TODAY" in rules
    assert "Never say you can't see" in rules
    assert "never send the student to Canvas" in rules
    assert "suggest asking the teacher" not in rules


def test_badly_named_files_are_listed_with_what_they_contain():
    """'scan0042.pdf' says nothing; its first words and headings say it's lecture 10."""
    from datetime import UTC, datetime

    from app.domain import Course, Thread

    repo, ai = InMemoryRepository(), MockAIClient()
    repo.create_material(Material("m1", "c1", "scan0042.pdf", "slides", 10, "x", status="ready",
                                  uploaded_at=datetime(2026, 11, 30, 15, tzinfo=UTC)))
    pages = [
        (1, "scan0042, page 1 (Lecture 10: Augmented BSTs)", "15-210 Lecture 10 Augmented BSTs and range queries"),
        (2, "scan0042, page 2 (Reduced values)", "Each node stores the reduced value of its subtree"),
        (3, "scan0042, page 3", "A page with no heading of its own"),
        (4, "scan0042, page 4 (Reduced values)", "More on reduced values"),
    ]
    repo.add_chunks([
        Chunk(f"k{page}", "c1", "m1", f"{heading}. {text}", page=page, heading=heading, embedding=ai.embed([text])[0])
        for page, heading, text in pages
    ])
    repo.courses["c1"] = Course("c1", "15-210", "Data Structures", "A", "Fall 2026", "t1", "AAAAAA")
    seen = []
    original = ai.generate_reply
    ai.generate_reply = lambda request: seen.append(request) or original(request)

    chat = ChatService(repo, ai)
    chat.answer(Thread("t", "u", "c1", "chat", datetime.now(UTC)), repo.courses["c1"], "explain lecture 10", [])

    [entry] = seen[0].materials
    assert entry.title == "scan0042"
    assert entry.opening.startswith("15-210 Lecture 10 Augmented BSTs")
    assert entry.sections == ["Lecture 10: Augmented BSTs", "Reduced values"]


# ---- a summary of each file ----

def ingest_lecture(tmp_path, ai, material_id="m7", restricted=False) -> InMemoryRepository:
    repo, storage = InMemoryRepository(), LocalStorage(str(tmp_path), "b")
    storage.upload("courses/x/l7.pdf", LECTURE.read_bytes(), "application/pdf")
    repo.create_material(Material(material_id, C272, "scan0042.pdf", "slides", 1, "courses/x/l7.pdf",
                                  restricted=restricted))
    IngestionService(repo, ai, storage).process_material(material_id)
    return repo


def test_processed_files_get_a_summary(tmp_path):
    from datetime import date

    from app.domain import MaterialSummary

    class SummarizingAI(MockAIClient):
        seen = {}

        def summarize_material(self, title, kind, term, text):
            self.seen.update(title=title, kind=kind, term=term, text=text)
            return MaterialSummary("Slides on integration by parts.", ["LIATE"], "Lecture 7", date(2026, 9, 15))

    ai = SummarizingAI()
    repo = ingest_lecture(tmp_path, ai)
    material = repo.get_material("m7")
    assert material.status == "ready"
    assert (material.summary, material.topics, material.label) == ("Slides on integration by parts.", ["LIATE"],
                                                                   "Lecture 7")
    assert material.date_in_file == date(2026, 9, 15)
    assert ai.seen["title"] == "scan0042.pdf" and ai.seen["term"] == "Fall 2026"
    assert "LIATE" in ai.seen["text"]


def test_a_failed_summary_leaves_the_file_ready(tmp_path):
    class BrokenSummaryAI(MockAIClient):
        def summarize_material(self, title, kind, term, text):
            raise AIUnavailable("busy")

    material = ingest_lecture(tmp_path, BrokenSummaryAI()).get_material("m7")
    assert material.status == "ready" and material.error is None
    assert material.summary is None


def test_solution_keys_are_not_summarized(tmp_path):
    material = ingest_lecture(tmp_path, MockAIClient(), restricted=True).get_material("m7")
    assert material.status == "ready" and material.summary is None


def test_gemini_summary_reads_label_topics_and_date():
    bodies = []

    def handler(request):
        bodies.append(json.loads(request.content))
        return httpx.Response(200, json=reply_body({
            "label": "Lecture 10", "summary": "Slides on  augmented BSTs.",
            "topics": ["Reduced values", " ", "Range queries"], "date": "2026-11-04", "courseContent": True,
        }))

    from datetime import date

    summary = fake_gemini(handler, chat_models=["m"]).summarize_material("scan0042.pdf", "slides", "Fall 2026",
                                                                         "x" * 70_000)
    assert summary.summary == "Slides on augmented BSTs."
    assert summary.topics == ["Reduced values", "Range queries"]
    assert summary.label == "Lecture 10" and summary.date_in_file == date(2026, 11, 4)
    assert summary.course_content is True
    prompt = bodies[0]["contents"][0]["parts"][0]["text"]
    assert "COURSE TERM: Fall 2026" in prompt and "cut off" in prompt and len(prompt) < 61_000


def test_gemini_summary_without_a_date_or_label():
    def handler(request):
        return httpx.Response(200, json=reply_body({"label": "", "summary": "Notes.", "topics": [], "date": ""}))

    summary = fake_gemini(handler, chat_models=["m"]).summarize_material("notes.pdf", "notes", "", "text")
    assert summary.label is None and summary.date_in_file is None
    assert summary.course_content is None  # not judged, rather than guessed


def test_a_flyer_is_marked_as_not_course_content_whatever_its_kind(tmp_path):
    def handler(request):
        return httpx.Response(200, json=reply_body({
            "label": "Innovation Challenge", "summary": "A flyer.", "topics": ["Prizes"], "date": "",
            "courseContent": False,
        }))

    flyer = fake_gemini(handler, chat_models=["m"]).summarize_material("x.pdf", "slides", "", "text")

    class FlyerAI(MockAIClient):
        def summarize_material(self, *args):
            return flyer

    material = ingest_lecture(tmp_path, FlyerAI()).get_material("m7")  # uploaded as slides
    assert material.kind == "slides" and material.course_content is False


def test_materials_list_prefers_the_summary_and_the_date_in_the_file():
    from datetime import date

    from app.integrations.ai import MaterialEntry, format_materials

    text = format_materials(
        [
            MaterialEntry("scan0042", "slides", added=date(2026, 12, 1), label="Lecture 10", dated=date(2026, 11, 4),
                          summary="Slides on augmented BSTs.", topics=["Reduced values"], opening="ignored",
                          sections=["ignored"]),
            MaterialEntry("Lecture 11", "slides", added=date(2026, 11, 6), opening="Treaps", sections=["Priorities"]),
        ],
        today=date(2026, 12, 2),
    )
    assert '- scan0042 (slides; calls itself "Lecture 10"; dated Wed Nov 4, 2026; added Tue Dec 1, 2026' in text
    assert text.endswith("  about: Slides on augmented BSTs.")
    assert "Reduced values" not in text  # topics stay out: the list goes with every reply
    assert "ignored" not in text
    assert "  starts: Treaps\n  sections: Priorities" in text  # no summary yet: the outline instead
    assert text.index("Lecture 11") < text.index("scan0042")  # ordered by the date in the file


def test_materials_list_keeps_each_summary_to_one_short_line():
    from app.integrations.ai import LISTED_SUMMARY_CHARS, short_summary

    assert short_summary("Slides on BSTs. Then a long part on rotations.") == "Slides on BSTs."
    assert short_summary("Covers  e.g. treaps") == "Covers e.g. treaps"  # "e.g." isn't a sentence end
    long = short_summary("word " * 60)
    assert len(long) <= LISTED_SUMMARY_CHARS and long.endswith("word…")


def test_only_student_replies_use_the_chat_models():
    from app.integrations.ai import CheckRequest, TopicRequest

    models = []

    def handler(request):
        models.append(request.url.path.rsplit("/", 1)[-1].split(":")[0])
        payload = {"ok": True, "problem": "", "rewrite": "", "label": "", "summary": "S.", "topics": [], "date": "",
                   "overview": "O.", "misconceptions": [], "text": "Hi", "citations": []}
        return httpx.Response(200, json=reply_body(payload))

    client = fake_gemini(handler, chat_models=["hydrogen"], quick_models=["lite"])
    client.check_reply(CheckRequest(question="", reply="Try u = x².", help_level="practice", private_texts=[]))
    client.summarize_material("notes.pdf", "notes", "", "text")
    client.generate_title("How do I pick u?")
    client.summarize_topic(TopicRequest("PS 4", []))
    assert models == ["lite"] * 4
    client.generate_reply(request_for([]))
    assert models[-1] == "hydrogen"
    assert fake_gemini(handler, chat_models=["hydrogen"]).quick_models == ["hydrogen"]  # none given: the chat list


def test_backfill_summarizes_only_what_is_missing():
    from scripts.summarize_materials import summarize_missing

    repo, ai = InMemoryRepository(), MockAIClient()
    for mid, kwargs in {"new": {}, "done": {"summary": "Already summarized."}, "key": {"restricted": True},
                        "busy": {"status": "processing"},
                        "judged": {"summary": "A flyer.", "course_content": False}}.items():
        repo.create_material(Material(mid, C272, f"{mid}.pdf", "notes", 1, "x", status=kwargs.pop("status", "ready"),
                                      **kwargs))
        repo.add_chunks([Chunk(f"c-{mid}", C272, mid, f"{mid}, page 1 (Intro). Some text", page=1,
                               heading=f"{mid}, page 1 (Intro)")])

    files = [repo.get_material(m) for m in ("new", "done", "key", "busy", "judged")]
    assert summarize_missing(repo, ai, files) == (2, 0)
    assert repo.get_material("new").summary == "Some text"
    assert repo.get_material("new").topics == ["Intro"]
    done = repo.get_material("done")  # judged now, but a summary it had (maybe a teacher's) stays
    assert (done.summary, done.topics, done.course_content) == ("Already summarized.", [], True)
    assert repo.get_material("judged").course_content is False
    assert repo.get_material("key").summary is None and repo.get_material("busy").summary is None


def test_source_chips_use_the_files_own_name(client, sam, prof_h):
    lecture = "d0000000-0006-4000-8000-000000000001"
    client.patch(f"/teacher/materials/{lecture}", headers=prof_h, json={"label": "Lecture 6: u-substitution"})
    chat = ChatService(client.app.state.container.repo, client.app.state.container.ai)
    chunks = chat.retrieve(C272, "substitution du limits", False)
    titles = {s.title for s in chat._sources(chunks) if s.title.startswith("Lecture 6")}
    assert titles == {"Lecture 6: u-substitution"}


def test_backfill_command(monkeypatch, capsys):
    """`python -m scripts.summarize_materials`: lists with --dry-run, otherwise summarizes."""
    import sys

    import scripts.summarize_materials as script
    from app.config import Settings

    repo = InMemoryRepository()
    repo.create_material(Material("m1", C272, "notes.pdf", "notes", 1, "x", status="ready"))
    heading = "notes, page 1 (Intro)"
    repo.add_chunks([Chunk("k1", C272, "m1", f"{heading}. Some text", page=1, heading=heading)])

    class FakePostgres:
        def __init__(self, url, max_size):
            self.closed = False

        def _all(self, sql):
            return [{"id": m.id} for m in repo.materials.values() if script.needs_summary(m)]

        def __getattr__(self, name):
            return getattr(repo, name)

        def close(self):
            self.closed = True

    monkeypatch.setattr(script, "PostgresRepository", FakePostgres)
    monkeypatch.setattr(script, "build_ai", lambda settings: MockAIClient())
    monkeypatch.setattr(script, "get_settings", lambda: Settings(_env_file=None, database_url="postgresql:///x"))

    monkeypatch.setattr(sys, "argv", ["summarize_materials", "--dry-run"])
    script.main()
    listed = capsys.readouterr().out
    assert "files without a summary" in listed and "  notes.pdf" in listed
    assert repo.get_material("m1").summary is None  # a dry run changes nothing

    monkeypatch.setattr(sys, "argv", ["summarize_materials"])
    script.main()
    assert "failed 0" in capsys.readouterr().out
    assert repo.get_material("m1").summary == "Some text"


def test_backfill_needs_a_database(monkeypatch):
    import scripts.summarize_materials as script
    from app.config import Settings

    monkeypatch.setattr(script, "get_settings", lambda: Settings(_env_file=None, database_url=None))
    with pytest.raises(SystemExit):
        script.main()


def test_backfill_reports_failures():
    from app.domain import MaterialSummary
    from scripts.summarize_materials import summarize_missing

    class BrokenAI(MockAIClient):
        def summarize_material(self, *args):
            raise AIUnavailable("busy")

    repo = InMemoryRepository()
    repo.create_material(Material("m1", C272, "notes.pdf", "notes", 1, "x", status="ready"))
    repo.create_material(Material("m2", C272, "empty.pdf", "notes", 1, "x", status="ready"))
    repo.add_chunks([Chunk("k1", C272, "m1", "text", page=1)])
    assert summarize_missing(repo, BrokenAI(), [repo.get_material("m1"), repo.get_material("m2")]) == (0, 1)

    class UnsureAI(MockAIClient):
        def summarize_material(self, *args):
            return MaterialSummary("New summary.")

    repo.get_material("m1").summary = "Old summary."
    for ai in (BrokenAI(), UnsureAI()):
        assert summarize_missing(repo, ai, [repo.get_material("m1")]) == (0, 1)
    assert repo.get_material("m1").summary == "Old summary."
