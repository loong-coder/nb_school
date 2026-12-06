import io
import re

CHUNK = 5 * 1024 * 1024


def _init(client, headers, filename="video.mp4", size=CHUNK + 1):
    return client.post(
        "/api/file/upload/init",
        json={"data": {"fileName": filename, "size": size}},
        headers=headers,
    )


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


def test_multipart_init_requires_login(client):
    assert _init(client, {}).status_code == 401


def test_student_cannot_init_multipart(client, student_headers):
    assert _init(client, student_headers).status_code == 403


def test_multipart_init_rejects_invalid_extension(client, teacher_headers):
    resp = _init(client, teacher_headers, "virus.exe", 10)
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "不支持的文件类型"


def test_multipart_init_rejects_empty_size(client, teacher_headers):
    resp = _init(client, teacher_headers, "a.mp4", 0)
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "Failed to store empty file."


def test_multipart_init_rejects_non_string_filename(client, teacher_headers):
    resp = client.post(
        "/api/file/upload/init",
        json={"data": {"fileName": 123, "size": 10}},
        headers=teacher_headers,
    )
    assert resp.status_code == 400


def test_multipart_init_rejects_oversize(client, teacher_headers, app):
    app.config["MAX_CONTENT_LENGTH"] = 200
    resp = _init(client, teacher_headers, "a.mp4", 201)
    assert resp.status_code == 413
    assert resp.get_json()["message"] == "文件过大"


def test_multipart_init_returns_chunk_info(client, teacher_headers, fake_storage):
    resp = _init(client, teacher_headers, "课程.mp4", CHUNK + 1)
    body = resp.get_json()
    assert resp.status_code == 200
    assert body["code"] == 200
    data = body["data"]
    assert data["chunkSize"] == CHUNK
    assert data["totalChunks"] == 2
    assert data["uploadId"] == "upload-1"
    assert re.fullmatch(r"\d{4}/\d{2}/\d{2}/[0-9a-f]{32}课程\.mp4", data["key"])


def test_multipart_init_sanitizes_filename(client, teacher_headers):
    resp = _init(client, teacher_headers, "../../evil.mp4", 10)
    assert resp.status_code == 200
    assert ".." not in resp.get_json()["data"]["key"]
    assert resp.get_json()["data"]["key"].endswith("evil.mp4")


def _chunk(client, headers, upload_id, part_number, data):
    return client.post(
        "/api/file/upload/chunk",
        data={
            "uploadId": upload_id,
            "partNumber": str(part_number),
            "file": (io.BytesIO(data), "chunk"),
        },
        content_type="multipart/form-data",
        headers=headers,
    )


def test_multipart_chunk_requires_login(client):
    assert _chunk(client, {}, "u", 1, b"x").status_code == 401


def test_student_cannot_upload_chunk(client, student_headers):
    assert _chunk(client, student_headers, "u", 1, b"x").status_code == 403


def test_multipart_chunk_rejects_unknown_session(client, teacher_headers):
    resp = _chunk(client, teacher_headers, "nope", 1, b"x")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "上传会话不存在或已过期"


def test_multipart_chunk_rejects_bad_part_number(client, teacher_headers):
    init = _init(client, teacher_headers).get_json()["data"]
    for number in (0, 3):
        resp = _chunk(client, teacher_headers, init["uploadId"], number, b"x")
        assert resp.status_code == 400
        assert resp.get_json()["message"] == "分片序号不合法"


def test_multipart_chunk_rejects_wrong_size(client, teacher_headers):
    init = _init(client, teacher_headers).get_json()["data"]
    resp = _chunk(client, teacher_headers, init["uploadId"], 1, b"abc")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "分片大小不正确"


def test_multipart_chunk_returns_etag(client, teacher_headers):
    init = _init(client, teacher_headers).get_json()["data"]
    resp = _chunk(client, teacher_headers, init["uploadId"], 1, b"a" * CHUNK)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["partNumber"] == 1
    assert data["etag"]


def test_other_user_cannot_upload_chunk(client, admin_headers, teacher_headers):
    init = _init(client, admin_headers).get_json()["data"]
    resp = _chunk(client, teacher_headers, init["uploadId"], 1, b"x")
    assert resp.status_code == 403


def _merge(client, headers, upload_id):
    return client.post(
        "/api/file/upload/merge",
        json={"data": {"uploadId": upload_id}},
        headers=headers,
    )


def test_multipart_merge_rejects_unknown_session(client, teacher_headers):
    resp = _merge(client, teacher_headers, "nope")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "上传会话不存在或已过期"


def test_multipart_merge_requires_all_parts(client, teacher_headers, redis_client):
    init = _init(client, teacher_headers).get_json()["data"]
    upload_id = init["uploadId"]
    assert _chunk(client, teacher_headers, upload_id, 1, b"a" * CHUNK).status_code == 200
    resp = _merge(client, teacher_headers, upload_id)
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "分片不完整"
    assert redis_client.get(f"file:upload:{upload_id}") is not None


def test_multipart_upload_roundtrip(
    client, teacher_headers, fake_storage, redis_client
):
    content = b"a" * CHUNK + b"b"
    init = _init(client, teacher_headers, "lesson.mp4", len(content)).get_json()["data"]
    upload_id = init["uploadId"]
    assert (
        _chunk(client, teacher_headers, upload_id, 1, content[:CHUNK]).status_code
        == 200
    )
    assert (
        _chunk(client, teacher_headers, upload_id, 2, content[CHUNK:]).status_code
        == 200
    )
    resp = _merge(client, teacher_headers, upload_id)
    body = resp.get_json()
    assert resp.status_code == 200
    assert body["data"].startswith("http://minio.test/nb-school/")
    assert body["data"].endswith("lesson.mp4")
    assert fake_storage.stored_bytes[init["key"]] == content
    assert redis_client.get(f"file:upload:{upload_id}") is None


def test_multipart_merge_accepts_out_of_order_parts(
    client, teacher_headers, fake_storage
):
    content = b"a" * CHUNK + b"b"
    init = _init(client, teacher_headers, "lesson.mp4", len(content)).get_json()["data"]
    upload_id = init["uploadId"]
    assert (
        _chunk(client, teacher_headers, upload_id, 2, content[CHUNK:]).status_code
        == 200
    )
    assert (
        _chunk(client, teacher_headers, upload_id, 1, content[:CHUNK]).status_code
        == 200
    )
    assert _merge(client, teacher_headers, upload_id).status_code == 200
    assert fake_storage.stored_bytes[init["key"]] == content


def test_multipart_chunk_retry_overwrites_part(
    client, teacher_headers, fake_storage
):
    content = b"a" * CHUNK + b"b"
    init = _init(client, teacher_headers, "lesson.mp4", len(content)).get_json()["data"]
    upload_id = init["uploadId"]
    assert (
        _chunk(client, teacher_headers, upload_id, 1, b"z" * CHUNK).status_code
        == 200
    )
    assert (
        _chunk(client, teacher_headers, upload_id, 1, content[:CHUNK]).status_code
        == 200
    )
    assert (
        _chunk(client, teacher_headers, upload_id, 2, content[CHUNK:]).status_code
        == 200
    )
    assert _merge(client, teacher_headers, upload_id).status_code == 200
    assert fake_storage.stored_bytes[init["key"]] == content


def test_other_user_cannot_merge(client, admin_headers, teacher_headers):
    init = _init(client, admin_headers).get_json()["data"]
    assert _merge(client, teacher_headers, init["uploadId"]).status_code == 403


def test_multipart_chunk_read_is_bounded(
    client, teacher_headers, monkeypatch
):
    from werkzeug.datastructures import FileStorage

    init = _init(client, teacher_headers).get_json()["data"]
    calls = []
    original_getattr = FileStorage.__getattr__

    def tracked_getattr(self, name):
        attr = original_getattr(self, name)
        if name == "read":

            def tracked_read(*args, **kwargs):
                calls.append((args, kwargs))
                return attr(*args, **kwargs)

            return tracked_read
        return attr

    monkeypatch.setattr(FileStorage, "__getattr__", tracked_getattr)
    resp = _chunk(
        client, teacher_headers, init["uploadId"], 1, b"x" * (CHUNK + 1)
    )
    assert resp.status_code == 400
    assert calls and calls[-1] == ((CHUNK + 1,), {})
