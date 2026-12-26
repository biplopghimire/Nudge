import pytest

from app.services.common import normalize_course_code
from tests.conftest import ALEX, login

C272 = "c0000000-0272-4000-8000-000000000001"
C213 = "c0000000-0213-4000-8000-00000000000a"  # Prof. K's
C272_S26 = "c0000000-0272-4000-8000-000000000a26"
PS4 = "b0000000-0004-4000-8000-000000000001"


def test_courses_grouped_newest_semester_first(client, prof_h):
    semesters = client.get("/teacher/courses", headers=prof_h).json()["semesters"]
    assert [s["name"] for s in semesters] == ["Fall 2026", "Spring 2026", "Fall 2025", "Spring 2025"]
    assert semesters[0]["isCurrent"] is True


def test_teacher_cannot_see_other_teachers_course(client, prof_h):
    assert client.get(f"/teacher/courses/{C213}", headers=prof_h).status_code == 404


def test_create_course_and_student_joins(client, prof_h, alex):
    course = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": "Mobile", "code": "67-443", "section": "A", "semester": "Fall 2026"},
    ).json()["course"]
    assert len(course["joinCode"]) == 6
    assert course["name"] == "Mobile"
    assert course["studentCount"] == 0

    client.post("/student/courses/join", headers=alex, json={"joinCode": course["joinCode"]})
    detail = client.get(f"/teacher/courses/{course['id']}", headers=prof_h).json()
    assert detail["course"]["studentCount"] == 1


@pytest.mark.parametrize("raw", ["67-272", "67272", "67 - 272", " 67 272 ", "67.272", "67_272"])
def test_normalize_course_code_accepts_cmu_codes(raw):
    assert normalize_course_code(raw) == "67-272"


@pytest.mark.parametrize("raw", ["", "67", "6727", "672722", "CS 101", "67-27a", "672-72"])
def test_normalize_course_code_rejects_other_formats(raw):
    with pytest.raises(ValueError):
        normalize_course_code(raw)


def test_create_course_normalizes_code(client, prof_h):
    response = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": "Mobile", "code": "67 443", "section": "A", "semester": "Fall 2026"},
    )
    assert response.status_code == 201
    assert response.json()["course"]["code"] == "67-443"


@pytest.mark.parametrize("name", ["", "   "])
def test_create_course_needs_a_name(client, prof_h, name):
    response = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": name, "code": "67-443", "section": "A", "semester": "Fall 2026"},
    )
    assert response.status_code == 400
    assert response.json()["error"] == "missing_fields"


def test_create_course_without_name_field_is_rejected(client, prof_h):
    response = client.post(
        "/teacher/courses", headers=prof_h, json={"code": "67-443", "section": "A", "semester": "Fall 2026"}
    )
    assert response.status_code in (400, 422)


def test_create_course_tidies_name(client, prof_h):
    response = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": "  Mobile   App  Design ", "code": "67-443", "section": "A", "semester": "Fall 2026"},
    )
    assert response.json()["course"]["name"] == "Mobile App Design"


def test_create_course_name_too_long(client, prof_h):
    response = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": "x" * 121, "code": "67-443", "section": "A", "semester": "Fall 2026"},
    )
    assert response.status_code == 400
    assert response.json()["error"] == "name_too_long"


def test_courses_list_includes_names(client, prof_h, sam):
    semesters = client.get("/teacher/courses", headers=prof_h).json()["semesters"]
    assert semesters[0]["courses"][0]["name"] == "Application Design and Development"
    courses = client.get("/student/courses", headers=sam).json()["courses"]
    assert {c["name"] for c in courses} == {"Application Design and Development", "Introduction to Computer Systems"}


def test_rename_course(client, prof_h):
    response = client.patch(f"/teacher/courses/{C272}", headers=prof_h, json={"name": "  App   Design "})
    assert response.status_code == 200
    assert response.json()["course"]["name"] == "App Design"
    assert client.get(f"/teacher/courses/{C272}", headers=prof_h).json()["course"]["name"] == "App Design"


@pytest.mark.parametrize("name, error", [("   ", "missing_fields"), ("x" * 121, "name_too_long")])
def test_rename_course_rejects_bad_names(client, prof_h, name, error):
    response = client.patch(f"/teacher/courses/{C272}", headers=prof_h, json={"name": name})
    assert response.status_code == 400
    assert response.json()["error"] == error


def test_cannot_rename_other_teachers_course(client, prof_h):
    response = client.patch(f"/teacher/courses/{C213}", headers=prof_h, json={"name": "Mine now"})
    assert response.status_code == 404


def test_create_course_bad_code(client, prof_h):
    response = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": "Mobile", "code": "CS 101", "section": "A", "semester": "Fall 2026"},
    )
    assert response.status_code == 400
    assert response.json()["error"] == "invalid_course_code"


def test_create_course_bad_semester(client, prof_h):
    response = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": "Mobile", "code": "67-443", "section": "A", "semester": "Autumn"},
    )
    assert response.status_code == 400


def test_reuse_past_course(client, prof_h):
    course = client.post(
        "/teacher/courses",
        headers=prof_h,
        json={
            "code": "67-272",
            "name": "Application Design and Development",
            "section": "Sec 3",
            "semester": "Spring 2027",
            "copyFrom": {"courseId": C272_S26, "materials": True, "settings": True, "shiftDeadlines": True},
        },
    ).json()["course"]
    assert course["materialCount"] == 2


def test_deadline_reminders_setting(client, prof_h):
    response = client.patch(
        f"/teacher/courses/{C272}/settings", headers=prof_h, json={"deadlineReminders": True}
    )
    assert response.json()["settings"]["deadlineReminders"] is True


def test_teacher_notifications_have_no_deadline_reminders(client, prof_h):
    assert set(client.get("/teacher/me", headers=prof_h).json()["notifications"]) == {"flaggedAnswers", "weeklyDigest"}


def test_update_settings(client, prof_h):
    response = client.patch(f"/teacher/courses/{C272}/settings", headers=prof_h, json={"hintsOnly": False})
    assert response.json()["settings"]["hintsOnly"] is False
    assert response.json()["settings"]["useSolutionKeys"] is True
    detail = client.get(f"/teacher/courses/{C272}", headers=prof_h).json()
    assert detail["settings"]["hintsOnly"] is False


def test_upload_is_processing_then_ready(client, prof_h):
    response = client.post(
        f"/teacher/courses/{C272}/materials",
        headers=prof_h,
        files={"file": ("Lecture 7.pdf", b"%PDF-1.4 mock", "application/pdf")},
        data={"kind": "slides"},
    )
    assert response.status_code == 201
    material = response.json()["material"]
    assert material["status"] == "processing"

    materials = client.get(f"/teacher/courses/{C272}", headers=prof_h).json()["materials"]
    assert next(m for m in materials if m["id"] == material["id"])["status"] == "ready"


def test_solution_key_upload_is_restricted(client, prof_h):
    material = client.post(
        f"/teacher/courses/{C272}/materials",
        headers=prof_h,
        files={"file": ("PS 5 Solutions.pdf", b"%PDF", "application/pdf")},
        data={"kind": "other", "restricted": "true"},
    ).json()["material"]
    assert material["restricted"] is True
    assert material["kind"] == "other"


def test_upload_rejects_unknown_kind(client, prof_h):
    response = client.post(
        f"/teacher/courses/{C272}/materials",
        headers=prof_h,
        files={"file": ("PS 5 Solutions.pdf", b"%PDF", "application/pdf")},
        data={"kind": "solution_key"},
    )
    assert response.status_code == 400
    assert response.json()["error"] == "invalid_kind"


def test_upload_rejects_other_file_types(client, prof_h):
    response = client.post(
        f"/teacher/courses/{C272}/materials",
        headers=prof_h,
        files={"file": ("notes.docx", b"doc", "application/msword")},
    )
    assert response.status_code == 400


def test_dashboard(client, prof_h):
    body = client.get(f"/teacher/courses/{C272}/dashboard", headers=prof_h).json()
    assert body["stats"]["activeStudents"] >= 1
    assert body["trending"][0] == {
        "id": PS4,
        "courseId": C272,
        "courseCode": "67-272",
        "section": "Sec 1",
        "title": "PS 4",
        "studentCount": 2,  # Sam and Alex; Prof H's own PS 4 chat doesn't count
    }
    assert body["needsReview"][0]["flagCount"] == 2


def test_trending_this_week(client, prof_h):
    topics = client.get("/teacher/trending", headers=prof_h).json()["topics"]
    # Only PS 4 has two students (Sam and Alex). Priya's chain rule chat and Sam's lecture review
    # have one each, Prof H's own PS 4 rubric chat doesn't count, and Lab 3 is Prof K's course.
    assert [(t["title"], t["studentCount"]) for t in topics] == [("PS 4", 2)]


def trending_titles(client, prof_h):
    return [t["title"] for t in client.get("/teacher/trending", headers=prof_h).json()["topics"]]


def test_a_second_student_makes_a_topic_trend(client, prof_h, sam):
    assert "Chain rule vs. u-sub" not in trending_titles(client, prof_h)  # Priya alone
    client.post("/threads", headers=sam, json={"courseId": C272, "title": "chain rule  vs. U-sub"})
    # Same title ignoring case and spaces; the topic shows the newest chat's spelling.
    assert [t.lower() for t in trending_titles(client, prof_h)] == ["chain rule vs. u-sub", "ps 4"]


def test_similar_titles_trend_as_one_topic(client, prof_h, sam):
    alex = login(client, ALEX)
    client.post("/threads", headers=sam, json={"courseId": C272, "title": "Understanding breadth first search"})
    client.post("/threads", headers=alex, json={"courseId": C272, "title": "Breadth first search"})
    topics = client.get("/teacher/trending", headers=prof_h).json()["topics"]
    assert {"title": "Breadth first search", "studentCount": 2}.items() <= topics[0].items()


def test_one_student_with_many_chats_is_not_a_trend(client, prof_h, sam):
    for _ in range(5):
        client.post("/threads", headers=sam, json={"courseId": C272, "title": "u-sub help"})
    assert "u-sub help" not in trending_titles(client, prof_h)


def test_trending_skips_unnamed_chats(client, prof_h, sam):
    alex = login(client, ALEX)
    for headers in (sam, alex):
        client.post("/threads", headers=headers, json={"courseId": C272, "title": "New chat"})
    assert "New chat" not in trending_titles(client, prof_h)


def test_trending_requires_teacher(client, sam):
    assert client.get("/teacher/trending", headers=sam).status_code == 403


def test_teacher_profile_counts(client, prof_h):
    stats = client.get("/teacher/me", headers=prof_h).json()["stats"]
    assert stats == {"sectionsNow": 2, "students": 4, "semesters": 4}


def test_percent_encoded_file_names_are_decoded(client, prof_h):
    material = client.post(
        f"/teacher/courses/{C272}/materials",
        headers=prof_h,
        files={"file": ("Lecture%208%20(final).pdf", b"%PDF-1.4 mock", "application/pdf")},
        data={"kind": "slides"},
    ).json()["material"]
    assert material["title"] == "Lecture 8 (final).pdf"


def test_teacher_opens_own_files_including_hidden(client, prof_h):
    lecture = client.get("/teacher/materials/d0000000-0006-4000-8000-000000000001/link?page=4", headers=prof_h).json()
    assert lecture["page"] == 4
    assert "X-Goog-Expires=900" in lecture["url"]
    hidden = client.get("/teacher/materials/d0000000-0004-4000-8000-000000000004/link", headers=prof_h)
    assert hidden.status_code == 200


def test_teacher_cannot_open_other_teachers_files(client, prof_k):
    response = client.get("/teacher/materials/d0000000-0006-4000-8000-000000000001/link", headers=prof_k)
    assert response.status_code == 404


def test_teachers_set_how_nudge_helps_with_a_file(client, prof_h):
    material_id = "d0000000-0006-4000-8000-000000000001"
    before = client.get(f"/teacher/courses/{C272}", headers=prof_h).json()["materials"]
    assert next(m for m in before if m["id"] == material_id)["helpLevel"] == "learning"  # slides

    quiz = client.patch(f"/teacher/materials/{material_id}", headers=prof_h, json={"helpLevel": "assessment"})
    assert quiz.json()["material"]["helpLevel"] == "assessment"

    key = client.patch(f"/teacher/materials/{material_id}", headers=prof_h, json={"helpLevel": "solution"}).json()
    assert key["material"]["restricted"] is True and key["material"]["helpLevel"] == "solution"


def test_only_the_teacher_can_set_how_nudge_helps(client, prof_k):
    response = client.patch(
        "/teacher/materials/d0000000-0006-4000-8000-000000000001", headers=prof_k, json={"helpLevel": "info"}
    )
    assert response.status_code == 404


# ---- uploads are labeled like Canvas imports ----


def _upload(client, headers, name: str, kind: str = "notes", restricted: bool = False) -> dict:
    content_type = "image/jpeg" if name.endswith(".jpg") else "application/pdf"
    response = client.post(
        f"/teacher/courses/{C272}/materials",
        headers=headers,
        files={"file": (name, b"%PDF-1.4 mock", content_type)},
        data={"kind": kind, "restricted": str(restricted).lower()},
    )
    assert response.status_code == 201, response.text
    return response.json()["material"]


@pytest.mark.parametrize("name, kind, level, restricted", [
    ("Midterm Exam 2.pdf", "notes", "assessment", False),
    ("Quiz 3.pdf", "notes", "assessment", False),
    ("Final.pdf", "other", "assessment", False),
    ("PS4 Solutions.pdf", "notes", "solution", True),  # the phone missed it; the server didn't
    ("In-class activity 5.pdf", "notes", "practice", False),
    ("Lecture 9 - Routing.pdf", "notes", "learning", False),
    ("Final Project Spec.pdf", "notes", "practice", False),  # a project, not an exam
    ("Midterm report guidelines.pdf", "notes", "learning", False),
    ("Whiteboard.jpg", "photo", "learning", False),
])
def test_uploads_are_labeled_like_canvas_imports(client, prof_h, name, kind, level, restricted):
    material = _upload(client, prof_h, name, kind)
    assert material["helpLevel"] == level
    assert material["restricted"] is restricted


def test_upload_labels_only_get_stricter(client, prof_h):
    # a key the teacher marked stays hidden whatever its name
    assert _upload(client, prof_h, "Lecture 3.pdf", "slides", restricted=True)["helpLevel"] == "solution"
    # the teacher's own label wins when the name says nothing more specific
    assert _upload(client, prof_h, "Week 3.pdf", "homework")["helpLevel"] == "practice"


FLAGGED_REPLY = "f0000000-0000-4000-8000-000000000099"


def test_reports_inbox_groups_reports_on_a_reply(client, prof_h):
    body = client.get("/teacher/reports", headers=prof_h).json()
    assert body["unreadCount"] == 1
    report = body["reports"][0]
    assert report["id"] == FLAGGED_REPLY
    assert report["courseCode"] == "67-272"
    assert report["question"] == "Is the answer to Q2 sin(x^2)?"
    assert [r["reason"] for r in report["reasons"]] == ["gave away answer", "wrong answer"]
    assert report["flagCount"] == 2
    assert report["unread"] is True


def test_opening_a_report_marks_it_read(client, prof_h):
    read = client.post(f"/teacher/reports/{FLAGGED_REPLY}/read", headers=prof_h).json()
    assert read["report"]["unread"] is False
    body = client.get("/teacher/reports", headers=prof_h).json()
    assert body["unreadCount"] == 0
    assert body["reports"][0]["unread"] is False


def test_a_new_report_makes_it_unread_again(client, prof_h, alex):
    client.post(f"/teacher/reports/{FLAGGED_REPLY}/read", headers=prof_h)
    report = {"reason": "other", "note": "Still wrong"}
    client.post(f"/student/messages/{FLAGGED_REPLY}/flag", headers=alex, json=report)
    report = client.get("/teacher/reports", headers=prof_h).json()["reports"][0]
    assert report["unread"] is True
    assert report["flagCount"] == 3
    assert report["reasons"][-1]["note"] == "Still wrong"


def test_other_teachers_cannot_see_or_read_the_report(client, prof_k):
    assert client.get("/teacher/reports", headers=prof_k).json() == {"reports": [], "unreadCount": 0}
    assert client.post(f"/teacher/reports/{FLAGGED_REPLY}/read", headers=prof_k).status_code == 404


def test_a_reply_with_no_reports_is_not_found(client, prof_h):
    assert client.post("/teacher/reports/f0000000-0000-4000-8000-000000000011/read", headers=prof_h).status_code == 404


# ---- what Nudge knows about a file ----

LECTURE_6 = "d0000000-0006-4000-8000-000000000001"
PS4_SOLUTIONS = "d0000000-0004-4000-8000-000000000004"


def test_teacher_sees_what_nudge_knows_about_a_file(client, prof_h):
    materials = client.get(f"/teacher/courses/{C272}", headers=prof_h).json()["materials"]
    lecture = next(m for m in materials if m["id"] == LECTURE_6)
    assert lecture["label"] == "Lecture 6"
    assert lecture["summary"].startswith("Slides on integration by substitution")
    assert lecture["topics"] == ["Choosing u", "Rewriting du", "Changing the limits"]
    assert lecture["dateInFile"] == "2026-09-22"


def test_teacher_edits_only_what_they_send(client, prof_h):
    url = f"/teacher/materials/{LECTURE_6}"
    edited = client.patch(url, headers=prof_h, json={"label": "  Lecture   6b ", "topics": ["u-sub", " ", "u-sub"]})
    material = edited.json()["material"]
    assert material["label"] == "Lecture 6b"
    assert material["topics"] == ["u-sub"]
    assert material["summary"].startswith("Slides on integration")  # not sent, so unchanged
    assert material["helpLevel"] == "learning" and material["dateInFile"] == "2026-09-22"

    cleared = client.patch(url, headers=prof_h, json={"summary": "", "dateInFile": None}).json()["material"]
    assert cleared["summary"] is None and cleared["dateInFile"] is None
    assert cleared["courseContent"] is True  # editing the description doesn't change what the file is
    assert cleared["label"] == "Lecture 6b"


def test_edited_description_reaches_nudge(client, prof_h, sam, monkeypatch):
    client.patch(f"/teacher/materials/{LECTURE_6}", headers=prof_h,
                 json={"label": "Lecture 6", "summary": "Taught on the Tuesday before fall break."})
    seen = []
    ai = client.app.state.container.ai
    original = ai.generate_reply
    monkeypatch.setattr(ai, "generate_reply", lambda request: seen.append(request) or original(request))
    from tests.test_threads import PROBLEM_3, send

    send(client, sam, PROBLEM_3, "What was the lecture before fall break about?")
    entry = next(m for m in seen[-1].materials if m.title == "Lecture 6 - Substitution")
    assert entry.summary == "Taught on the Tuesday before fall break."


def test_description_edits_are_checked(client, prof_h, prof_k):
    url = f"/teacher/materials/{LECTURE_6}"
    assert client.patch(url, headers=prof_h, json={"label": "x" * 61}).status_code == 422
    assert client.patch(url, headers=prof_h, json={"summary": "x" * 601}).status_code == 422
    assert client.patch(url, headers=prof_h, json={"topics": ["t"] * 9}).status_code == 422
    assert client.patch(url, headers=prof_h, json={"dateInFile": "next tuesday"}).status_code == 422
    assert client.patch(url, headers=prof_k, json={"label": "Mine now"}).status_code == 404  # not their course


def test_teacher_can_have_nudge_rewrite_a_summary(client, prof_h, prof_k):
    url = f"/teacher/materials/{LECTURE_6}/summarize"
    material = client.post(url, headers=prof_h).json()["material"]
    assert material["summary"] and material["summary"] != "Slides on integration by substitution"
    assert client.post(url, headers=prof_k).status_code == 404
    key = client.post(f"/teacher/materials/{PS4_SOLUTIONS}/summarize", headers=prof_h)
    assert key.status_code == 400 and key.json()["error"] == "solution_key"


def test_rewrite_says_when_nudge_is_busy(client, prof_h, monkeypatch):
    from app.integrations.ai import AIUnavailable

    def busy(*args):
        raise AIUnavailable("busy")

    monkeypatch.setattr(client.app.state.container.ai, "summarize_material", busy)
    response = client.post(f"/teacher/materials/{LECTURE_6}/summarize", headers=prof_h)
    assert response.status_code == 503
    materials = client.get(f"/teacher/courses/{C272}", headers=prof_h).json()["materials"]
    lecture = next(m for m in materials if m["id"] == LECTURE_6)
    assert lecture["status"] == "ready" and lecture["label"] == "Lecture 6"  # the old summary stays
