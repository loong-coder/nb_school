from types import SimpleNamespace

from minio.datatypes import Part

from app.storage import MinioStorage, UploadedPart
from tests.fakes import FakeStorage


def _minio(public_url: str = "http://minio.test") -> MinioStorage:
    return MinioStorage(
        "127.0.0.1:9000", "key", "secret", "nb-school", False, public_url
    )


def test_fake_storage_multipart_roundtrip():
    storage = FakeStorage()
    key = "2026/12/06/a.mp4"
    upload_id = storage.create_multipart(key, "video/mp4")
    assert storage.upload_part(key, upload_id, 1, b"abc")
    assert storage.upload_part(key, upload_id, 2, b"def")
    parts = storage.list_parts(key, upload_id)
    assert storage.complete_multipart(key, upload_id, parts) == key
    assert storage.stored_bytes[key] == b"abcdef"


def test_public_url_joins_base_bucket_and_key():
    assert (
        _minio("http://minio.test/").public_url("2026/12/06/a.mp4")
        == "http://minio.test/nb-school/2026/12/06/a.mp4"
    )


def test_object_key_strips_minio_url_from_any_host():
    storage = _minio()
    assert (
        storage.object_key("http://127.0.0.1:9000/nb-school/2026/12/06/a.mp4")
        == "2026/12/06/a.mp4"
    )
    assert storage.object_key("http://old-host:9000/nb-school/a.mp4") == "a.mp4"
    assert storage.object_key("2026/12/06/a.mp4") == "2026/12/06/a.mp4"
    assert storage.object_key(None) is None


def test_asset_url_rebuilds_legacy_minio_url_and_keeps_external():
    storage = _minio()
    assert (
        storage.asset_url("2026/12/06/a.mp4")
        == "http://minio.test/nb-school/2026/12/06/a.mp4"
    )
    assert (
        storage.asset_url("http://old-host:9000/nb-school/a.mp4")
        == "http://minio.test/nb-school/a.mp4"
    )
    assert (
        storage.asset_url("https://cdn.example.com/a.png")
        == "https://cdn.example.com/a.png"
    )
    assert storage.asset_url("http://x/v.mp4") == "http://x/v.mp4"
    assert storage.asset_url(None) is None


def test_url_helpers_handle_public_url_with_path_prefix():
    storage = _minio("https://cdn.example.com/minio")
    assert (
        storage.public_url("a.png")
        == "https://cdn.example.com/minio/nb-school/a.png"
    )
    assert (
        storage.object_key("https://old.example.com/minio/nb-school/a.png")
        == "a.png"
    )


def test_bucket_path_segment_marks_url_as_minio():
    storage = MinioStorage(
        "127.0.0.1:9000", "key", "secret", "static", False, "http://minio.test"
    )
    external = "https://cdn.example.com/static/covers/a.png"
    assert storage.object_key(external) == "covers/a.png"
    assert storage.asset_url(external) == "http://minio.test/static/covers/a.png"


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

    key = storage.complete_multipart("2026/12/06/a.mp4", upload_id, parts)
    assert key == "2026/12/06/a.mp4"
    assert calls["complete"] == ("uid", [(1, "etag-1")])
