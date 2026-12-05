import io
import re


def _upload(client, headers, filename="a.png", data=b"abc"):
    return client.post(
        "/api/file",
        data={"file": (io.BytesIO(data), filename)},
        content_type="multipart/form-data",
        headers=headers,
    )


def test_upload_requires_login(client):
    resp = _upload(client, {})
    assert resp.status_code == 401


def test_student_cannot_upload(client, student_headers):
    resp = _upload(client, student_headers)
    assert resp.status_code == 403


def test_teacher_upload_returns_minio_url(client, teacher_headers, fake_storage):
    resp = _upload(client, teacher_headers, "封面.png")
    body = resp.get_json()
    assert resp.status_code == 200
    assert body["code"] == 200
    assert body["data"].startswith("http://minio.test/nb-school/")
    assert re.fullmatch(r"\d{4}/\d{2}/\d{2}/[0-9a-f]{32}封面\.png", fake_storage.last_key)


def test_empty_upload_rejected(client, teacher_headers):
    resp = _upload(client, teacher_headers, "empty.png", b"")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "Failed to store empty file."


def test_invalid_extension_rejected(client, teacher_headers):
    resp = _upload(client, teacher_headers, "virus.exe")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "不支持的文件类型"


def test_upload_sanitizes_filename(client, teacher_headers, fake_storage):
    resp = _upload(client, teacher_headers, "../../evil.png")
    assert resp.status_code == 200
    assert ".." not in fake_storage.last_key
    assert fake_storage.last_key.endswith("evil.png")


def test_oversize_upload_returns_413_envelope(client, teacher_headers, app):
    app.config["MAX_CONTENT_LENGTH"] = 2
    resp = _upload(client, teacher_headers, "big.png", b"abc")
    assert resp.status_code == 413
    assert resp.get_json() == {"code": 413, "message": "文件过大", "data": None}
