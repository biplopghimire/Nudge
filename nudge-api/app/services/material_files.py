"""Pictures and copies of course files, for the teacher's folders.

The app shows each file's first page and opens the whole file in the system viewer,
neither of which can send a login header. So the course page hands out signed links
that open one file for a few hours, the same way Canvas previews work.
"""

import json
import logging
import mimetypes

from app.errors import not_found
from app.integrations.secrets import SecretBox
from app.integrations.storage import StorageClient
from app.integrations.thumbnails import render_thumbnail
from app.repositories.base import Repository

log = logging.getLogger(__name__)

LINK_TTL_SECONDS = 3 * 3600
THUMBNAIL_TYPES = {"application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"}


def content_type_of(storage_path: str) -> str:
    return mimetypes.guess_type(storage_path)[0] or "application/pdf"


def sign(secrets: SecretBox, material_id: str, page: int | None = None) -> str:
    """A link to one file; with `page`, its picture is that page (a cited slide) instead of the first."""
    ref: dict = {"mf": material_id}
    if page and page > 1:
        ref["p"] = page
    return secrets.encrypt(json.dumps(ref, separators=(",", ":")))


class MaterialFiles:
    def __init__(self, repo: Repository, storage: StorageClient, secrets: SecretBox):
        self.repo = repo
        self.storage = storage
        self.secrets = secrets

    def _open(self, token: str):
        plain = self.secrets.decrypt(token, ttl=LINK_TTL_SECONDS)
        ref = json.loads(plain) if plain else {}
        material = self.repo.get_material(ref.get("mf", "")) if ref.get("mf") else None
        if not material:
            raise not_found("File")
        return material, int(ref.get("p") or 1)

    def _material(self, token: str):
        return self._open(token)[0]

    def thumbnail(self, token: str) -> bytes:
        """A JPEG of the first page (or the cited page, or the photo), made once and kept in storage."""
        material, page = self._open(token)
        content_type = content_type_of(material.storage_path)
        if content_type not in THUMBNAIL_TYPES:
            raise not_found("Picture")
        suffix = "" if page == 1 else f"-p{page}"
        path = f"material-thumbnails/{material.id}{suffix}.jpg"
        try:
            cached = self.storage.download(path)
            if cached:
                return cached
        except Exception:
            pass
        try:
            data = self.storage.download(material.storage_path)
        except Exception:
            raise not_found("File")
        picture = render_thumbnail(data, content_type, page=page)
        if not picture:
            raise not_found("Picture")
        try:
            self.storage.upload(path, picture, "image/jpeg")
        except Exception:
            log.warning("Couldn't keep the picture for %s", material.id)
        return picture

    def content(self, token: str) -> tuple[bytes, str, str]:
        """The whole file: (bytes, content type, file name)."""
        material = self._material(token)
        try:
            data = self.storage.download(material.storage_path)
        except Exception:
            raise not_found("File")
        return data, content_type_of(material.storage_path), material.storage_path.rsplit("/", 1)[-1]
