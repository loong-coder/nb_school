from types import SimpleNamespace

from minio.datatypes import Part

from app.storage import MinioStorage, UploadedPart
from tests.fakes import FakeStorage


def test_fake_storage_multipart_roundtrip():
    storage = FakeStorage()
    key = "2026/12/06/a.mp4"
    upload_id = storage.create_multipart(key, "video/mp4")
    etag1 = storage.upload_part(key, upload_id, 1, b"abc")
    etag2 = storage.upload_part(key, upload_id, 2, b"def")
    assert etag1 and etag2
    parts = storage.list_parts(key, upload_id)
    assert [p.part_number for p in parts] == [1, 2]
    assert [p.size for p in parts] == [3, 3]
    url = storage.complete_multipart(key, upload_id, parts)
    assert url == "http://minio.test/nb-school/2026/12/06/a.mp4"
    assert storage.stored_bytes[key] == b"abcdef"


def test_minio_storage_multipart_delegates_to_sdk(monkeypatch):
    storage = MinioStorage(
        "127.0.0.1:9000", "key", "secret", "bucket", False, "http://minio.test"
    )
    calls = {}

    def create(bucket, key, headers):
        calls["create"] = (bucket, key, headers)
        return "uid"

    def upload(bucket, key, data, headers, upload_id, part_number):
        calls["upload"] = (data, upload_id, part_number)
        return "etag-1"

    def list_parts(bucket, key, upload_id, max_parts):
        calls["list"] = (bucket, key, upload_id, max_parts)
        return SimpleNamespace(parts=[Part(1, "etag-1", size=3)])

    def complete(bucket, key, upload_id, parts):
        calls["complete"] = (upload_id, [(p.part_number, p.etag) for p in parts])
        return SimpleNamespace()

    monkeypatch.setattr(storage.client, "_create_multipart_upload", create)
    monkeypatch.setattr(storage.client, "_upload_part", upload)
    monkeypatch.setattr(storage.client, "_list_parts", list_parts)
    monkeypatch.setattr(storage.client, "_complete_multipart_upload", complete)

    upload_id = storage.create_multipart("2026/12/06/a.mp4", "video/mp4")
    assert upload_id == "uid"
    assert calls["create"] == (
        "bucket",
        "2026/12/06/a.mp4",
        {"Content-Type": "video/mp4"},
    )

    etag = storage.upload_part("2026/12/06/a.mp4", upload_id, 1, b"abc")
    assert etag == "etag-1"
    assert calls["upload"] == (b"abc", "uid", 1)

    parts = storage.list_parts("2026/12/06/a.mp4", upload_id)
    assert parts == [UploadedPart(1, "etag-1", 3)]

    url = storage.complete_multipart("2026/12/06/a.mp4", upload_id, parts)
    assert url == "http://minio.test/bucket/2026/12/06/a.mp4"
    assert calls["complete"] == ("uid", [(1, "etag-1")])
