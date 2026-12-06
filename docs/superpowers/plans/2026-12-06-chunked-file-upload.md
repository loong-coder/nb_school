# 分片文件上传（通用）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为文件上传增加通用分片通道（init / chunk / merge），前端按 5MiB 阈值自动选择单传或分片，章节视频等大文件不再整包上传。

**Architecture:** 后端沿用 Flask 蓝图与 `Storage` 抽象；`MinioStorage` 封装 minio-py 的 S3 多段上传原语，Redis 保存 `uploadId → key/分片信息` 会话；merge 时 ListParts 校验齐全后 CompleteMultipartUpload。前端 `FileService.upload()` 签名不变，内部对 >5MiB 文件执行 init → 串行 chunk → merge。

**Tech Stack:** Python 3.15、Flask 3.1、minio-py 7.2.20、Redis/fakeredis、pytest；Angular 22、RxJS 7.8、Vitest。

**Spec:** `docs/superpowers/specs/2026-12-06-chunked-file-upload-design.md`

## Global Constraints

- Python 命令用仓库根 `.venv/bin/python`；后端命令在 `backend/` 下执行；前端命令在 `frontend/` 下执行。
- 请求体包装 `{"data": {...}}`；响应 `{"code": int, "message": str, "data": any}`；HTTP 状态 = `code`。
- 新接口鉴权 `roles_required(1, 2)`：未登录 401、学生 403、会话归属不符 403。
- 保留 `POST /api/file` 原行为；扩展名白名单 `jpg,jpeg,png,gif,webp,mp4`；单文件上限 1073741824 字节。
- 分片大小默认 `5 * 1024 * 1024` 字节，实现中下限钳制为 5MiB；分片总数上限 10000。
- Redis 会话 key：`file:upload:{uploadId}`，TTL 默认 86400 秒。
- `POST /api/file/upload/merge` 成功返回 URL 字符串；`/api/file/upload/init` 返回 `{uploadId,key,chunkSize,totalChunks}`。
- 测试必须离线：SQLite + fakeredis + FakeStorage，不访问真实 MySQL/Redis/MinIO。
- 前端 `SIMPLE_UPLOAD_LIMIT = 5 * 1024 * 1024`；分片大小以后端 init 返回的 `chunkSize` 为准，前端不写死。
- 每次提交只 `git add` 本任务文件（工作区存在无关未提交改动，禁止 `git add -A`）。
- 提交消息末尾加 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。

## Review Focus

1. **真实 MinIO 多段上传接线**：私有 SDK 方法/ETag/分片 ≥5MiB 的兼容性 FakeStorage 测不到。→ Task 1 stub 测试锁定调用参数；Task 6 做本机 MinIO 手动冒烟。
2. **分片乱序与重传**：客户端重试可能导致乱序或同一 partNumber 覆盖。→ Task 4 测试 `test_multipart_merge_accepts_out_of_order_parts`、`test_multipart_chunk_retry_overwrites_part`。
3. **会话归属与过期**：他人 uploadId 必须 403，未知/过期会话必须 400 且不泄露。→ Task 3 `test_other_user_cannot_upload_chunk`、Task 4 `test_other_user_cannot_merge`、`test_multipart_merge_rejects_unknown_session`。
4. **最后一片边界**：`size = N*chunkSize + 1` 时最后一片长度为 1，非最后一片必须等于 chunkSize。→ Task 3 `test_multipart_chunk_rejects_wrong_size`、Task 4 `test_multipart_upload_roundtrip`。
5. **前端按后端 chunkSize 切片且失败即停**：init 返回的 chunkSize 可能不是 5MiB。→ Task 5 大文件测试（chunkSize=2MiB、3 片）与 chunk 失败测试；真实浏览器 Blob/FormData 行为在 Task 6 手动验证。

---

### Task 1: 存储层多段上传原语与配置

**Files:**
- Modify: `backend/app/storage.py`
- Modify: `backend/app/config.py`
- Modify: `backend/.env.example`
- Modify: `backend/tests/fakes.py`
- Create: `backend/tests/test_storage.py`

**Interfaces:**
- Produces:
  - `@dataclass(frozen=True) UploadedPart(part_number: int, etag: str, size: int)`
  - `Storage.create_multipart(key: str, content_type: str) -> str`
  - `Storage.upload_part(key: str, upload_id: str, part_number: int, data: bytes) -> str`
  - `Storage.list_parts(key: str, upload_id: str) -> list[UploadedPart]`
  - `Storage.complete_multipart(key: str, upload_id: str, parts: list[UploadedPart]) -> str`
  - `validate_file_name(filename: str | None) -> str`（init 与单传共用）
  - 配置键 `UPLOAD_CHUNK_SIZE`（默认 5242880）、`UPLOAD_SESSION_TTL_SECONDS`（默认 86400）
  - `FakeStorage.multipart_uploads`、`FakeStorage.stored_bytes`

- [ ] **Step 1: 写失败测试 `backend/tests/test_storage.py`**

```python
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_storage.py -v`
Expected: FAIL（`UploadedPart` / 方法不存在）

- [ ] **Step 3: 实现 `backend/app/storage.py` 与配置**

`storage.py`：

- 顶部加 `from dataclasses import dataclass`、`from minio.datatypes import Part as MinioPart`。
- 新增字段与抽象方法（签名见上）；`MinioStorage` 实现：
  - `create_multipart`：`self.client._create_multipart_upload(self.bucket, key, {"Content-Type": content_type})`
  - `upload_part`：`self.client._upload_part(self.bucket, key, data, None, upload_id, part_number)`
  - `list_parts`：`self.client._list_parts(self.bucket, key, upload_id, max_parts=10000)`，把 `result.parts` 转成 `UploadedPart(part.part_number, part.etag, part.size or 0)`
  - `complete_multipart`：`self.client._complete_multipart_upload(self.bucket, key, upload_id, [MinioPart(p.part_number, p.etag) for p in parts])`，返回 `self._url(key)`
- 从 `validate_upload` 提权扩展名校验为 `validate_file_name(filename)`：非字符串/清洗后为空 → 400 `Failed to store empty file.`；无点或扩展名不在 `ALLOWED_EXTENSIONS` → 400 `不支持的文件类型`。`validate_upload` 改为调用它后再做流大小检查。

`config.py` 加：

```python
UPLOAD_CHUNK_SIZE = int(os.environ.get("UPLOAD_CHUNK_SIZE", str(5 * 1024 * 1024)))
UPLOAD_SESSION_TTL_SECONDS = int(os.environ.get("UPLOAD_SESSION_TTL_SECONDS", "86400"))
```

`.env.example` 追加同名两行（值 5242880 / 86400）。

`tests/fakes.py` 的 `FakeStorage`：

- 构造器加 `self.multipart_uploads: dict[str, dict] = {}`、`self.stored_bytes: dict[str, bytes] = {}`、`self._upload_seq = 0`。
- `create_multipart`：序号自增生成 `upload-{n}`，记录 `{"key", "content_type", "parts": {}}`。
- `upload_part`：`hashlib.md5(data).hexdigest()` 作 etag，存入 `parts[part_number] = (data, etag)`。
- `list_parts`：按 part_number 排序返回 `UploadedPart`。
- `complete_multipart`：从 `parts` 按传入顺序拼接字节，记录 `last_key` / `keys` / `stored_bytes[key]`，删除会话，返回 `{base_url}/{key}`。

- [ ] **Step 4: 运行存储层测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_storage.py -v`
Expected: PASS（2 passed）

- [ ] **Step 5: 运行全量后端测试确认无回归**

Run: `cd backend && ../.venv/bin/python -m pytest -v`
Expected: PASS（现有测试全绿）

- [ ] **Step 6: 提交设计文档与计划**

```bash
git add docs/superpowers/specs/2026-12-06-chunked-file-upload-design.md docs/superpowers/plans/2026-12-06-chunked-file-upload.md
git commit -m "docs: add chunked file upload design and plan

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 7: 提交存储层改动**

```bash
git add backend/app/storage.py backend/app/config.py backend/.env.example backend/tests/fakes.py backend/tests/test_storage.py
git commit -m "feat(backend): add multipart storage primitives and upload config

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 2: 初始化分片上传接口

**Files:**
- Modify: `backend/app/api/files.py`
- Modify: `backend/tests/test_files.py`

**Interfaces:**
- Consumes: Task 1 的 `Storage.create_multipart`、`validate_file_name`、`UPLOAD_CHUNK_SIZE`、`UPLOAD_SESSION_TTL_SECONDS`
- Produces:
  - `POST /api/file/upload/init`（role 1/2）
  - 会话 helpers：`_session_key(upload_id: str) -> str`、`_save_session(upload_id: str, session: dict) -> None`、`_load_session(upload_id: str) -> dict`
  - Redis 会话 JSON 字段：`key,fileName,size,chunkSize,totalChunks,contentType,userId`

- [ ] **Step 1: 写失败测试（追加到 `backend/tests/test_files.py`）**

在文件顶部已有 import 下增加 `CHUNK = 5 * 1024 * 1024` 与 helper：

```python
def _init(client, headers, filename="video.mp4", size=CHUNK + 1):
    return client.post(
        "/api/file/upload/init",
        json={"data": {"fileName": filename, "size": size}},
        headers=headers,
    )
```

追加测试：

```python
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -k multipart_init -v`
Expected: FAIL（404 接口不存在）

- [ ] **Step 3: 实现 init 接口与会话 helpers**

`backend/app/api/files.py`：

- 增加 import：`json`、`math`、`mimetypes`、`current_app`、`current_user`、`request_data`、`build_object_key`、`validate_file_name`。
- 实现 helper：

```python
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
```

- 路由实现要点：

```python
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
    _save_session(upload_id, {
        "key": key,
        "fileName": file_name,
        "size": size,
        "chunkSize": chunk_size,
        "totalChunks": total_chunks,
        "contentType": content_type,
        "userId": current_user().id,
    })
    return ok({
        "uploadId": upload_id,
        "key": key,
        "chunkSize": chunk_size,
        "totalChunks": total_chunks,
    })
```

- [ ] **Step 4: 运行 init 测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -k multipart_init -v`
Expected: PASS（8 passed）

- [ ] **Step 5: 提交**

```bash
git add backend/app/api/files.py backend/tests/test_files.py
git commit -m "feat(backend): add chunked upload init endpoint

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 3: 上传分片接口

**Files:**
- Modify: `backend/app/api/files.py`
- Modify: `backend/tests/test_files.py`

**Interfaces:**
- Consumes: Task 2 的 `_load_session`、会话字段与测试 helper `_init`；Task 1 的 `Storage.upload_part`
- Produces: `POST /api/file/upload/chunk`（multipart：`uploadId`、`partNumber`、`file`）→ `{partNumber, etag}`

- [ ] **Step 1: 写失败测试（追加到 `backend/tests/test_files.py`）**

```python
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -k multipart_chunk -v`
Expected: FAIL（404 接口不存在）

- [ ] **Step 3: 实现 chunk 接口**

`backend/app/api/files.py` 增加：

```python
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
    data = file.read()
    expected = (
        session["chunkSize"]
        if part_number < total
        else session["size"] - session["chunkSize"] * (total - 1)
    )
    if len(data) != expected:
        raise BusinessError(400, "分片大小不正确")
    etag = get_storage().upload_part(
        session["key"], upload_id, part_number, data
    )
    return ok({"partNumber": part_number, "etag": etag})
```

- [ ] **Step 4: 运行 chunk 测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -k multipart_chunk -v`
Expected: PASS（7 passed）

- [ ] **Step 5: 运行全量后端测试确认无回归**

Run: `cd backend && ../.venv/bin/python -m pytest -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/app/api/files.py backend/tests/test_files.py
git commit -m "feat(backend): add chunk upload endpoint

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 4: 合并分片接口与完整链路

**Files:**
- Modify: `backend/app/api/files.py`
- Modify: `backend/tests/test_files.py`

**Interfaces:**
- Consumes: Task 2 的 `_load_session` 与测试 helper `_init`；Task 3 的测试 helper `_chunk`；Task 1 的 `Storage.list_parts`、`Storage.complete_multipart`
- Produces: `POST /api/file/upload/merge`（`{"data":{"uploadId":...}}`）→ URL 字符串

- [ ] **Step 1: 写失败测试（追加到 `backend/tests/test_files.py`）**

```python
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -k multipart_merge -v`
Expected: FAIL（404 接口不存在）

- [ ] **Step 3: 实现 merge 接口**

`backend/app/api/files.py` 增加：

```python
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
    url = get_storage().complete_multipart(session["key"], upload_id, parts)
    current_app.extensions["redis"].delete(_session_key(upload_id))
    return ok(url)
```

- [ ] **Step 4: 运行分片全链路测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -k multipart -v`
Expected: PASS（含 init/chunk/merge 全部用例）

- [ ] **Step 5: 运行全量后端测试确认无回归**

Run: `cd backend && ../.venv/bin/python -m pytest -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/app/api/files.py backend/tests/test_files.py
git commit -m "feat(backend): add chunk merge endpoint and end-to-end flow

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 5: 前端自动分流与分片上传

**Files:**
- Modify: `frontend/src/app/core/file.service.ts`
- Modify: `frontend/src/tests/app/core/file.service.spec.ts`

**Interfaces:**
- Consumes: `POST /api/file/upload/init`、`POST /api/file/upload/chunk`、`POST /api/file/upload/merge`（Task 2-4），`ApiService.post`
- Produces:
  - `SIMPLE_UPLOAD_LIMIT = 5 * 1024 * 1024`
  - `interface UploadSession { uploadId: string; key: string; chunkSize: number; totalChunks: number }`
  - `FileService.upload(file: File): Observable<string>` 行为：≤5MiB 单传，>5MiB 分片

- [ ] **Step 1: 写失败测试（替换 `frontend/src/tests/app/core/file.service.spec.ts` 内容为以下完整文件）**

```ts
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { FileService } from '../../../app/core/file.service';

describe('FileService', () => {
  let service: FileService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FileService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('uploads small file as multipart and returns url', () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    let result: string | undefined;
    service.upload(file).subscribe((url) => (result = url));

    const req = httpMock.expectOne('/api/file');
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body.get('file')).toBe(file);
    req.flush({ code: 200, message: 'success', data: 'http://x/y' });

    expect(result).toBe('http://x/y');
  });

  it('chunks large files using backend chunk info then merges', () => {
    const chunkSize = 2 * 1024 * 1024;
    const file = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'big.mp4',
      { type: 'video/mp4' },
    );
    let result: string | undefined;
    service.upload(file).subscribe((url) => (result = url));

    const init = httpMock.expectOne('/api/file/upload/init');
    expect(init.request.method).toBe('POST');
    expect(init.request.body).toEqual({
      data: { fileName: 'big.mp4', size: 5 * 1024 * 1024 + 1 },
    });
    init.flush({
      code: 200,
      message: 'success',
      data: { uploadId: 'u1', key: 'k', chunkSize, totalChunks: 3 },
    });

    const chunk1 = httpMock.expectOne(
      (req) =>
        req.url === '/api/file/upload/chunk' &&
        (req.body as FormData).get('partNumber') === '1',
    );
    expect((chunk1.request.body as FormData).get('uploadId')).toBe('u1');
    expect(((chunk1.request.body as FormData).get('file') as Blob).size).toBe(
      chunkSize,
    );
    chunk1.flush({ code: 200, message: 'success', data: { partNumber: 1, etag: 'e1' } });

    const chunk2 = httpMock.expectOne(
      (req) =>
        req.url === '/api/file/upload/chunk' &&
        (req.body as FormData).get('partNumber') === '2',
    );
    expect(((chunk2.request.body as FormData).get('file') as Blob).size).toBe(
      chunkSize,
    );
    chunk2.flush({ code: 200, message: 'success', data: { partNumber: 2, etag: 'e2' } });

    const chunk3 = httpMock.expectOne(
      (req) =>
        req.url === '/api/file/upload/chunk' &&
        (req.body as FormData).get('partNumber') === '3',
    );
    expect(((chunk3.request.body as FormData).get('file') as Blob).size).toBe(1);
    chunk3.flush({ code: 200, message: 'success', data: { partNumber: 3, etag: 'e3' } });

    const merge = httpMock.expectOne('/api/file/upload/merge');
    expect(merge.request.body).toEqual({ data: { uploadId: 'u1' } });
    merge.flush({ code: 200, message: 'success', data: 'http://x/y' });

    expect(result).toBe('http://x/y');
  });

  it('does not upload chunks when init fails', () => {
    const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.mp4');
    let failed = false;
    service.upload(file).subscribe({ error: () => (failed = true) });

    httpMock
      .expectOne('/api/file/upload/init')
      .flush(
        { code: 400, message: '文件过大', data: null },
        { status: 400, statusText: 'Bad Request' },
      );

    httpMock.verify();
    expect(failed).toBe(true);
  });

  it('stops after a chunk failure and does not merge', () => {
    const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.mp4');
    let failed = false;
    service.upload(file).subscribe({ error: () => (failed = true) });

    httpMock.expectOne('/api/file/upload/init').flush({
      code: 200,
      message: 'success',
      data: { uploadId: 'u1', key: 'k', chunkSize: 2 * 1024 * 1024, totalChunks: 3 },
    });
    httpMock
      .expectOne(
        (req) =>
          req.url === '/api/file/upload/chunk' &&
          (req.body as FormData).get('partNumber') === '1',
      )
      .flush(
        { code: 500, message: '系统异常', data: null },
        { status: 500, statusText: 'Server Error' },
      );

    httpMock.verify();
    expect(failed).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL（大文件仍只请求 `/api/file`）

- [ ] **Step 3: 实现 `frontend/src/app/core/file.service.ts`**

```ts
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, concatMap, from, map, switchMap, toArray } from 'rxjs';

import { ApiService } from './api.service';
import { ApiResponse } from './models';

export const SIMPLE_UPLOAD_LIMIT = 5 * 1024 * 1024;

export interface UploadSession {
  uploadId: string;
  key: string;
  chunkSize: number;
  totalChunks: number;
}

@Injectable({ providedIn: 'root' })
export class FileService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);

  upload(file: File): Observable<string> {
    return file.size <= SIMPLE_UPLOAD_LIMIT
      ? this.uploadSimple(file)
      : this.uploadChunked(file);
  }

  private uploadSimple(file: File): Observable<string> {
    const form = new FormData();
    form.append('file', file);
    return this.http
      .post<ApiResponse<string>>('/api/file', form)
      .pipe(map((response) => response.data));
  }

  private uploadChunked(file: File): Observable<string> {
    return this.api
      .post<UploadSession>('/file/upload/init', {
        fileName: file.name,
        size: file.size,
      })
      .pipe(
        switchMap((session) =>
          from(
            Array.from(
              { length: session.totalChunks },
              (_, index) => index + 1,
            ),
          ).pipe(
            concatMap((partNumber) => this.uploadChunk(file, session, partNumber)),
            toArray(),
            switchMap(() => this.mergeUpload(session.uploadId)),
          ),
        ),
      );
  }

  private uploadChunk(
    file: File,
    session: UploadSession,
    partNumber: number,
  ): Observable<unknown> {
    const start = (partNumber - 1) * session.chunkSize;
    const end = Math.min(start + session.chunkSize, file.size);
    const form = new FormData();
    form.append('file', file.slice(start, end));
    form.append('uploadId', session.uploadId);
    form.append('partNumber', String(partNumber));
    return this.http.post<ApiResponse<unknown>>('/api/file/upload/chunk', form);
  }

  private mergeUpload(uploadId: string): Observable<string> {
    return this.api.post<string>('/file/upload/merge', { uploadId });
  }
}
```

- [ ] **Step 4: 运行前端测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS（含新增 3 个分片用例；现有页面 spec 全绿）

- [ ] **Step 5: 运行构建确认类型正确**

Run: `cd frontend && npx ng build`
Expected: 构建成功

- [ ] **Step 6: 提交**

```bash
git add frontend/src/app/core/file.service.ts frontend/src/tests/app/core/file.service.spec.ts
git commit -m "feat(frontend): auto-select chunked upload for large files

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 6: 文档更新与最终验证

**Files:**
- Modify: `README.md`
- Modify: `docs/docs/design/09-文件上传模块.md`

**Interfaces:**
- Consumes: 全部前序任务的接口与行为
- Produces: 文档与测试数量更新

- [ ] **Step 1: 更新 `README.md` 上传说明**

把「接口约定」中的单行上传说明替换为两条：

```markdown
- 上传（≤5MiB）：`POST /api/file`（multipart 字段 `file`，管理员/教师），返回 MinIO URL；上限 1GB
- 分片上传（>5MiB，前端自动启用）：`POST /api/file/upload/init` → `POST /api/file/upload/chunk`（multipart：`uploadId`/`partNumber`/`file`）→ `POST /api/file/upload/merge`；分片大小由后端返回（默认 5MiB），会话 Redis TTL 24h
```

- [ ] **Step 2: 在 `docs/docs/design/09-文件上传模块.md` 的 §4 末尾追加分片接口小节**

```markdown
### 4.3 分片上传接口（新增，通用文件）

> 前端在文件 >5MiB 时自动启用；≤5MiB 仍走 `POST /file`。接口命名不绑定视频，封面/头像/视频等任何文件均可使用。

| 接口 | 请求 | 响应 `data` |
|---|---|---|
| POST /file/upload/init | `{"data":{"fileName","size"}}` | `{uploadId,key,chunkSize,totalChunks}` |
| POST /file/upload/chunk | multipart：`uploadId`、`partNumber`（从 1 开始）、`file` | `{partNumber,etag}` |
| POST /file/upload/merge | `{"data":{"uploadId"}}` | 文件 URL 字符串 |

业务规则：

1. 采用 MinIO 原生多段上传；Redis 会话 `file:upload:{uploadId}` 保存 key、分片大小、总分片数、所属用户，TTL 24h。
2. 扩展名白名单与单传一致；文件上限 1GB；分片默认 5MiB（最后一片除外）。
3. chunk 校验会话归属、分片序号与分片长度；同一 partNumber 重传覆盖。
4. merge 先 ListParts 校验分片齐全，再 CompleteMultipartUpload；缺片返回 400「分片不完整」并保留会话。
5. 合并成功删除 Redis 会话；过期未完成的多段上传暂不主动清理。
```

- [ ] **Step 3: 运行后端全量测试**

Run: `cd backend && ../.venv/bin/python -m pytest -q`
Expected: 全部通过；记录输出中的 passed 数量

- [ ] **Step 4: 运行前端全量测试与构建**

Run: `cd frontend && npx ng test --watch=false`
Expected: 全部通过；记录输出中的测试数量

Run: `cd frontend && npx ng build`
Expected: 构建成功

- [ ] **Step 5: 更新 `README.md` 测试数量**

把「后端测试（106 项）」与「前端测试（82 项）」中的数字改成 Step 3/4 实际输出值。如果数量未变化，保持原值。

- [ ] **Step 6: 本机真实服务手动冒烟（有 MySQL/Redis/MinIO 时执行）**

Run（两个终端）：

```bash
cd backend && ../.venv/bin/python run.py
cd frontend && npm start
```

浏览器登录管理员 → 课程管理 → 章节管理 → 上传一个 >5MiB 的 MP4 → 保存 → 学生端播放。
Expected: 上传成功并返回 MinIO URL，视频可播放。若无本地服务，记录「手动冒烟跳过」并在交付说明中注明。

- [ ] **Step 7: 提交**

```bash
git add README.md docs/docs/design/09-文件上传模块.md
git commit -m "docs: document chunked file upload

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```
