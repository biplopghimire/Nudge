"""File storage: the in-memory mock, files on disk, and Google Cloud Storage
(with a stand-in bucket, since tests have no cloud credentials)."""

from datetime import timedelta

import pytest

from app.integrations.storage import GCSStorage, LocalStorage, MockStorage


def test_mock_storage_copies_only_files_it_has():
    storage = MockStorage("bucket")
    storage.upload("a.pdf", b"pdf", "application/pdf")
    storage.copy("a.pdf", "b.pdf")
    storage.copy("missing.pdf", "c.pdf")
    assert storage.download("b.pdf") == b"pdf"
    assert storage.download("c.pdf") == b""
    url, _ = storage.signed_url("a b.pdf", timedelta(minutes=15))
    assert "a%20b.pdf" in url and "X-Goog-Expires=900" in url


def test_local_storage_round_trip(tmp_path):
    storage = LocalStorage(str(tmp_path), "bucket")
    storage.upload("courses/c1/a.pdf", b"pdf", None)
    storage.copy("courses/c1/a.pdf", "courses/c2/a.pdf")
    storage.copy("courses/c1/missing.pdf", "courses/c2/missing.pdf")
    assert storage.download("courses/c2/a.pdf") == b"pdf"
    assert storage.download("courses/c2/missing.pdf") == b""
    url, expires_at = storage.signed_url("courses/c1/a.pdf", timedelta(minutes=5))
    assert url.startswith("http://localhost:8000/local-files/courses/c1/a.pdf?expires=")
    assert str(int(expires_at.timestamp())) in url


class NotFound(Exception):
    pass


class FakeBlob:
    def __init__(self, bucket, path):
        self.bucket, self.path = bucket, path

    def upload_from_string(self, data, content_type):
        self.bucket.files[self.path] = (data, content_type)

    def download_as_bytes(self):
        if self.path not in self.bucket.files:
            raise NotFound(self.path)
        return self.bucket.files[self.path][0]

    def generate_signed_url(self, version, expiration, method, credentials):
        return f"https://signed/{self.path}?v={version}&m={method}&s={int(expiration.total_seconds())}"


class FakeBucket:
    def __init__(self):
        self.files = {}

    def blob(self, path):
        return FakeBlob(self, path)

    def copy_blob(self, blob, bucket, destination):
        if blob.path not in self.files:
            raise NotFound(blob.path)
        self.files[destination] = self.files[blob.path]


@pytest.fixture
def gcs(monkeypatch):
    monkeypatch.setattr("google.api_core.exceptions.NotFound", NotFound)
    storage = GCSStorage.__new__(GCSStorage)  # skip the cloud login in __init__
    storage.bucket, storage.credentials = FakeBucket(), object()
    return storage


def test_gcs_upload_download_copy_and_links(gcs):
    gcs.upload("a.pdf", b"pdf", None)
    assert gcs.bucket.files["a.pdf"] == (b"pdf", "application/octet-stream")
    gcs.copy("a.pdf", "b.pdf")
    gcs.copy("missing.pdf", "c.pdf")  # a missing source is skipped, not an error
    assert gcs.download("b.pdf") == b"pdf"
    assert gcs.download("missing.pdf") == b""
    url, _ = gcs.signed_url("a.pdf", timedelta(minutes=15))
    assert url == "https://signed/a.pdf?v=v4&m=GET&s=900"
