# 分片文件上传设计

- 日期：2026-12-06
- 状态：待评审
- 涉及模块：文件上传后端（`backend/app/api/files.py`、`backend/app/storage.py`）与前端（`frontend/src/app/core/file.service.ts`）

## 1. 背景与目标

章节视频最大 1GB，当前 `POST /api/file` 一次性经后端中转上传：浏览器与后端都要整包处理，网络抖动会导致整包重传。改为通用文件分片上传。

目标：

1. 新增三个**通用文件**接口（命名不出现 video）：初始化、上传分片、合并。
2. 前端 `FileService.upload()` 对外签名不变，按文件大小自动选择通道：
   - `file.size <= 5 MiB`：走原 `POST /api/file`（一次请求，适用于封面/头像/小视频）；
   - `file.size > 5 MiB`：走「初始化 → 逐片上传 → 合并」三段式（适用于章节视频）。
3. 课程封面、用户头像、章节视频三个调用页面**不做修改**。
4. 保留原 `POST /api/file` 作为小文件通道。
5. 合并后对象 URL 与现有规则一致：`{MINIO_PUBLIC_URL}/{bucket}/{yyyy}/{MM}/{dd}/{32位uuid}{原始文件名}`；学生端播放链路不变。

成功标准：上传一个 >5MiB 的 MP4，前端依次调用 init、chunk（多次）、merge，MinIO 中得到完整可播放对象，接口返回的 URL 可直接放入章节表单。

## 2. 非目标（anti-goals）

- **不做断点续传**：页面刷新/关闭后不能查询已上传分片并继续；重新上传从 init 开始。
- **不做并行分片上传、进度条、暂停/取消**。分片串行上传，接口返回成功即可。
- **不主动清理** Redis 会话过期后残留在 MinIO 的未完成多段上传（后续可加定时清理任务）。
- **不做客户端直传 MinIO**（预签名 URL）；分片仍经后端中转。
- 不改动现有鉴权模型：仍为管理员（role=1）/教师（role=2）可用。
- 不把文件内容或分片信息落库；业务表仍只存 URL 与元信息。

## 3. 现状

- 后端 `POST /api/file` → `Storage.store(file)` → `MinioStorage.put_object`，返回 URL。
- `Storage` 抽象只有 `ensure_bucket` / `store` / `store_bytes`；测试用 `tests/fakes.py` 的 `FakeStorage`。
- 前端 `FileService.upload(file)` 直接 `POST /api/file`（FormData），返回 URL。
- 调用点：`pages/admin/courses/courses.ts`（封面）、`pages/admin/users/users.ts`（头像）、`pages/admin/videos/videos.ts`（章节视频）。三处都通过 `NzUploadXHRArgs.nzCustomRequest` 调用 `fileService.upload(file)`。
- 现有上限 `MAX_CONTENT_LENGTH=1GB`，扩展名白名单 `jpg/jpeg/png/gif/webp/mp4`。
- Redis 已用于验证码与登录 Token；测试使用 `fakeredis`。

## 4. 方案对比

### 4.1 方案 A：MinIO 原生多段上传（选用）

- init 调用 MinIO 的 CreateMultipartUpload 得到 `uploadId`；
- 每片调用 UploadPart；
- merge 先用 ListParts 校验分片齐全，再 CompleteMultipartUpload，由 MinIO 服务端合并。
- 优点：无临时对象、合并零拷贝、失败分片可单独重传、内存占用恒定。
- 缺点：`Storage` 抽象需扩展；`FakeStorage` 需模拟多段上传；分片需 ≥5MiB（最后一片除外，S3/MinIO 约束）。
- 实现注意：当前 minio-py 7.2.20 未公开多段上传原语，`put_object` 内部使用 `_create_multipart_upload` / `_upload_part` / `_list_parts` / `_complete_multipart_upload`。本设计把这些私有调用全部封装在 `MinioStorage` 内（与 SDK 现有内部用法一致）；若未来 SDK 变更，只需改这一个类。

### 4.2 方案 B：临时分片对象 + 后端拼接（未选用）

每片先存为临时对象，merge 时按序读取拼接为最终对象并删除临时对象。
优点：与存储后端无关。缺点：1GB 文件要额外读写一遍，合并慢、临时占双倍存储、异常时残留垃圾对象。

### 4.3 方案 C：前端直传 MinIO 预签名 URL（未选用）

后端只签发预签名 URL，浏览器直传分片。优点：不占后端带宽。缺点：需要 MinIO 对浏览器可达并配置 CORS，偏离「前端调第二个接口上传分片」的需求，部署复杂度高。

**结论：采用方案 A。**

## 5. 接口契约

三个接口统一鉴权：`roles_required(1, 2)`；未登录 401，学生 403。响应遵循项目通用信封 `{code, message, data}`。

### 5.1 POST /api/file/upload/init — 初始化分片上传

请求（JSON，遵循项目 `{data:{...}}` 约定）：

```json
{ "data": { "fileName": "lesson.mp4", "size": 11534336 } }
```

- `fileName`：原始文件名（后端做与单传一致的清洗与扩展名白名单校验）。
- `size`：文件总字节数（前端 `file.size`）。

处理：

1. 校验 `fileName` 非空、扩展名在白名单 `jpg/jpeg/png/gif/webp/mp4` 内，否则 400「不支持的文件类型」。
2. 校验 `size` 为 >0 的整数，否则 400「Failed to store empty file.」。
3. `size > MAX_CONTENT_LENGTH` → 413「文件过大」。
4. `chunkSize = max(5 MiB, UPLOAD_CHUNK_SIZE)`；`totalChunks = ceil(size / chunkSize)`；`totalChunks > 10000` → 413「文件过大」（S3 上限）。
5. `key = build_object_key(fileName)`（沿用日期目录 + uuid 规则）。
6. `contentType = mimetypes.guess_type(fileName)[0] or "application/octet-stream"`（不信任前端传入的 content type）。
7. `uploadId = Storage.create_multipart(key, contentType)`。
8. Redis 写入会话：`file:upload:{uploadId}`，TTL `UPLOAD_SESSION_TTL_SECONDS`（默认 86400 秒），值为 JSON：

```json
{
  "key": "2026/12/06/<uuid>lesson.mp4",
  "fileName": "lesson.mp4",
  "size": 11534336,
  "chunkSize": 5242880,
  "totalChunks": 3,
  "contentType": "video/mp4",
  "userId": 1
}
```

响应 `data`：

```json
{
  "uploadId": "<minio-upload-id>",
  "key": "2026/12/06/<uuid>lesson.mp4",
  "chunkSize": 5242880,
  "totalChunks": 3
}
```

### 5.2 POST /api/file/upload/chunk — 上传一个分片

请求：`multipart/form-data`

| 字段 | 说明 |
|---|---|
| `uploadId` | init 返回的上传会话 ID |
| `partNumber` | 分片序号，从 1 开始，最大 `totalChunks` |
| `file` | 该分片的二进制内容（Blob slice） |

处理：

1. 读取 Redis 会话；不存在 → 400「上传会话不存在或已过期」。
2. 会话 `userId` 与当前用户不一致 → 403「无权限」。
3. `partNumber` 非整数或不在 `1..totalChunks` → 400「分片序号不合法」。
4. 分片内容为空，或长度不等于期望值 → 400「分片大小不正确」。期望长度：
   - 非最后一片：`chunkSize`；
   - 最后一片：`size - chunkSize * (totalChunks - 1)`。
5. `etag = Storage.upload_part(key, uploadId, partNumber, data)`。
6. 同一 `partNumber` 重复上传视为覆盖（S3 语义），允许重试。

响应 `data`：

```json
{ "partNumber": 1, "etag": "<etag>" }
```

### 5.3 POST /api/file/upload/merge — 合并分片

请求：

```json
{ "data": { "uploadId": "<minio-upload-id>" } }
```

处理：

1. 读取会话；不存在 → 400「上传会话不存在或已过期」。
2. 会话 `userId` 与当前用户不一致 → 403「无权限」。
3. `parts = Storage.list_parts(key, uploadId)`。
4. 校验分片序号集合恰好为 `1..totalChunks`；有缺失 → 400「分片不完整」（保留会话，允许补传后重试）。
5. `url = Storage.complete_multipart(key, uploadId, parts)`，由 MinIO 合并。
6. 删除 Redis 会话。
7. 返回 `data` 为最终文件 URL（字符串），与原 `POST /api/file` 一致。

失败时不清除会话（complete 异常可重试）；merge 成功后再调用会得到「会话不存在」（非幂等，非目标）。

### 5.4 POST /api/file — 原单次上传（保留）

行为不变，作为 ≤5MiB 小文件通道；`FileService.upload()` 自动选择。

## 6. 后端设计

### 6.1 storage.py

新增分片数据载体与 `Storage` 抽象方法：

```python
@dataclass
class UploadedPart:
    part_number: int
    etag: str
    size: int

class Storage(ABC):
    ...
    def create_multipart(self, key: str, content_type: str) -> str: ...
    def upload_part(self, key: str, upload_id: str, part_number: int, data: bytes) -> str: ...
    def list_parts(self, key: str, upload_id: str) -> list[UploadedPart]: ...
    def complete_multipart(self, key: str, upload_id: str, parts: list[UploadedPart]) -> str: ...
```

`MinioStorage`：

- `create_multipart`：`self.client._create_multipart_upload(self.bucket, key, {"Content-Type": content_type})`；
- `upload_part`：`self.client._upload_part(self.bucket, key, data, None, upload_id, part_number)`；
- `list_parts`：`self.client._list_parts(self.bucket, key, upload_id, max_parts=10000)`，将结果转换为 `UploadedPart`；
- `complete_multipart`：`self.client._complete_multipart_upload(self.bucket, key, upload_id, [Part(...), ...])`，返回 `self._url(key)`。

`FakeStorage`（`tests/fakes.py`）：

- 内存字典 `multipart_uploads: upload_id -> {key, content_type, parts: {part_number: bytes}}`；
- `upload_part` 保存字节并返回 md5 作为 etag；
- `list_parts` 按序号返回；
- `complete_multipart` 按序号拼接字节，记录 `last_key` / `stored_bytes[key]`，返回 `{base_url}/{key}`，供测试断言最终内容。

### 6.2 api/files.py

新增三个路由处理器；init/merge 使用 `request_data()` 读取 JSON；chunk 使用 `request.form` / `request.files`。会话读写封装为小函数（例如 `_save_session` / `_load_session` / `_session_key`），避免三个 handler 重复。

### 6.3 config.py 与 .env.example

新增：

- `UPLOAD_CHUNK_SIZE`（默认 `5 * 1024 * 1024`；实现时下限钳制为 5MiB）
- `UPLOAD_SESSION_TTL_SECONDS`（默认 `86400`）

`.env.example` 同步补充。

## 7. 前端设计

`file.service.ts`：

- 常量 `SIMPLE_UPLOAD_LIMIT = 5 * 1024 * 1024`。
- 接口 `UploadSession { uploadId; key; chunkSize; totalChunks }`。
- `upload(file: File): Observable<string>`：
  1. `file.size <= SIMPLE_UPLOAD_LIMIT` → 现有 `uploadSimple`（FormData POST `/api/file`）。
  2. 否则 `initUpload(file)` → 按 `totalChunks` 串行 `uploadChunk`（`file.slice(start, end)`，`start = (n-1)*chunkSize`，`end = min(start+chunkSize, file.size)`）→ `mergeUpload(uploadId)`。
- init / merge 通过 `ApiService.post` 走项目 `{data:{...}}` 约定；chunk 直接 `HttpClient` POST FormData（不手动设置 Content-Type）。
- 任一分片失败即终止整个 Observable（不自动重试、不合并）。
- 页面无需改动：`courses.ts` / `users.ts` / `videos.ts` 继续调用 `fileService.upload(file)`。

## 8. 异常与边界

| 场景 | 行为 |
|---|---|
| init 文件名为空/不支持扩展名 | 400 |
| init size 为 0/非整数 | 400 |
| init size 超过 `MAX_CONTENT_LENGTH` | 413「文件过大」 |
| chunk 会话不存在/已过期 | 400「上传会话不存在或已过期」 |
| chunk 会话不属于当前用户 | 403 |
| chunk partNumber 越界 | 400「分片序号不合法」 |
| chunk 长度不符 | 400「分片大小不正确」 |
| merge 分片缺失 | 400「分片不完整」，会话保留 |
| merge 成功 | 返回 URL，删除会话 |
| 重复 merge | 400（会话已删除，非幂等） |
| 过期会话 | Redis TTL 失效；MinIO 未完成多段上传残留（非目标，后续清理） |

## 9. 测试计划

后端 `tests/test_files.py`（保留现有单传用例）：

1. init：未登录 401、学生 403；空文件名/非法扩展名/空 size 400；超大 size 413。
2. init：返回正确的 `chunkSize/totalChunks/key/uploadId`（如 size = 5MiB + 1 → 2 片）。
3. 完整链路：init → 上传 2 片 → merge；断言 FakeStorage 中最终字节等于原始拼接、URL 规则正确、Redis 会话被删除。
4. chunk：未知 uploadId 400；partNumber=0 / totalChunks+1 400；长度错误 400；重复上传同一片允许。
5. merge：缺片 400 且会话保留（补传后可 merge 成功）；未知 uploadId 400。
6. 会话归属：其他用户（教师 A / 教师 B）不能操作对方 uploadId（如可行，用两个教师账号验证）。

前端 `src/tests/app/core/file.service.spec.ts`：

1. 小文件（≤5MiB）仍只发一个 `POST /api/file`（现有用例保留）。
2. 大文件（>5MiB）：先 `POST /api/file/upload/init`，再按 init 返回的 `chunkSize/totalChunks` 发 N 个 `POST /api/file/upload/chunk`（校验 `uploadId`、`partNumber`、切片大小/内容），最后 `POST /api/file/upload/merge`，返回 URL。
3. init 失败不发 chunk；某片失败不调用 merge。
4. 现有三个页面 spec 不需要改动（`FileService.upload` 签名不变）。

## 10. 文档更新

- `README.md`：上传说明补充分片接口与自动选择规则；完成后更新测试数量。
- `docs/docs/design/09-文件上传模块.md`：补充分片上传流程、三个接口契约与边界。

## 11. 留给构建者的决定

- Redis 会话读写的具体函数拆分与命名。
- 前端串行分片循环的实现方式（建议 `from(partNumbers).pipe(concatMap(...))`）。
- 错误文案可微调，但状态码保持本设计约定。
- `FakeStorage` 内部数据结构细节。
- 是否在 `Storage` 中额外提供 `abort_multipart`（本设计不需要；如实现成本极低可作为未来清理的钩子，但不加接口）。
