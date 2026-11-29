"""Small pictures of a file's first page, for the Canvas import screen and course folders.

PDFs are drawn with pdfium; photos are scaled down. Anything else (or a damaged file)
gets no thumbnail, and the app shows an icon instead.
"""

import io
import logging
import threading

log = logging.getLogger(__name__)

# PDFium is not thread-safe, and pictures are asked for many at a time (a course page
# shows dozens). Drawing two PDFs at once can crash the whole server, so one at a time.
_PDFIUM = threading.Lock()

WIDTH = 360  # pixels; shown at about 60-120 points wide


def render_thumbnail(data: bytes, content_type: str, width: int = WIDTH) -> bytes | None:
    """A JPEG of the first page or the photo, or None if it can't be drawn."""
    try:
        from PIL import Image

        if content_type == "application/pdf":
            import pypdfium2 as pdfium

            with _PDFIUM:
                pdf = pdfium.PdfDocument(data)
                try:
                    page = pdf[0]
                    try:
                        image = page.render(scale=width / max(page.get_width(), 1)).to_pil()
                    finally:
                        page.close()
                finally:
                    pdf.close()
        elif content_type.startswith("image/"):
            image = Image.open(io.BytesIO(data))
            image.thumbnail((width, width * 2))
        else:
            return None
        buffer = io.BytesIO()
        image.convert("RGB").save(buffer, "JPEG", quality=78, optimize=True)
        return buffer.getvalue()
    except Exception as error:  # damaged, encrypted or unsupported files
        log.info("No thumbnail: %s", error)
        return None
