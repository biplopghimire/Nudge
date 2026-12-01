"""A closer look at one trending topic: GET /teacher/courses/{courseId}/trending/{topicId}."""

from app.integrations.ai import AIUnavailable
from app.services import trending

C272 = "c0000000-0272-4000-8000-000000000001"
PS4 = "b0000000-0004-4000-8000-000000000001"
PS4_FILE = "d0000000-0004-4000-8000-000000000002"
LECTURE_6 = "d0000000-0006-4000-8000-000000000001"


def topic_url(topic_id: str, course_id: str = C272) -> str:
    return f"/teacher/courses/{course_id}/trending/{topic_id}"


def ask(client, headers, title: str, question: str) -> None:
    thread = client.post("/threads", headers=headers, json={"courseId": C272, "title": title}).json()["thread"]
    response = client.post(f"/threads/{thread['id']}/messages", headers=headers, data={"content": question})
    assert response.status_code == 201, response.text


def test_topic_detail(client, prof_h):
    body = client.get(topic_url(PS4), headers=prof_h).json()
    assert body["topic"] == {
        "id": PS4,
        "courseId": C272,
        "courseCode": "67-272",
        "section": "Sec 1",
        "title": "PS 4",
        "studentCount": 2,
    }
    assert body["questionCount"] == 3  # Sam's two (one only a photo) and Alex's one; Prof H's rubric chat isn't counted
    assert body["questions"] == ["I'm stuck on the integral in #3", "Is the answer to Q2 sin(x^2)?"]  # newest first
    assert body["overview"]
    assert "suggestedActions" not in body

    materials = body["materials"]
    assert materials[0]["id"] == PS4_FILE  # the assignment's own file comes first
    lecture = next(m for m in materials if m["id"] == LECTURE_6)
    assert lecture["pages"] == [4]
    assert lecture["citationCount"] == 3


def test_questions_are_anonymous(client, prof_h, sam, alex):
    ask(client, sam, "Range lab Q3.1", "Hi it's Sam Lee (samlee@andrew.cmu.edu), how do I start range lab 3.1?")
    ask(client, alex, "Range lab question 3.1", "What does range lab 3.1 want?")
    topic = next(
        t for t in client.get("/teacher/trending", headers=prof_h).json()["topics"] if "Range lab" in t["title"]
    )

    body = client.get(topic_url(topic["id"]), headers=prof_h).json()
    assert body["topic"]["studentCount"] == 2
    assert body["questionCount"] == 2
    joined = " ".join(body["questions"])
    assert "Sam" not in joined and "Lee" not in joined and "samlee@" not in joined
    assert "[student]" in joined and "[email]" in joined


def test_topic_detail_without_the_ai(client, prof_h, monkeypatch):
    trending._summaries.clear()

    def unavailable(request):
        raise AIUnavailable("overloaded")

    monkeypatch.setattr(client.app.state.container.ai, "summarize_topic", unavailable)
    body = client.get(topic_url(PS4), headers=prof_h).json()
    assert body["overview"] is None
    assert body["misconceptions"] == []
    assert body["questionCount"] == 3 and body["materials"]  # everything else still loads


def test_summary_is_written_once_until_someone_asks_again(client, prof_h, sam, monkeypatch):
    trending._summaries.clear()
    ai = client.app.state.container.ai
    calls = []
    original = ai.summarize_topic

    def counting(request):
        calls.append(len(request.questions))
        return original(request)

    monkeypatch.setattr(ai, "summarize_topic", counting)
    client.get(topic_url(PS4), headers=prof_h)
    client.get(topic_url(PS4), headers=prof_h)
    assert len(calls) == 1

    thread = client.post("/threads", headers=sam, json={"courseId": C272, "assignmentId": PS4, "title": "PS 4"})
    client.post(f"/threads/{thread.json()['thread']['id']}/messages", headers=sam, data={"content": "Problem 5?"})
    client.get(topic_url(PS4), headers=prof_h)
    assert len(calls) == 2


def test_topic_detail_is_only_for_the_courses_teacher(client, prof_k):
    assert client.get(topic_url(PS4), headers=prof_k).status_code == 404


def test_unknown_topic(client, prof_h):
    assert client.get(topic_url("00000000-0000-4000-8000-000000000000"), headers=prof_h).status_code == 404


def test_topic_detail_requires_teacher(client, sam):
    assert client.get(topic_url(PS4), headers=sam).status_code == 403
