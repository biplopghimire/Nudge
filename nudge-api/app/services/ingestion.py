"""Processing an uploaded file for the AI (Part 4, "Processing an uploaded file").

Runs in the background after an upload: the material is "processing" until
this finishes, then "ready" (or "failed").

1. The AI transcribes every page (PDF pages or one photo) to clean text, math in LaTeX.
2. Each page is split into chunks of at most 400 words.
3. Each chunk starts with a label like "Lecture 6, page 4 (Substitution)" so search
   can match the file and page.
4. Chunks are embedded and saved with the material's restricted flag.
5. Once the file is ready, the AI writes a short summary of it (what it calls itself, what it
   covers, any date it shows), so Nudge knows what the file is even when its name doesn't say.
   A summary that fails leaves the file ready without one; scripts/summarize_materials.py
   fills in any that are missing.
"""

import logging
import mimetypes
import re
import time
from html.parser import HTMLParser

from app.domain import Chunk, Material
from app.integrations.ai import AIClient, AIUnavailable, TranscribedPage
from app.integrations.storage import StorageClient
from app.repositories.base import Repository
from app.services.common import citation_title, new_id

log = logging.getLogger(__name__)

MAX_CHUNK_WORDS = 400


def split_into_chunks(text: str, max_words: int = MAX_CHUNK_WORDS) -> list[str]:
    """Split on blank lines, then cap each piece at max_words."""
    pieces = []
    for section in re.split(r"\n\s*\n", text):
        words = section.split()
        for start in range(0, len(words), max_words):
            pieces.append(" ".join(words[start : start + max_words]))
    return [p for p in pieces if p]


HEADING_MARK = "\x01"


class _TextExtractor(HTMLParser):
    BLOCKS = {"p", "div", "br", "li", "tr", "table", "ul", "ol", "section"}
    HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
    SKIP = {"script", "style", "head"}

    def __init__(self):
        super().__init__()
        self.parts: list[str] = []
        self._skipping = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self._skipping += 1
        elif tag in self.HEADINGS:
            self.parts.append("\n\n" + HEADING_MARK)
        elif tag in self.BLOCKS:
            self.parts.append("\n\n")
        elif tag in ("td", "th"):
            self.parts.append(" | ")

    def handle_endtag(self, tag):
        if tag in self.SKIP:
            self._skipping = max(0, self._skipping - 1)
        elif tag in self.BLOCKS or tag in self.HEADINGS:
            self.parts.append("\n\n")

    def handle_data(self, data):
        if not self._skipping:
            self.parts.append(data)


def _html_paragraphs(markup: str) -> list[str]:
    """Paragraphs of an HTML page; headings start with HEADING_MARK."""
    parser = _TextExtractor()
    parser.feed(markup)
    text = "".join(parser.parts).replace("\xa0", " ")
    paragraphs = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", text)]
    return [p for p in paragraphs if p.strip(HEADING_MARK + " ")]


def html_to_text(markup: str) -> str:
    """Readable text from an HTML page (a Canvas syllabus), paragraphs separated by blank lines."""
    return "\n\n".join(p.lstrip(HEADING_MARK) for p in _html_paragraphs(markup))


def _pack(paragraphs: list[str], max_words: int = MAX_CHUNK_WORDS) -> str:
    """Join short paragraphs into groups of up to max_words, one group per blank-line block,
    so split_into_chunks makes one chunk per group instead of one per paragraph."""
    groups: list[list[str]] = [[]]
    words = 0
    for paragraph in paragraphs:
        count = len(paragraph.split())
        if groups[-1] and words + count > max_words:
            groups.append([])
            words = 0
        groups[-1].append(paragraph)
        words += count
    return "\n\n".join("\n".join(group) for group in groups if group)


def read_text_file(data: bytes, mime_type: str) -> list[TranscribedPage]:
    """A web page or text file, one section per heading. It has no pages, so page is always 1."""
    text = data.decode("utf-8", errors="replace")
    if mime_type != "text/html":
        return [TranscribedPage(page=1, text=text)] if text.strip() else []
    sections: list[tuple[str | None, list[str]]] = [(None, [])]
    for paragraph in _html_paragraphs(text):
        if paragraph.startswith(HEADING_MARK):
            sections.append((paragraph.lstrip(HEADING_MARK).strip()[:80], []))
        else:
            sections[-1][1].append(paragraph)
    return [
        TranscribedPage(page=1, text=_pack(body), heading=heading) for heading, body in sections if body
    ]


EMBED_STEP = 50  # chunks embedded per progress update


class FileUnreadable(Exception):
    """The file itself is the problem (missing, damaged, no text)."""


def guess_mime(filename: str) -> str:
    return mimetypes.guess_type(filename)[0] or "application/pdf"


def failure_reason(error: Exception) -> str:
    """Why a file failed, in words a teacher can act on."""
    if isinstance(error, FileUnreadable):
        return str(error)
    if isinstance(error, AIUnavailable):
        if getattr(error, "rate_limited", False):
            return "Nudge hit its AI usage limit while reading this file. Tap Retry in a minute."
        return "The AI service was busy while reading this file. Tap Retry to try again."
    if type(error).__module__.startswith("pypdf"):
        return "This PDF couldn't be opened. It may be damaged or password-protected."
    return "Something went wrong while reading this file. Tap Retry to try again."


def summarize_material(repo: Repository, ai: AIClient, material: Material, chunks: list[Chunk]) -> bool:
    """Ask the AI what a processed file is and save it on the material. Never raises: the file
    is already usable without a summary. Solution keys aren't summarized, since they're never
    listed to students. Returns whether a summary was saved."""
    if material.restricted or not chunks:
        return False
    course = repo.get_course(material.course_id)
    text = "\n\n".join(c.content for c in chunks)
    try:
        summary = ai.summarize_material(material.title, material.kind, course.semester if course else "", text)
        repo.set_material_summary(material.id, summary)
    except Exception:
        log.warning("Couldn't summarize material %s; it stays ready without a summary", material.id, exc_info=True)
        return False
    return True


class IngestionService:
    def __init__(
        self,
        repo: Repository,
        ai: AIClient,
        storage: StorageClient,
        mock_delay_seconds: float = 0.0,
    ):
        self.repo = repo
        self.ai = ai
        self.storage = storage
        self.mock_delay_seconds = mock_delay_seconds

    def process_material(self, material_id: str, mime_type: str | None = None) -> None:
        material = self.repo.get_material(material_id)
        if not material:
            return
        mime_type = mime_type or guess_mime(material.title)
        try:
            if self.mock_delay_seconds:
                time.sleep(self.mock_delay_seconds)  # lets the app show "processing"
            self.repo.delete_chunks(material.id)  # a retry starts clean
            chunks = self._build_chunks(material, mime_type)
            self.repo.set_material_progress(material.id, 99, "Saving")
            self.repo.add_chunks(chunks)
            self.repo.set_material_status(material.id, "ready")
        except Exception as error:
            log.exception("Processing failed for material %s", material.id)
            self.repo.set_material_status(material.id, "failed", failure_reason(error))
            return
        summarize_material(self.repo, self.ai, material, chunks)

    def summarize(self, material: Material) -> bool:
        """Write a file's summary again, e.g. when a teacher asks. Returns whether it worked."""
        chunks = sorted(self.repo.list_chunks(material.id), key=lambda c: (c.page or 0, c.id))
        return summarize_material(self.repo, self.ai, material, chunks)

    def _progress(self, material_id: str, progress: float, stage: str) -> None:
        self.repo.set_material_progress(material_id, max(1, min(99, round(progress))), stage)

    def _build_chunks(self, material: Material, mime_type: str) -> list[Chunk]:
        data = self.storage.download(material.storage_path)
        if not data:
            raise FileUnreadable("The uploaded file couldn't be found. Upload it again.")
        title = citation_title(material.title)

        # Reading pages is most of the work: 0-75%.
        self._progress(material.id, 2, "Reading the file")

        def on_pages(done: int, total: int) -> None:
            stage = f"Reading page {done} of {total}" if total > 1 else "Reading the photo"
            self._progress(material.id, 2 + 73 * done / max(total, 1), stage)

        if mime_type.startswith("text/"):
            pages = read_text_file(data, mime_type)  # already text, e.g. a Canvas syllabus
        else:
            pages = self.ai.transcribe(data, mime_type, on_progress=on_pages)

        drafts: list[tuple[int | None, str, str]] = []  # (page, heading, content)
        for page in pages:
            label = title if mime_type.startswith("text/") else f"{title}, page {page.page}"
            heading = label + (f" ({page.heading})" if page.heading else "")
            page_number = None if mime_type.startswith("text/") else page.page  # a web page has no pages
            for piece in split_into_chunks(page.text):
                drafts.append((page_number, heading, f"{heading}. {piece}"))
        if not drafts:
            raise FileUnreadable("Couldn't find any text in this file. If it's a scan, try a clearer copy.")

        # Indexing for search: 75-98%.
        embeddings: list[list[float]] = []
        contents = [content for _, _, content in drafts]
        for start in range(0, len(contents), EMBED_STEP):
            self._progress(material.id, 75 + 23 * start / len(contents), "Indexing for search")
            embeddings += self.ai.embed(contents[start : start + EMBED_STEP], task="document")

        return [
            Chunk(
                id=new_id(),
                course_id=material.course_id,
                material_id=material.id,
                content=content,
                page=page_number,
                heading=heading,
                restricted=material.restricted,
                embedding=embedding,
            )
            for (page_number, heading, content), embedding in zip(drafts, embeddings)
        ]
