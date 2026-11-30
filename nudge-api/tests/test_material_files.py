"""A course file's picture and the whole file, by signed link, for the teacher's folders."""

from pathlib import Path

C272 = "c0000000-0272-4000-8000-000000000001"
PDF = (Path(__file__).resolve().parent.parent / "samples" / "lecture-7-integration-by-parts.pdf").read_bytes()


def upload(client, headers, name: str, data: bytes, content_type: str) -> dict:
    response = client.post(
        f"/teacher/courses/{C272}/materials",
        headers=headers,
        files={"file": (name, data, content_type)},
        data={"kind": "slides"},
    )
    assert response.status_code == 201, response.text
    return response.json()["material"]


def test_a_pdf_has_a_picture_of_its_first_page(client, prof_h):
    material = upload(client, prof_h, "Lecture 7.pdf", PDF, "application/pdf")
    assert material["thumbnailPath"].startswith("/materials/thumbnails/")
    picture = client.get(material["thumbnailPath"])  # no login: images can't send one
    assert picture.status_code == 200 and picture.headers["content-type"] == "image/jpeg"
    assert picture.content[:2] == b"\xff\xd8"
    assert client.get(material["thumbnailPath"]).content == picture.content  # made once


def test_the_whole_file_opens_by_link(client, prof_h):
    material = upload(client, prof_h, "Lecture 7.pdf", PDF, "application/pdf")
    response = client.get(material["filePath"])
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content == PDF
    assert 'filename="Lecture 7.pdf"' in response.headers["content-disposition"]


def test_canvas_pages_have_no_picture_but_still_open():
    from app.config import Settings
    from app.domain import Material
    from app.integrations.secrets import SecretBox
    from app.services.views import Views

    views = Views(repo=None, storage=None, settings=Settings(), secrets=SecretBox("test"))  # type: ignore[arg-type]
    page = Material(id="m1", course_id=C272, title="Office hours", kind="syllabus", size_bytes=10,
                    storage_path=f"courses/{C272}/materials/m1/office-hours.html")
    links = views._links(page)
    assert links["thumbnail_path"] is None and links["file_path"].startswith("/materials/files/")


def test_course_page_lists_links_for_each_file(client, prof_h):
    materials = client.get(f"/teacher/courses/{C272}", headers=prof_h).json()["materials"]
    assert materials and all(m["filePath"] for m in materials)


def test_links_cant_be_forged_or_guessed(client, prof_h):
    material = upload(client, prof_h, "Lecture 7.pdf", PDF, "application/pdf")
    assert client.get("/materials/thumbnails/not-a-token").status_code == 404
    assert client.get("/materials/files/not-a-token").status_code == 404
    assert client.get(f"/materials/files/{material['id']}").status_code == 404


def test_a_broken_pdf_has_no_picture(client, prof_h):
    material = upload(client, prof_h, "Broken.pdf", b"%PDF-1.4 mock", "application/pdf")
    assert client.get(material["thumbnailPath"]).status_code == 404


def test_many_pictures_at_once_dont_crash():
    """The course page asks for dozens of pictures together; PDFium must draw them one at a time."""
    from concurrent.futures import ThreadPoolExecutor

    from app.integrations.thumbnails import render_thumbnail

    with ThreadPoolExecutor(max_workers=8) as pool:
        pictures = list(pool.map(lambda _: render_thumbnail(PDF, "application/pdf"), range(16)))
    assert all(p and p[:2] == b"\xff\xd8" for p in pictures)


def test_a_picture_of_any_page(client, prof_h):
    from app.integrations.thumbnails import render_thumbnail

    first = render_thumbnail(PDF, "application/pdf")
    second = render_thumbnail(PDF, "application/pdf", page=2)
    beyond = render_thumbnail(PDF, "application/pdf", page=999)  # past the end: the last page
    assert first and second and beyond and first != second


def test_citations_show_the_cited_page():
    from app.config import Settings
    from app.domain import Citation, Material
    from app.integrations.secrets import SecretBox
    from app.repositories.memory import InMemoryRepository
    from app.services.views import Views

    repo = InMemoryRepository()
    lecture = Material(id="m-lec", course_id=C272, title="Lecture 7.pdf", kind="slides", size_bytes=10,
                       storage_path=f"courses/{C272}/materials/m-lec/Lecture 7.pdf")
    key = Material(id="m-key", course_id=C272, title="PS4 Key.pdf", kind="other", size_bytes=10,
                   storage_path=f"courses/{C272}/restricted/m-key/PS4 Key.pdf", restricted=True)
    repo.create_material(lecture)
    repo.create_material(key)
    views = Views(repo=repo, storage=None, settings=Settings(), secrets=SecretBox("test"))  # type: ignore[arg-type]

    shown = views._citation(Citation(material_id="m-lec", title="Lecture 7", page=12))
    assert shown.kind == "slides" and shown.thumbnail_path.startswith("/materials/thumbnails/")
    assert shown.help_level == "learning"
    hidden = views._citation(Citation(material_id="m-key", title="PS4 Key", page=1))
    # answer keys are never pictured or described
    assert hidden.kind is None and hidden.thumbnail_path is None and hidden.help_level is None


def test_a_cited_page_has_its_own_picture(client, prof_h):
    from app.services.material_files import sign

    material = upload(client, prof_h, "Lecture 7.pdf", PDF, "application/pdf")
    secrets = client.app.state.container.secrets
    first = client.get(f"/materials/thumbnails/{sign(secrets, material['id'])}")
    second = client.get(f"/materials/thumbnails/{sign(secrets, material['id'], 2)}")
    assert first.status_code == second.status_code == 200
    assert first.content != second.content
