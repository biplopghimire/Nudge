"""Canvas: connecting, previewing, picking what to import, and syncing.

The mock Canvas course 1001 has a syllabus, 5 files (3 PDFs, a photo and a .zip)
and 4 assignments (one without a due date). Tests change MOCK_FILES and friends
to act like a teacher editing the course in Canvas.
"""

from datetime import UTC, datetime, timedelta

import pytest

from app.integrations import canvas as mock
from app.integrations.canvas import CanvasAssignment, CanvasFile, CanvasModule, CanvasModuleItem, CanvasPage
from tests.conftest import PROF_K, login

C272 = "c0000000-0272-4000-8000-000000000001"
C213 = "c0000000-0213-4000-8000-00000000000a"  # Prof. K's
CANVAS = "1001"


@pytest.fixture
def connected(client, prof_h):
    response = client.put("/teacher/canvas", headers=prof_h, json={"canvasUrl": "canvas.cmu.edu", "token": "7752~abc"})
    assert response.status_code == 200, response.text
    return prof_h


@pytest.fixture
def new_course(client, prof_h):
    return client.post(
        "/teacher/courses",
        headers=prof_h,
        json={"name": "Mobile", "code": "67-272", "section": "C", "semester": "Fall 2026"},
    ).json()["course"]["id"]


@pytest.fixture
def canvas_course(monkeypatch):
    """A copy of the mock course that a test can change."""
    monkeypatch.setattr(mock, "MOCK_FILES", list(mock.MOCK_FILES))
    monkeypatch.setattr(mock, "MOCK_ASSIGNMENTS", list(mock.MOCK_ASSIGNMENTS))
    monkeypatch.setattr(mock, "MOCK_SYLLABUS", dict(mock.MOCK_SYLLABUS))
    monkeypatch.setattr(mock, "MOCK_PAGES", list(mock.MOCK_PAGES))
    monkeypatch.setattr(mock, "MOCK_PAGE_HTML", dict(mock.MOCK_PAGE_HTML))
    monkeypatch.setattr(mock, "MOCK_MODULES", list(mock.MOCK_MODULES))
    return mock


def materials(client, headers, course_id):
    detail = client.get(f"/teacher/courses/{course_id}", headers=headers).json()
    return {m["title"]: m for m in detail["materials"]}


def preview(client, headers, course_id=None):
    url = f"/teacher/canvas/courses/{CANVAS}/preview" + (f"?courseId={course_id}" if course_id else "")
    response = client.get(url, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


# ---- connecting ----

def test_not_connected_at_first(client, prof_h):
    assert client.get("/teacher/canvas", headers=prof_h).json()["connection"]["connected"] is False
    response = client.get("/teacher/canvas/courses", headers=prof_h)
    assert response.status_code == 409
    assert response.json()["error"] == "canvas_not_connected"


def test_connect_checks_the_token_and_never_returns_it(client, connected):
    connection = client.get("/teacher/canvas", headers=connected).json()["connection"]
    assert connection["connected"] is True
    assert connection["canvasUrl"] == "https://canvas.cmu.edu"
    assert connection["userName"] == "Mock Teacher"
    assert "7752~abc" not in str(connection)


def test_token_is_stored_encrypted(client, connected):
    repo = client.app.state.container.repo
    teacher = repo.get_user_by_email("profh@cmu.edu")
    stored = repo.get_canvas_connection(teacher.id)
    assert "7752~abc" not in stored.token_ciphertext


def test_connect_with_a_bad_token(client, prof_h):
    response = client.put("/teacher/canvas", headers=prof_h, json={"canvasUrl": "canvas.cmu.edu", "token": "invalid"})
    assert response.status_code == 400
    assert response.json()["error"] == "canvas_token_invalid"


@pytest.mark.parametrize("url", ["http://canvas.cmu.edu", "localhost", "10.0.0.1", "metadata.google.internal", ""])
def test_connect_rejects_addresses_that_are_not_public_https(client, prof_h, url):
    response = client.put("/teacher/canvas", headers=prof_h, json={"canvasUrl": url, "token": "abc"})
    assert response.status_code == 400
    assert response.json()["error"] == "invalid_canvas_url"


def test_connect_keeps_only_the_host(client, prof_h):
    response = client.put(
        "/teacher/canvas", headers=prof_h, json={"canvasUrl": " https://canvas.cmu.edu/courses/51503 ", "token": "abc"}
    )
    assert response.json()["connection"]["canvasUrl"] == "https://canvas.cmu.edu"


def test_disconnect(client, connected):
    assert client.delete("/teacher/canvas", headers=connected).json()["connection"]["connected"] is False
    assert client.get("/teacher/canvas/courses", headers=connected).status_code == 409


def test_canvas_is_for_teachers(client, sam):
    assert client.get("/teacher/canvas", headers=sam).status_code == 403


def test_each_teacher_has_their_own_connection(client, connected):
    prof_k = login(client, PROF_K)
    assert client.get("/teacher/canvas", headers=prof_k).json()["connection"]["connected"] is False


# ---- preview ----

def items_of(result) -> dict[str, dict]:
    return {i["name"]: i for i in result["items"]}


def test_canvas_courses(client, connected):
    courses = client.get("/teacher/canvas/courses", headers=connected).json()["courses"]
    assert courses[0]["id"] == CANVAS


def test_preview_lists_files_pages_and_assignments(client, connected):
    result = preview(client, connected)
    assert result["syllabus"]["status"] == "new" and result["syllabus"]["previewPath"]
    items = items_of(result)
    assert items["Lecture 1 - MVC.pdf"]["kind"] == "file" and items["Lecture 1 - MVC.pdf"]["tag"] == "slides"
    assert items["Lecture 1 - MVC.pdf"]["folder"] == "Lectures"
    assert items["Lab 2 Solutions.pdf"]["tag"] == "solution"
    assert items["Starter code.zip"]["status"] == "unsupported" and items["Starter code.zip"]["reason"]
    assert items["Office hours and TAs"]["kind"] == "page" and items["Office hours and TAs"]["tag"] == "syllabus"
    lab = items["Lab 2 - SimpleQuotes"]
    assert lab["kind"] == "assignment" and lab["tag"] == "homework" and lab["dueAt"]
    assert lab["snippet"].startswith("Build a quotes app")
    assert items["Roll Call Attendance"]["status"] == "unsupported"  # no due date and no instructions
    assert all(i["availability"] == "published" for i in result["items"])


def test_preview_links_open_without_logging_in(client, connected):
    items = items_of(preview(client, connected))
    assert items["Lecture 1 - MVC.pdf"]["thumbnailPath"].startswith("/canvas/thumbnails/")
    assert items["Office hours and TAs"]["thumbnailPath"] is None
    page = client.get(items["Office hours and TAs"]["previewPath"])  # no Authorization header
    assert page.status_code == 200 and "Tuesdays 2-4pm" in page.text
    lab = client.get(items["Lab 2 - SimpleQuotes"]["previewPath"])
    assert "quotes app" in lab.text
    pdf = client.get(items["Lecture 1 - MVC.pdf"]["previewPath"])
    assert pdf.headers["content-type"] == "application/pdf"


def test_preview_links_cant_be_forged(client):
    assert client.get("/canvas/previews/not-a-real-token").status_code == 404
    assert client.get("/canvas/thumbnails/not-a-real-token").status_code == 404


def test_a_real_pdf_gets_a_thumbnail(client, connected, monkeypatch):
    from pathlib import Path

    pdf = (Path(__file__).resolve().parent.parent / "samples" / "lecture-7-integration-by-parts.pdf").read_bytes()
    monkeypatch.setattr(mock.MockCanvasClient, "download_file", lambda self, file_id: pdf)
    path = items_of(preview(client, connected))["Lecture 1 - MVC.pdf"]["thumbnailPath"]
    picture = client.get(path)
    assert picture.status_code == 200 and picture.headers["content-type"] == "image/jpeg"
    assert picture.content[:2] == b"\xff\xd8"  # a JPEG
    assert client.get(path).content == picture.content  # cached


def test_preview_compares_with_the_nudge_course(client, connected):
    client.post(f"/teacher/courses/{C272}/canvas/import", headers=connected, json={"canvasCourseId": CANVAS})
    result = preview(client, connected, C272)
    assert result["syllabus"]["status"] == "imported"
    statuses = {i["name"]: i["status"] for i in result["items"]}
    assert statuses["Lecture 1 - MVC.pdf"] == "imported"
    assert statuses["Office hours and TAs"] == "imported"
    assert statuses["Lab 2 Solutions.pdf"] == "skipped"  # solution keys only come in when picked


def test_preview_checks_the_course(client, connected):
    assert client.get(f"/teacher/canvas/courses/{CANVAS}/preview?courseId={C213}", headers=connected).status_code == 404


def test_preview_unknown_canvas_course(client, connected):
    response = client.get("/teacher/canvas/courses/42/preview", headers=connected)
    assert response.status_code == 404
    assert response.json()["error"] == "canvas_course_not_found"


# ---- importing ----

def test_import_everything_new(client, connected, new_course):
    response = client.post(
        f"/teacher/courses/{new_course}/canvas/import", headers=connected, json={"canvasCourseId": CANVAS}
    )
    assert response.status_code == 202, response.text
    body = response.json()
    # Syllabus, 3 files (not the solution key), 1 page, Lab 2's instructions; 3 deadlines.
    assert (body["materialsImported"], body["assignmentsImported"]) == (6, 3)

    found = materials(client, connected, new_course)
    assert set(found) == {
        "Syllabus.html", "Lecture 1 - MVC.pdf", "Lab 2 - SimpleQuotes.pdf", "Whiteboard.png",
        "Office hours and TAs.html", "Lab 2 - SimpleQuotes (instructions).html",
    }
    assert all(m["status"] == "ready" for m in found.values()), found
    assert found["Syllabus.html"]["helpLevel"] == "info"
    assert found["Office hours and TAs.html"]["helpLevel"] == "info"
    assert found["Lecture 1 - MVC.pdf"]["helpLevel"] == "learning"
    assert found["Lab 2 - SimpleQuotes (instructions).html"]["helpLevel"] == "practice"


def test_assignment_instructions_are_linked_to_the_deadline(client, connected, new_course):
    link_course(client, connected, new_course)
    repo = client.app.state.container.repo
    lab = next(a for a in repo.list_assignments(new_course) if a.title == "Lab 2 - SimpleQuotes")
    material = repo.get_material(lab.material_id)
    assert material.title == "Lab 2 - SimpleQuotes (instructions).html"
    assert "quotes app" in " ".join(c.content for c in repo.list_chunks(material.id))


def test_import_only_what_the_teacher_picked(client, connected, new_course):
    body = client.post(
        f"/teacher/courses/{new_course}/canvas/import",
        headers=connected,
        json={"canvasCourseId": CANVAS, "syllabus": False, "itemKeys": ["file:9001", "assignment:7003"]},
    ).json()
    assert (body["materialsImported"], body["assignmentsImported"]) == (1, 1)
    assert set(materials(client, connected, new_course)) == {"Lecture 1 - MVC.pdf"}

    result = preview(client, connected, new_course)
    statuses = {i["name"]: i["status"] for i in result["items"]}
    assert statuses["Lab 2 - SimpleQuotes.pdf"] == "skipped"
    assert result["syllabus"]["status"] == "skipped"

    again = client.post(
        f"/teacher/courses/{new_course}/canvas/import",
        headers=connected,
        json={"canvasCourseId": CANVAS, "itemKeys": ["file:9002"]},
    ).json()
    assert again["materialsImported"] == 1


def test_import_twice_brings_in_nothing_new(client, connected, new_course):
    url = f"/teacher/courses/{new_course}/canvas/import"
    client.post(url, headers=connected, json={"canvasCourseId": CANVAS})
    again = client.post(url, headers=connected, json={"canvasCourseId": CANVAS}).json()
    assert (again["materialsImported"], again["assignmentsImported"]) == (0, 0)


def test_import_needs_a_connection(client, prof_h, new_course):
    url = f"/teacher/courses/{new_course}/canvas/import"
    response = client.post(url, headers=prof_h, json={"canvasCourseId": CANVAS})
    assert response.status_code == 409


def test_import_checks_the_course(client, connected):
    response = client.post(f"/teacher/courses/{C213}/canvas/import", headers=connected, json={"canvasCourseId": CANVAS})
    assert response.status_code == 404


def test_import_links_the_course(client, connected, new_course):
    link_course(client, connected, new_course, autoSync=True)
    link = client.get(f"/teacher/courses/{new_course}/canvas", headers=connected).json()["link"]
    assert link["canvasCourseId"] == CANVAS and link["autoSync"] is True and link["syncedAt"]


def test_not_linked(client, connected, new_course):
    assert client.get(f"/teacher/courses/{new_course}/canvas", headers=connected).json() == {"link": None}
    assert client.post(f"/teacher/courses/{new_course}/canvas/sync", headers=connected).status_code == 404


# ---- tags and help levels ----

def test_a_picked_solution_key_is_hidden_from_students(client, connected, new_course):
    link_course(client, connected, new_course, itemKeys=["file:9003"], syllabus=False)
    found = materials(client, connected, new_course)["Lab 2 Solutions.pdf"]
    assert found["restricted"] is True and found["helpLevel"] == "solution"


def test_teachers_can_retag_items(client, connected, new_course):
    link_course(
        client, connected, new_course, syllabus=False,
        itemKeys=["file:9001", "file:9003", "page:office-hours", "assignment:7002"],
        tags={"file:9001": "solution", "file:9003": "homework", "page:office-hours": "notes",
              "assignment:7002": "quiz"},
    )
    found = materials(client, connected, new_course)
    assert found["Lecture 1 - MVC.pdf"]["helpLevel"] == "solution"
    assert found["Lab 2 Solutions.pdf"]["helpLevel"] == "practice"
    assert found["Office hours and TAs.html"]["helpLevel"] == "learning"
    assert found["Lab 2 - SimpleQuotes (instructions).html"]["helpLevel"] == "assessment"


def test_tags_from_names():
    from app.integrations.canvas import CanvasAssignment as A
    from app.services.canvas_items import assignment_tag, guess_tag

    assert guess_tag("APIs.pdf", "Lectures_2026") == "slides"
    assert guess_tag("Lab 3.pdf", "Lectures_2026") == "homework"
    assert guess_tag("Midterm 1 Review.pdf") == "quiz"
    assert guess_tag("In-class Activity 4.pdf") == "activity"
    assert guess_tag("PS 4 Answer Key.pdf") == "solution"
    assert guess_tag("Board.png", is_image=True) == "photo"
    assert assignment_tag(A("1", "Quiz 2", is_quiz=True)) == "quiz"
    assert assignment_tag(A("2", "Recitation worksheet 3")) == "activity"
    assert assignment_tag(A("3", "Phase 2")) == "homework"


# ---- publishing ----

def add_unreleased(canvas_course):
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9020", name="Lecture 9 - Draft.pdf", content_type="application/pdf", size=13, unpublished=True)
    )
    canvas_course.MOCK_FILES.append(
        CanvasFile(
            id="9021", name="Lecture 10.pdf", content_type="application/pdf", size=13,
            unlock_at=datetime.now(UTC) + timedelta(days=7),
        )
    )
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9022", name="Lab 9 Solutions.pdf", content_type="application/pdf", size=13, unpublished=True)
    )
    canvas_course.MOCK_PAGES.append(CanvasPage(url="week-9", title="Week 9 reading", published=False))
    canvas_course.MOCK_PAGE_HTML["week-9"] = "<p>Read chapter 9.</p>"


def test_preview_says_what_students_can_see(client, connected, canvas_course):
    add_unreleased(canvas_course)
    items = items_of(preview(client, connected))
    assert items["Lecture 9 - Draft.pdf"]["availability"] == "unpublished"
    assert items["Lecture 10.pdf"]["availability"] == "scheduled" and items["Lecture 10.pdf"]["availableFrom"]
    assert items["Week 9 reading"]["availability"] == "unpublished"


def test_unreleased_items_never_come_in_early(client, connected, new_course, canvas_course):
    add_unreleased(canvas_course)
    body = client.post(
        f"/teacher/courses/{new_course}/canvas/import",
        headers=connected,
        json={
            "canvasCourseId": CANVAS,
            "itemKeys": ["file:9001", "file:9020", "file:9021", "file:9022", "page:week-9"],
        },
    ).json()
    found = materials(client, connected, new_course)
    assert "Lecture 9 - Draft.pdf" not in found and "Lecture 10.pdf" not in found
    assert "Week 9 reading.html" not in found
    assert found["Lab 9 Solutions.pdf"]["restricted"] is True  # a solution key may come in unpublished
    assert any("published" in w for w in body["warnings"])


def test_items_in_unpublished_modules_are_not_released(client, connected, canvas_course):
    canvas_course.MOCK_MODULES.append(CanvasModule(
        id="m1", name="Week 1",
        items=[CanvasModuleItem("File", "9001"), CanvasModuleItem("Page", page_url="office-hours")],
    ))
    canvas_course.MOCK_MODULES.append(CanvasModule(
        id="m9", name="Week 9", published=False, items=[CanvasModuleItem("File", "9002")]
    ))
    canvas_course.MOCK_MODULES.append(CanvasModule(
        id="m10", name="Week 10", unlock_at=datetime.now(UTC) + timedelta(days=3),
        items=[CanvasModuleItem("Assignment", "7003")],
    ))
    result = preview(client, connected)
    items = items_of(result)
    assert items["Lecture 1 - MVC.pdf"]["availability"] == "published"
    assert items["Lab 2 - SimpleQuotes.pdf"]["availability"] == "unpublished"  # published file, hidden module
    assert items["Phase 1"]["availability"] == "scheduled"
    modules = {m["name"]: m for m in result["modules"]}
    assert modules["Week 1"]["itemKeys"] == ["file:9001", "page:office-hours"]
    assert modules["Week 9"]["published"] is False


def test_sync_brings_in_items_once_they_are_published(client, connected, new_course, canvas_course):
    add_unreleased(canvas_course)
    link_course(client, connected, new_course)
    assert "Lecture 9 - Draft.pdf" not in materials(client, connected, new_course)

    canvas_course.MOCK_FILES[:] = [
        CanvasFile(id=f.id, name=f.name, content_type=f.content_type, size=f.size, folder=f.folder)
        if f.id in ("9020", "9021") else f
        for f in canvas_course.MOCK_FILES
    ]
    canvas_course.MOCK_PAGES[-1] = CanvasPage(url="week-9", title="Week 9 reading")
    result = client.post(f"/teacher/courses/{new_course}/canvas/sync", headers=connected).json()["result"]
    found = materials(client, connected, new_course)
    assert {"Lecture 9 - Draft.pdf", "Lecture 10.pdf", "Week 9 reading.html"} <= set(found)
    assert "Lab 9 Solutions.pdf" not in found  # solution keys never come in by sync
    assert result["materialsImported"] == 3


def test_instructions_come_in_when_an_assignment_opens(client, connected, new_course, canvas_course):
    canvas_course.MOCK_ASSIGNMENTS.append(CanvasAssignment(
        id="7010", name="Lab 3", due_at=datetime(2026, 12, 1, tzinfo=UTC), description="<p>Lab 3 steps</p>",
        unlock_at=datetime.now(UTC) + timedelta(days=2),
    ))
    link_course(client, connected, new_course)
    assert "Lab 3 (instructions).html" not in materials(client, connected, new_course)

    canvas_course.MOCK_ASSIGNMENTS[-1] = CanvasAssignment(
        id="7010", name="Lab 3", due_at=datetime(2026, 12, 1, tzinfo=UTC), description="<p>Lab 3 steps</p>"
    )
    client.post(f"/teacher/courses/{new_course}/canvas/sync", headers=connected)
    assert "Lab 3 (instructions).html" in materials(client, connected, new_course)


# ---- syncing ----

def link_course(client, headers, course_id, **extra):
    response = client.post(
        f"/teacher/courses/{course_id}/canvas/import", headers=headers, json={"canvasCourseId": CANVAS, **extra}
    )
    assert response.status_code == 202, response.text


def test_sync_brings_in_new_files_and_deadlines(client, connected, new_course, canvas_course):
    link_course(client, connected, new_course)
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9010", name="Lecture 2 - Routing.pdf", content_type="application/pdf", size=13)
    )
    canvas_course.MOCK_ASSIGNMENTS.append(
        CanvasAssignment(id="7010", name="Lab 3 - BookManager", due_at=datetime(2026, 9, 18, 3, 59, tzinfo=UTC))
    )
    response = client.post(f"/teacher/courses/{new_course}/canvas/sync", headers=connected)
    assert response.status_code == 202, response.text
    result = response.json()["result"]
    assert (result["materialsImported"], result["assignmentsImported"]) == (1, 1)
    assert materials(client, connected, new_course)["Lecture 2 - Routing.pdf"]["status"] == "ready"


def test_sync_leaves_out_what_the_teacher_left_out(client, connected, new_course):
    link_course(client, connected, new_course, itemKeys=["file:9001"], syllabus=False)
    result = client.post(f"/teacher/courses/{new_course}/canvas/sync", headers=connected).json()["result"]
    assert (result["materialsImported"], result["assignmentsImported"]) == (0, 0)


def test_sync_updates_changed_due_dates(client, connected, new_course, canvas_course):
    link_course(client, connected, new_course)
    moved = datetime(2026, 10, 2, 3, 59, tzinfo=UTC)
    canvas_course.MOCK_ASSIGNMENTS[2] = CanvasAssignment(id="7003", name="Phase 1", due_at=moved)
    result = client.post(f"/teacher/courses/{new_course}/canvas/sync", headers=connected).json()["result"]
    assert result["assignmentsUpdated"] == 1
    phase = next(a for a in client.app.state.container.repo.list_assignments(new_course) if a.title == "Phase 1")
    assert phase.due_at == moved


def test_sync_rereads_a_changed_syllabus(client, connected, new_course, canvas_course):
    link_course(client, connected, new_course)
    canvas_course.MOCK_SYLLABUS["html"] = "<h2>Grading</h2><p>Labs are now 25%.</p>"
    result = client.post(f"/teacher/courses/{new_course}/canvas/sync", headers=connected).json()["result"]
    assert result["materialsUpdated"] == 1
    repo = client.app.state.container.repo
    syllabus = next(m for m in repo.list_materials(new_course, True) if m.title == "Syllabus.html")
    assert "25%" in " ".join(c.content for c in repo.list_chunks(syllabus.id))


def due(client, course_id):
    repo = client.app.state.container.repo
    link = repo.get_canvas_link(course_id)
    link.synced_at = datetime.now(UTC) - timedelta(hours=2)
    repo.save_canvas_link(link)


def test_auto_sync_runs_when_the_course_is_opened(client, connected, new_course, canvas_course):
    link_course(client, connected, new_course, autoSync=True)
    due(client, new_course)
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9011", name="Lecture 3 - Models.pdf", content_type="application/pdf", size=13)
    )
    client.get(f"/teacher/courses/{new_course}", headers=connected)
    assert "Lecture 3 - Models.pdf" in materials(client, connected, new_course)


def test_auto_sync_waits_between_syncs(client, connected, new_course, canvas_course):
    link_course(client, connected, new_course, autoSync=True)
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9012", name="Lecture 4.pdf", content_type="application/pdf", size=13)
    )
    client.get(f"/teacher/courses/{new_course}", headers=connected)
    assert "Lecture 4.pdf" not in materials(client, connected, new_course)


def test_auto_sync_off_does_nothing(client, connected, new_course, canvas_course):
    link_course(client, connected, new_course, autoSync=True)
    off = client.patch(f"/teacher/courses/{new_course}/canvas", headers=connected, json={"autoSync": False}).json()
    assert off["link"]["autoSync"] is False
    due(client, new_course)
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9013", name="Lecture 5.pdf", content_type="application/pdf", size=13)
    )
    client.get(f"/teacher/courses/{new_course}", headers=connected)
    assert "Lecture 5.pdf" not in materials(client, connected, new_course)


def test_auto_sync_records_a_revoked_token(client, connected, new_course):
    link_course(client, connected, new_course, autoSync=True)
    repo = client.app.state.container.repo
    teacher = repo.get_user_by_email("profh@cmu.edu")
    connection = repo.get_canvas_connection(teacher.id)
    connection.token_ciphertext = client.app.state.container.secrets.encrypt("invalid")
    repo.save_canvas_connection(connection)
    due(client, new_course)
    client.get(f"/teacher/courses/{new_course}", headers=connected)
    link = client.get(f"/teacher/courses/{new_course}/canvas", headers=connected).json()["link"]
    assert "Connect Canvas again" in link["lastError"]


def test_unlink_keeps_what_was_imported(client, connected, new_course):
    link_course(client, connected, new_course)
    assert client.delete(f"/teacher/courses/{new_course}/canvas", headers=connected).json() == {"link": None}
    assert "Syllabus.html" in materials(client, connected, new_course)


def test_a_course_links_to_one_canvas_course(client, connected, new_course):
    link_course(client, connected, new_course)
    repo = client.app.state.container.repo
    link = repo.get_canvas_link(new_course)
    link.canvas_course_id = "2002"
    repo.save_canvas_link(link)
    response = client.post(
        f"/teacher/courses/{new_course}/canvas/import", headers=connected, json={"canvasCourseId": CANVAS}
    )
    assert response.status_code == 409 and response.json()["error"] == "canvas_already_linked"


def test_scheduler_endpoint_needs_the_secret(client):
    assert client.post("/canvas/sync-due").status_code == 404
    assert client.post("/canvas/sync-due", headers={"X-Nudge-Cron": "guess"}).status_code == 404


def test_scheduler_endpoint_syncs_due_courses(client, connected, new_course, canvas_course):
    client.app.state.container.settings.cron_secret = "s3cret"
    link_course(client, connected, new_course, autoSync=True)
    due(client, new_course)
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9014", name="Lecture 6.pdf", content_type="application/pdf", size=13)
    )
    response = client.post("/canvas/sync-due", headers={"X-Nudge-Cron": "s3cret"})
    assert response.json() == {"courses": 1}
    assert "Lecture 6.pdf" in materials(client, connected, new_course)


def test_syllabus_html_becomes_searchable_text():
    from app.services.ingestion import html_to_text

    text = html_to_text("<h2>Grading</h2><ul><li>Labs:&nbsp;20%</li><li>Exams: 30%</li></ul><script>x()</script>")
    assert text == "Grading\n\nLabs: 20%\n\nExams: 30%"


def test_syllabus_sections_follow_headings():
    from app.services.ingestion import read_text_file

    page = "<h2>Grading</h2><p>Labs 20%.</p><p>Exams 30%.</p><h2>Late work</h2><p>10% per day.</p>"
    sections = read_text_file(page.encode(), "text/html")
    assert [(s.heading, s.text) for s in sections] == [
        ("Grading", "Labs 20%.\nExams 30%."),
        ("Late work", "10% per day."),
    ]


def test_courses_without_pages_or_modules_still_preview(client, connected, monkeypatch):
    from app.integrations.canvas import CanvasNotFound

    def missing(self, course_id):
        raise CanvasNotFound("off")

    monkeypatch.setattr(mock.MockCanvasClient, "list_pages", missing)
    monkeypatch.setattr(mock.MockCanvasClient, "list_modules", missing)
    result = preview(client, connected)
    assert result["modules"] == [] and not any(i["kind"] == "page" for i in result["items"])


# ---- grades never come in ----

@pytest.mark.parametrize("url, params", [
    ("https://canvas.cmu.edu/api/v1/courses/1/assignments/2/submissions", None),
    ("https://canvas.cmu.edu/api/v1/courses/1/students/submissions", None),
    ("https://canvas.cmu.edu/api/v1/courses/1/enrollments", None),
    ("https://canvas.cmu.edu/api/v1/courses/1/gradebook_history/days", None),
    ("https://canvas.cmu.edu/api/v1/courses/1/analytics/student_summaries", None),
    ("https://canvas.cmu.edu/api/v1/courses/1/assignments", {"include[]": "submission"}),
    ("https://canvas.cmu.edu/api/v1/courses", {"include[]": ["term", "total_scores"]}),
    ("https://canvas.cmu.edu/api/v1/courses?include[]=total_scores&page=2", None),
])
def test_the_canvas_client_refuses_to_ask_for_grades(url, params):
    with pytest.raises(mock.GradesAreOffLimits):
        mock.refuse_grades(url, params)


@pytest.mark.parametrize("url, params", [
    ("https://canvas.cmu.edu/api/v1/users/self", None),
    ("https://canvas.cmu.edu/api/v1/courses", {"include[]": "term"}),
    ("https://canvas.cmu.edu/api/v1/courses/1", {"include[]": "syllabus_body"}),
    ("https://canvas.cmu.edu/api/v1/courses/1/assignments", {"per_page": 100}),
    ("https://canvas.cmu.edu/api/v1/courses/1/modules", {"include[]": "items"}),
    ("https://canvas.cmu.edu/api/v1/courses/1/pages/grading-policy", None),
    ("https://canvas.cmu.edu/api/v1/files/9", None),
])
def test_what_nudge_reads_is_allowed(url, params):
    mock.refuse_grades(url, params)


def test_assignments_carry_no_scores():
    fields = set(CanvasAssignment.__dataclass_fields__)
    assert not fields & {"points_possible", "score", "grade", "submission", "grading_type"}


@pytest.mark.parametrize("name, grades", [
    ("Final grades.pdf", True),
    ("67272_gradebook_export.png", True),
    ("Midterm scores.pdf", True),
    ("Section C roster.pdf", True),
    ("Grading policy.pdf", False),
    ("Lecture 4 - Grade calculations.pdf", False),
    ("Attendance Grade", False),
])
def test_grade_records_are_spotted_by_name(name, grades):
    from app.services.canvas_items import looks_like_grades

    assert looks_like_grades(name) is grades


def test_grade_records_in_files_and_pages_stay_out(client, connected, new_course, canvas_course):
    canvas_course.MOCK_FILES.append(
        CanvasFile(id="9100", name="Final_Grades.pdf", content_type="application/pdf", size=13, folder="Admin")
    )
    canvas_course.MOCK_PAGES.append(CanvasPage(url="midterm-scores", title="Midterm scores"))
    canvas_course.MOCK_PAGE_HTML["midterm-scores"] = "<p>Alex 91</p>"
    items = items_of(preview(client, connected, new_course))
    for name in ("Final_Grades.pdf", "Midterm scores"):
        assert items[name]["status"] == "unsupported" and items[name]["reason"] == "Grades stay in Canvas"
        assert items[name]["previewPath"] is None and items[name]["thumbnailPath"] is None

    keys = ["file:9100", "page:midterm-scores", "file:9001"]
    response = client.post(
        f"/teacher/courses/{new_course}/canvas/import", headers=connected,
        json={"canvasCourseId": CANVAS, "syllabus": False, "itemKeys": keys, "autoSync": True},
    )
    assert response.status_code == 202, response.text
    titles = set(materials(client, connected, new_course))
    assert not any("grade" in t.lower() or "score" in t.lower() for t in titles)
    assert any("Lecture 1" in t for t in titles)
