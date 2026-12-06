import json
import math
import mimetypes

from flask import current_app, request

from app.api import api_bp
from app.responses import BusinessError, ok, request_data
from app.security import current_user, roles_required
from app.storage import build_object_key, get_storage, validate_file_name

_UPLOAD_SESSION_PREFIX = "file:upload:"


def _session_key(upload_id: str) -> str:
    return f"{_UPLOAD_SESSION_PREFIX}{upload_id}"


def _save_session(upload_id: str, session: dict) -> None:
    ttl = current_app.config["UPLOAD_SESSION_TTL_SECONDS"]
    current_app.extensions["redis"].setex(
        _session_key(upload_id), ttl, json.dumps(session)
    )


def _load_session(upload_id: str) -> dict:
    raw = current_app.extensions["redis"].get(_session_key(upload_id))
    if not raw:
        raise BusinessError(400, "上传会话不存在或已过期")
    return json.loads(raw)


@api_bp.post("/file")
@roles_required(1, 2)
def upload_file():
    file = request.files.get("file")
    if file is None or not file.filename:
        raise BusinessError(400, "Failed to store empty file.")
    storage = get_storage()
    return ok(storage.public_url(storage.store(file)))


@api_bp.post("/file/upload/init")
@roles_required(1, 2)
def init_file_upload():
    data = request_data()
    file_name = validate_file_name(data.get("fileName"))
    size = data.get("size")
    if isinstance(size, bool) or not isinstance(size, int) or size <= 0:
        raise BusinessError(400, "Failed to store empty file.")
    if size > current_app.config["MAX_CONTENT_LENGTH"]:
        raise BusinessError(413, "文件过大")
    chunk_size = max(5 * 1024 * 1024, current_app.config["UPLOAD_CHUNK_SIZE"])
    total_chunks = math.ceil(size / chunk_size)
    if total_chunks > 10000:
        raise BusinessError(413, "文件过大")
    key = build_object_key(file_name)
    content_type = mimetypes.guess_type(file_name)[0] or "application/octet-stream"
    upload_id = get_storage().create_multipart(key, content_type)
    _save_session(
        upload_id,
        {
            "key": key,
            "fileName": file_name,
            "size": size,
            "chunkSize": chunk_size,
            "totalChunks": total_chunks,
            "contentType": content_type,
            "userId": current_user().id,
        },
    )
    return ok(
        {
            "uploadId": upload_id,
            "key": key,
            "chunkSize": chunk_size,
            "totalChunks": total_chunks,
        }
    )


@api_bp.post("/file/upload/chunk")
@roles_required(1, 2)
def upload_file_chunk():
    upload_id = request.form.get("uploadId")
    if not isinstance(upload_id, str) or not upload_id:
        raise BusinessError(400, "上传会话不存在或已过期")
    session = _load_session(upload_id)
    if session["userId"] != current_user().id:
        raise BusinessError(403, "无权限")
    try:
        part_number = int(request.form.get("partNumber", ""))
    except ValueError:
        raise BusinessError(400, "分片序号不合法")
    total = session["totalChunks"]
    if part_number < 1 or part_number > total:
        raise BusinessError(400, "分片序号不合法")
    file = request.files.get("file")
    if file is None:
        raise BusinessError(400, "分片大小不正确")
    expected = (
        session["chunkSize"]
        if part_number < total
        else session["size"] - session["chunkSize"] * (total - 1)
    )
    data = file.read(expected + 1)
    if len(data) != expected:
        raise BusinessError(400, "分片大小不正确")
    etag = get_storage().upload_part(
        session["key"], upload_id, part_number, data
    )
    return ok({"partNumber": part_number, "etag": etag})


@api_bp.post("/file/upload/merge")
@roles_required(1, 2)
def merge_file_upload():
    data = request_data()
    upload_id = data.get("uploadId")
    if not isinstance(upload_id, str) or not upload_id:
        raise BusinessError(400, "上传会话不存在或已过期")
    session = _load_session(upload_id)
    if session["userId"] != current_user().id:
        raise BusinessError(403, "无权限")
    parts = get_storage().list_parts(session["key"], upload_id)
    expected = set(range(1, session["totalChunks"] + 1))
    if len(parts) != session["totalChunks"] or {
        part.part_number for part in parts
    } != expected:
        raise BusinessError(400, "分片不完整")
    parts.sort(key=lambda part: part.part_number)
    storage = get_storage()
    key = storage.complete_multipart(session["key"], upload_id, parts)
    current_app.extensions["redis"].delete(_session_key(upload_id))
    return ok(storage.public_url(key))
