"""The Gemini client's less common paths: errors, retries, the reply check, topic
summaries and chat titles. A fake transport stands in for Google's API."""

import json

import httpx
import pytest

from app.integrations.ai import AIUnavailable, CheckRequest, TopicQuestion, TopicRequest
from app.integrations.gemini import GeminiClient, GeminiError, _parse_date, _retry_delay, _text_of


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    monkeypatch.setattr("app.integrations.gemini.time.sleep", lambda _: None)


def answer(payload) -> httpx.Response:
    text = payload if isinstance(payload, str) else json.dumps(payload)
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})


def client(*responses, models=("m",), passes=2, seen=None) -> GeminiClient:
    """Answers each request with the next response (an httpx.Response or an exception)."""
    queue = list(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(json.loads(request.content) if request.content else {})
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    return GeminiClient("key", chat_models=list(models), passes=passes, transport=httpx.MockTransport(handler))


# ---- small helpers ----

def test_needs_a_chat_model():
    with pytest.raises(ValueError):
        GeminiClient("key", chat_models=[])


def test_reads_retry_delays_and_ignores_bad_ones():
    assert _retry_delay({"details": [{"retryDelay": "12s"}]}) == 12.0
    assert _retry_delay({"details": [{"retryDelay": "soon s"}]}) is None
    assert _retry_delay({"details": None}) is None


def test_text_skips_thoughts_and_complains_when_empty():
    response = {"candidates": [{"content": {"parts": [{"text": "hmm", "thought": True}, {"text": " Hi "}]}}]}
    assert _text_of(response) == "Hi"
    with pytest.raises(GeminiError, match="SAFETY"):
        _text_of({"candidates": [{"content": {"parts": []}, "finishReason": "SAFETY"}]})


def test_parses_dates_loosely():
    assert str(_parse_date("2026-11-04T00:00")) == "2026-11-04"
    assert _parse_date(None) is None


# ---- errors and retries ----

def test_timeouts_and_network_errors_are_retried_then_reported():
    gemini = client(httpx.ReadTimeout("slow"), httpx.ConnectError("down"), passes=2)
    with pytest.raises(GeminiError, match="unavailable") as error:
        gemini._call(["m"], "generateContent", {}, 1.0)
    assert error.value.retryable


def test_an_error_page_that_isnt_json_is_still_reported():
    gemini = client(httpx.Response(400, text="<html>bad request</html>"))
    with pytest.raises(GeminiError, match="400") as error:
        gemini._call(["m"], "generateContent", {}, 1.0)
    assert not error.value.retryable  # a bad request won't work on another try


def test_rate_limits_carry_the_suggested_wait():
    body = {"error": {"message": "quota", "details": [{"retryDelay": "30s"}]}}
    gemini = client(httpx.Response(429, json=body), passes=1)
    with pytest.raises(GeminiError) as error:
        gemini._call(["m"], "generateContent", {}, 1.0)
    assert "quota" in str(error.value)


def test_embedding_an_upload_waits_out_rate_limits():
    limited = httpx.Response(429, json={"error": {"message": "quota", "details": [{"retryDelay": "1s"}]}})
    busy = httpx.Response(503, json={"error": {"message": "busy"}})
    ok = httpx.Response(200, json={"embeddings": [{"values": [3.0, 4.0]}]})
    vectors = client(limited, busy, ok).embed(["text"], task="document")
    assert vectors == [[0.6, 0.8]]


def test_embedding_gives_up_on_a_bad_request():
    with pytest.raises(GeminiError):
        client(httpx.Response(400, json={"error": {"message": "bad"}})).embed(["text"], task="document")


# ---- the second check for strict replies ----

def check(reply="Try u = x².", private=None):
    return CheckRequest(question="", reply=reply, help_level="practice", private_texts=private or [])


def test_the_check_passes_a_good_reply():
    result = client(answer({"ok": True, "problem": "", "rewrite": ""})).check_reply(check())
    assert result.ok and result.rewrite is None


def test_the_check_rewrites_a_reply_that_gives_too_much_away():
    seen = []
    gemini = client(answer({"ok": False, "problem": "gives the answer", "rewrite": "What is du?"}), seen=seen)
    result = gemini.check_reply(check(reply="The answer key says ½ sin(x²).", private=["½ sin(x²) + C"]))
    assert not result.ok and result.rewrite == "What is du?"
    prompt = seen[0]["contents"][0]["parts"][0]["text"]
    assert "A check already found a problem" in prompt and "(sent their work)" in prompt


def test_the_check_sees_the_real_exam_so_practice_questions_dont_copy_it():
    seen = []
    gemini = client(answer({"ok": True, "problem": "", "rewrite": ""}), seen=seen)
    request = CheckRequest(question="practice mcqs for the final", reply="1. Who rules first in the Theogony?",
                           help_level="assessment", exam_texts=["Final question 1: who performed twelve labors?"])
    assert gemini.check_reply(request).ok
    prompt = seen[0]["contents"][0]["parts"][0]["text"]
    assert "THE REAL QUIZ/EXAM" in prompt and "twelve labors" in prompt
    assert "LEVEL: ASSESSMENT" in prompt


def test_the_code_checks_decide_when_the_model_cant_review():
    result = client(answer("not json")).check_reply(check())
    assert result.ok


# ---- trending topic summaries ----

def topic():
    return TopicRequest(
        title="PS 4",
        questions=[TopicQuestion("How do I start problem 3?", "Try a substitution."), TopicQuestion("What's u?")],
        materials=["Problem Set 4"],
    )


def test_topic_summary_for_teachers():
    seen = []
    gemini = client(answer({"overview": " Students start u-sub. ", "misconceptions": ["a", " ", "b", "c", "d"]}),
                    seen=seen)
    summary = gemini.summarize_topic(topic())
    assert summary.overview == "Students start u-sub."
    assert summary.misconceptions == ["a", "b", "c"]
    prompt = seen[0]["contents"][0]["parts"][0]["text"]
    assert "Nudge: Try a substitution." in prompt and "FILES NUDGE CITED: Problem Set 4" in prompt


def test_topic_summary_reports_when_gemini_cant():
    with pytest.raises(AIUnavailable):
        client(answer("not json")).summarize_topic(TopicRequest("PS 4", []))


# ---- file summaries ----

def test_a_file_summary_that_isnt_json_or_is_empty_is_unavailable():
    with pytest.raises(AIUnavailable):
        client(answer("not json")).summarize_material("a.pdf", "notes", "", "text")
    with pytest.raises(AIUnavailable, match="empty"):
        client(answer({"label": "", "summary": " ", "topics": [], "date": ""})).summarize_material(
            "a.pdf", "notes", "", "text")


# ---- chat titles ----

def test_title_from_a_photo_alone():
    seen = []
    title = client(answer("Integration by parts"), seen=seen).generate_title("", b"img", "image/png")
    assert title == "Integration by parts"
    parts = seen[0]["contents"][0]["parts"]
    assert parts[0]["text"].startswith("(No text") and parts[1]["inline_data"]["mime_type"] == "image/png"


def test_title_tries_the_next_model_then_gives_up():
    busy = httpx.Response(503, json={"error": {"message": "busy"}})
    assert client(busy, answer("Limits"), models=("a", "b")).generate_title("limits?") == "Limits"
    with pytest.raises(GeminiError):
        client(busy, busy, models=("a", "b")).generate_title("limits?")


def test_title_stops_at_a_bad_request():
    bad = httpx.Response(400, json={"error": {"message": "bad"}})
    with pytest.raises(GeminiError):
        client(bad, models=("a", "b")).generate_title("limits?")


def test_tests_cannot_reach_the_real_gemini():
    """The safety net in conftest.py: a client without a fake transport can't get out."""
    with pytest.raises(RuntimeError, match="must not make real network calls"):
        GeminiClient("key", chat_models=["m"], passes=1)._call(["m"], "generateContent", {}, 1.0)
