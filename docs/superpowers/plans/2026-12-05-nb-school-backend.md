# nb_school 后端迁移（Flask + SQLAlchemy + MinIO）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用 Flask 实现 wisdom 教育平台全部后端接口（11 模块、37 接口），以 MySQL + Redis + MinIO 为基础设施，并通过 pytest 全量验证。

**Architecture:** 应用工厂 + 按模块拆分的 Flask 蓝图 + service 层；SQLAlchemy 2.0 声明式模型对应原系统 8 张表；JWT + Redis token 副本实现可注销会话；MinIO 服务端中转上传。业务响应统一 `{code,message,data}`，HTTP 状态与 code 一致，时间返回毫秒。

**Tech Stack:** Python 3.15（现有 `.venv`）、Flask 3.1、SQLAlchemy 2.0、PyMySQL、Redis、PyJWT、Pillow、MinIO SDK、pytest、fakeredis。

**Spec:** `docs/superpowers/specs/2026-12-05-wisdom-migration-design.md`
功能契约：`docs/docs/design/00-系统总览与通用设计.md` 及 `01~10` 模块文档。

## Global Constraints

- Python 命令一律用仓库根 `.venv/bin/python` / `.venv/bin/pip`；后端命令在 `backend/` 下执行。
- API 基址 `/api`（不是原系统的 `/api/wisdom`）。
- 请求体包装 `{"data": {...}}`；响应 `{"code": int, "message": str, "data": any}`；HTTP 状态 = `code`。
- 业务错误码：200 成功、400 校验/登录失败、401 未登录/失效、403 无权限、404 不存在、413 过大、500 未预期。
- 时间字段返回毫秒时间戳；DateTime 存 UTC；`None -> null`。
- 分页字段：`total,list,pageNum,pageSize,size,pages,hasNextPage,hasPreviousPage,isFirstPage,isLastPage`；空数据返回空分页对象。
- JWT HS256，claims `email`、`userId`（字符串）、`iat`、`exp`；有效期 604800 秒；Redis key `TOKEN_{email}`。
- 验证码 5 位字母数字、JPEG dataURL、Redis key `captcha:{randomCode}`、TTL 300 秒、校验后删除、忽略大小写；响应不含明文 `code`。
- 密码使用 Werkzeug 强哈希；种子账号密码统一 `admin123`。
- MinIO 桶 `nb-school`，匿名只读 `s3:GetObject`；对象键 `{yyyy}/{MM}/{dd}/{32位uuid}{basename 截断100字符}`；返回 `{MINIO_PUBLIC_URL}/{bucket}/{key}`；上传上限 1073741824 字节；扩展名白名单 `jpg,jpeg,png,gif,webp,mp4`。
- 8 张表名固定：`sys_user, sys_menu, edu_subject, edu_course, edu_video, edu_comment, edu_thumb_up, edu_collect`。
- 教师隔离：课程/章节的读、写、删都校验 `teacher_id` 归属；跨教师操作 403。
- 管理看板统计接口仅管理员；`/menu/listAllMenu` 管理员/教师；教师菜单仅内容管理。
- 公开接口可选登录：坏 token 按匿名处理；未登录 `queryCollect=true` 返回空分页。
- 测试必须离线：SQLite（`sqlite://` + `StaticPool`）、`fakeredis`、`FakeStorage`，不得访问真实 MySQL/Redis/MinIO。
- 每次提交消息末尾加 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。

## Review Focus

1. **验证码重放/大小写/缺失**：验证码使用一次即失效，错误大小写应通过，缺失或过期 `randomCode` 必须 400 且不泄露信息。→ Task 3 测试 `test_captcha_is_one_time`、`test_login_captcha_case_insensitive`、`test_login_missing_captcha_fails`。
2. **教师跨归属操作**：教师用猜到的课程/章节 id 读写删他人资源必须 403，不能静默成功或越权写入。→ Task 7/10 测试 `test_teacher_cannot_edit_other_course`、`test_teacher_cannot_touch_other_video`。
3. **公开接口坏 token**：学生端公开课程页携带过期/伪造 token 时仍应匿名成功，`queryCollect=true` 未登录返回空分页而不是 401。→ Task 9 测试 `test_public_course_endpoints_ignore_bad_token`、`test_query_collect_anonymous_returns_empty_page`。
4. **并发首次点赞/收藏**：同一用户重复操作只能存在一行记录，不得因唯一约束冲突返回 500。→ Task 8 测试 `test_collect_toggle_keeps_single_row`、Task 12 测试 `test_thumb_toggle_keeps_single_row`。
5. **超大/空/恶意文件名上传**：空文件 400、超限 413 且响应仍是标准包装、文件名含路径分隔符时不得逃逸到对象键目录之外。→ Task 4 测试 `test_empty_upload_rejected`、`test_oversize_upload_returns_413_envelope`、`test_upload_sanitizes_filename`。

---

### Task 1: 基础设施（配置、数据库会话、响应包装、错误处理、测试夹具）

**Files:**
- Modify: `backend/requirements.txt`
- Create: `backend/app/config.py`（覆盖现有两行文件）
- Create: `backend/app/db.py`
- Create: `backend/app/responses.py`
- Modify: `backend/app/__init__.py`
- Modify: `backend/app/api/__init__.py`
- Delete: `backend/app/api/hello.py`、`backend/tests/test_hello.py`
- Create: `backend/tests/conftest.py`
- Create: `backend/tests/test_foundations.py`
- Create: `backend/.env.example`
- Modify: `.gitignore`（追加 `.env`、`backend/*.sqlite3`）

**Interfaces:**
- Produces:
  - `create_app(test_config: dict | None = None) -> Flask`
  - `get_session() -> sqlalchemy.orm.Session`（基于 `g`，teardown 关闭）
  - `paginate(session, stmt, page_num: int | None, page_size: int | None) -> tuple[int, list]`
  - `ok(data=None, message="success") -> tuple[Response, int]`
  - `fail(code: int, message: str) -> tuple[Response, int]`
  - `page_payload(total: int, items: list, page_num: int | None, page_size: int | None) -> dict`
  - `to_millis(dt: datetime | None) -> int | None`
  - `request_data() -> dict`（取 `body["data"]`，非法时 `BusinessError(400, "请求数据格式错误")`）
  - `class BusinessError(Exception)`，属性 `code`、`message`
  - App extensions：`app.extensions["db_engine"]`、`["db_session_factory"]`

- [ ] **Step 1: 写 `backend/requirements.txt` 并安装**

内容（仅下限，安装取稳定版）：

```
Flask>=3.1.1
SQLAlchemy>=2.0
PyMySQL>=1.1
cryptography>=42
redis>=5.0
PyJWT>=2.8
Pillow>=11
minio>=7.2
python-dotenv>=1.0
pytest>=8.0
fakeredis>=2.23
```

Run: `.venv/bin/pip install -r backend/requirements.txt`
Expected: 安装成功；`.venv/bin/python -c "import flask, sqlalchemy, redis, jwt, PIL, minio, fakeredis"` 无报错。

- [ ] **Step 2: 写失败测试 `backend/tests/test_foundations.py`**

```python
import datetime as dt

import pytest

from app.responses import BusinessError, page_payload, to_millis


def test_to_millis_none_and_utc():
    assert to_millis(None) is None
    naive = dt.datetime(2022, 3, 1, 12, 0, 0)
    assert to_millis(naive) == int(naive.replace(tzinfo=dt.timezone.utc).timestamp() * 1000)


def test_page_payload_fields():
    p = page_payload(total=25, items=[1, 2], page_num=2, page_size=10)
    assert (p["total"], p["pageNum"], p["pageSize"], p["size"], p["pages"]) == (25, 2, 10, 2, 3)
    assert p["hasNextPage"] is False and p["hasPreviousPage"] is True
    assert p["isFirstPage"] is False and p["isLastPage"] is False


def test_business_error_envelope(client):
    resp = client.get("/api/__test/boom")
    assert resp.status_code == 400
    assert resp.get_json() == {"code": 400, "message": "坏请求", "data": None}


def test_unknown_route_envelope(client):
    resp = client.get("/api/does-not-exist")
    assert resp.status_code == 404
    assert resp.get_json() == {"code": 404, "message": "接口不存在", "data": None}


def test_request_data_rejects_missing_wrapper(client):
    resp = client.post("/api/__test/echo", json={"notData": 1})
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "请求数据格式错误"
```

- [ ] **Step 3: 写 `backend/tests/conftest.py`（SQLite + 测试路由）**

要点：
- `app` fixture：`create_app({"TESTING": True, "SQLALCHEMY_DATABASE_URI": "sqlite://", "SQLALCHEMY_ENGINE_OPTIONS": {"poolclass": StaticPool, "connect_args": {"check_same_thread": False}}})`；注册测试路由 `GET /api/__test/boom`（raise `BusinessError(400, "坏请求")`）与 `POST /api/__test/echo`（`return ok(request_data())`）。**Task 1 尚无模型，不建表**；Task 2 模型完成后在 fixture 中追加 `Base.metadata.create_all(app.extensions["db_engine"])`。
- `client` fixture：`app.test_client()`。
- `session` fixture：在 app context 内 `get_session()`，测试结束后 rollback/remove。
- **此任务尚无模型/Redis**；`users`、`redis_client`、`auth headers` fixture 在 Task 3 追加。

- [ ] **Step 4: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_foundations.py -v`
Expected: FAIL（`ModuleNotFoundError: app.responses` / fixture 不存在）

- [ ] **Step 5: 实现 `app/config.py` 与 `.env.example`**

`.env.example` 按 `Config` 的环境变量名列出全部键与本地开发默认值（不含远端/生产密钥），并注明「仅本地开发，生产必须覆盖」。`app/config.py` 顶部调用 `load_dotenv()`（python-dotenv），让 `.env` 覆盖默认值，再读取 `os.environ`。

```python
class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-me")
    MYSQL_HOST = os.environ.get("MYSQL_HOST", "127.0.0.1")
    MYSQL_PORT = int(os.environ.get("MYSQL_PORT", "3306"))
    MYSQL_USER = os.environ.get("MYSQL_USER", "root")
    MYSQL_PASSWORD = os.environ.get("MYSQL_PASSWORD", "Asd5421@")
    MYSQL_DATABASE = os.environ.get("MYSQL_DATABASE", "nb_school")
    SQLALCHEMY_DATABASE_URI = ...  # mysql+pymysql://...，密码用 urllib.parse.quote_plus
    REDIS_URL = os.environ.get("REDIS_URL", "redis://127.0.0.1:6379/0")
    JWT_SECRET = os.environ.get("JWT_SECRET", "dev-jwt-secret-change-me")
    JWT_EXPIRE_SECONDS = int(os.environ.get("JWT_EXPIRE_SECONDS", "604800"))
    CAPTCHA_TTL_SECONDS = int(os.environ.get("CAPTCHA_TTL_SECONDS", "300"))
    MINIO_ENDPOINT = os.environ.get("MINIO_ENDPOINT", "127.0.0.1:9000")
    MINIO_ACCESS_KEY = os.environ.get("MINIO_ACCESS_KEY", "minioadmin")
    MINIO_SECRET_KEY = os.environ.get("MINIO_SECRET_KEY", "OpsXlab@2024")
    MINIO_BUCKET = os.environ.get("MINIO_BUCKET", "nb-school")
    MINIO_SECURE = os.environ.get("MINIO_SECURE", "false").lower() == "true"
    MINIO_PUBLIC_URL = os.environ.get("MINIO_PUBLIC_URL", "http://127.0.0.1:9000")
    MAX_CONTENT_LENGTH = int(os.environ.get("MAX_CONTENT_LENGTH", str(1024 * 1024 * 1024)))
```

- [ ] **Step 6: 实现 `app/db.py`**

- `Base(DeclarativeBase)` 从 `app.models` 导入会循环；改为 `app/models.py` 定义 Base，`db.py` 晚绑定导入（Task 2 建模型后补 `from app import models` 或 `Base.metadata`）。本任务 `db.py` 只提供 `init_engine(app)`、`get_session()`、`paginate()`；`create_app` 中不调用 `Base.metadata.create_all`（生产由 `manage.py` 建表，测试由 conftest 建表）。
- SQLite URL 用 `StaticPool`；MySQL 用默认池 + `pool_pre_ping=True`。
- `paginate`：`total = session.scalar(select(func.count()).select_from(stmt.subquery()))`；分页参数均 >0 时 `offset/limit`，否则全量。

- [ ] **Step 7: 实现 `app/responses.py`**

- `to_millis`：naive datetime 视为 UTC；aware 直接 `timestamp()`；乘 1000 取整。
- `page_payload`：无分页参数时 `page_num=1`、`page_size=total or 10`；`pages=ceil(total/page_size)`；`size=len(items)`。
- `ok/fail` 返回 `jsonify(...), code`。
- `BusinessError(code, message)`。

- [ ] **Step 8: 实现 `app/__init__.py`**

`create_app(test_config=None)`：加载 `Config`、合并 `test_config`、`init_engine(app)`、注册 `api_bp`、注册错误处理器（`BusinessError`、413、404、`Exception`）。`Exception` 处理器 `app.logger.exception` 后返回 500 `系统异常`；`TESTING` 时不吞异常（`raise`）以便测试定位？——保留吞异常，测试断言响应；调试日志足够。

- [ ] **Step 9: 实现 `app/api/__init__.py`**

`api_bp = Blueprint("api", __name__, url_prefix="/api")`；删除 hello import。

- [ ] **Step 10: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_foundations.py -v`
Expected: PASS（6 passed）

- [ ] **Step 11: 提交**

```bash
git add .gitignore backend/
git commit -m "feat(backend): add Flask foundation with config, db session, responses and errors

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 2: 8 张表模型与建库命令

**Files:**
- Create: `backend/app/models.py`
- Create: `backend/manage.py`
- Create: `backend/tests/test_models.py`
- Modify: `backend/tests/conftest.py`（`app` fixture 中 `create_all`）

**Interfaces:**
- Produces:
  - `Base`（DeclarativeBase）、`utcnow() -> datetime`（naive UTC）
  - 模型：`User, SysMenu, Subject, Course, Video, Comment, ThumbUp, Collect`
  - `manage.py` 命令 `python manage.py init-db`（创建 MySQL 库 + `Base.metadata.create_all`）
  - `ensure_database(app) -> None`（SQLite 时 no-op）、`init_schema(app) -> None`

- [ ] **Step 1: 写失败测试 `backend/tests/test_models.py`**

```python
import pytest
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError

from app.models import Base, Collect, ThumbUp, User, utcnow


def test_all_tables_created(app):
    names = set(inspect(app.extensions["db_engine"]).get_table_names())
    assert {"sys_user", "sys_menu", "edu_subject", "edu_course",
            "edu_video", "edu_comment", "edu_thumb_up", "edu_collect"} <= names


def test_user_email_unique(session):
    session.add(User(name="a", email="a@x.com", pass_word="h", role=3, gender=True,
                     phone_no="1", disable=False, deleted=False,
                     register_date=utcnow(), create_date=utcnow()))
    session.commit()
    session.add(User(name="b", email="a@x.com", pass_word="h", role=3, gender=True,
                     phone_no="2", disable=False, deleted=False,
                     register_date=utcnow(), create_date=utcnow()))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()


def test_thumb_unique_tuple(session):
    # 插入同一 (user_id,business_type,business_id) 两次应触发 IntegrityError
    ...


def test_collect_unique_tuple(session):
    ...
```

（完成 `test_thumb_unique_tuple` / `test_collect_unique_tuple` 的具体插入与断言。）

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_models.py -v`
Expected: FAIL（`ModuleNotFoundError: app.models`）

- [ ] **Step 3: 实现 `app/models.py`**

按设计文档 §6.4 建 8 个模型。字段与长度：

- 通用：`id` 用 `BigInteger().with_variant(Integer, "sqlite")` 主键自增；`deleted` Boolean `nullable=False, default=False`；`create_date` DateTime `nullable=False, default=utcnow`；`update_date` DateTime nullable；`create_user_id`、`update_user_id` BigInteger nullable。
- `User`（`sys_user`）：name String(64) nullable=False；email String(128) unique nullable=False；pass_word String(255) nullable=False；role Integer nullable=False；gender Boolean；phone_no String(32) nullable=False；avatar String(1024)；register_date DateTime nullable=False；last_login_date DateTime；disable Boolean default=False；deleted；审计。
- `SysMenu`（`sys_menu`）：parent_id BigInteger nullable=False；layer Integer nullable=False；title String(64)；path String(255)；icon String(255)；disable Boolean nullable=False default=False；deleted；审计。
- `Subject`（`edu_subject`）：parent_id BigInteger nullable=False（-1 顶级）；title String(64)；sort Integer；deleted；审计。
- `Course`（`edu_course`）：teacher_id、subject_id、subject_parent_id BigInteger；title String(128) nullable=False；price BigInteger；lesson_num Integer；cover String(1024)；view_count BigInteger default=0；status Integer default=2；deleted；审计。
- `Video`（`edu_video`）：course_id BigInteger；title String(128)；video_source String(1024)；video_original_name String(255)；sort Integer；praise_count BigInteger；play_count BigInteger；duration Numeric(10,2)；status Integer；size BigInteger；deleted；审计。
- `Comment`（`edu_comment`）：course_id、user_id BigInteger；comment Text；deleted；审计。
- `ThumbUp`（`edu_thumb_up`）：user_id、business_id BigInteger；business_type Integer；thumb_up Boolean default=False；deleted；审计；`UniqueConstraint("user_id","business_type","business_id", name="uq_thumb_user_business")`。
- `Collect`（`edu_collect`）：course_id、user_id BigInteger；is_collect Boolean default=False；deleted；审计；`UniqueConstraint("user_id","course_id", name="uq_collect_user_course")`。
- 索引：`Course.teacher_id`、`Course.subject_id`、`Course.status`、`Video.course_id`、`Comment.course_id`、`Subject.parent_id`。

- [ ] **Step 4: 实现 `manage.py`**

```python
def ensure_database(app):  # make_url; mysql 时 CREATE DATABASE IF NOT EXISTS `db` CHARACTER SET utf8mb4
def init_schema(app):      # Base.metadata.create_all(app.extensions["db_engine"])
# if __name__ == "__main__": argparse 子命令 init-db → ensure_database + init_schema
```

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_models.py -v`
Expected: PASS（4 passed）

- [ ] **Step 6: 提交**

```bash
git add backend/app/models.py backend/manage.py backend/tests/test_models.py
git commit -m "feat(backend): add eight SQLAlchemy models and init-db command

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 3: 认证（验证码、JWT、登录/登出/注册、权限装饰器）

**Files:**
- Create: `backend/app/captcha.py`
- Create: `backend/app/security.py`
- Create: `backend/app/services/auth_service.py`
- Create: `backend/app/api/auth.py`
- Modify: `backend/app/api/__init__.py`
- Modify: `backend/app/__init__.py`（初始化 Redis 客户端到 `app.extensions["redis"]`）
- Modify: `backend/tests/conftest.py`（fakeredis + users/headers fixtures）
- Create: `backend/tests/test_auth.py`

**Interfaces:**
- Produces:
  - `app.captcha.create_captcha() -> dict` → `{"captchaImg": "data:image/jpeg;base64,...", "randomCode": "..."}`；写入 Redis `captcha:{randomCode}`。
  - `app.security.hash_password(raw: str) -> str`、`verify_password(raw: str, hashed: str) -> bool`
  - `app.security.generate_token(user: User) -> str`、`revoke_token(email: str) -> None`
  - `app.security.login_required(fn)`、`roles_required(*roles: int)`、`optional_login(fn)`
  - `app.security.current_user() -> User | None`
  - `app.services.auth_service.login(email: str, password: str, random_code: str, code: str) -> str`
  - `app.services.auth_service.sign_in(data: dict) -> None`
  - `app.services.auth_service.logout(email: str) -> None`
  - 测试 fixtures：`redis_client`、`users`（dict: admin/teacher/student）、`admin_headers`、`teacher_headers`、`student_headers`、`login_as(client, redis_client, email, password="pass1234") -> dict`

- [ ] **Step 1: 写失败测试 `backend/tests/test_auth.py`**

覆盖（测试名与关键断言）：

```python
def test_captcha_returns_image_and_caches_code(client, redis_client):
    data = client.get("/api/captcha").get_json()["data"]
    assert data["captchaImg"].startswith("data:image/jpeg;base64,")
    assert "code" not in data
    assert redis_client.get(f"captcha:{data['randomCode']}") is not None


def test_login_success_and_token_cached(client, redis_client, users):
    token = login_as(client, redis_client, "admin@test.com")["token"]
    assert redis_client.get("TOKEN_admin@test.com") == token
    # /user/unauthorized 在 Task 3 已实现且要求登录；/user/detail 要到 Task 5
    assert client.get("/api/user/unauthorized", headers={"Authorization": token}).status_code == 200


def test_login_wrong_captcha_400(client, redis_client, users): ...
def test_login_captcha_case_insensitive(client, redis_client, users): ...
def test_captcha_is_one_time(client, redis_client, users): ...  # 第二次用同一 randomCode 返回 400
def test_login_missing_captcha_fails(client, users): ...
def test_login_wrong_password_400(client, redis_client, users): ...
def test_disabled_user_cannot_login(client, redis_client, session, users): ...
def test_sign_in_creates_student(client, redis_client):
    # 先 GET /api/captcha，再从 redis 读 code；PUT /api/user/signIn 带 randomCode/code
    # 断言 200，再查库 role=3、pass_word 非明文
def test_sign_in_duplicate_email_400(client, redis_client, users): ...
def test_sign_in_without_captcha_400(client): ...
def test_logout_invalidates_token(client, redis_client, users):
    # 登录后 POST /api/user/logout；再 GET /api/user/unauthorized 应 401
def test_missing_token_401(client): ...
def test_invalid_token_401(client): ...
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_auth.py -v`
Expected: FAIL（routes/helpers 不存在）

- [ ] **Step 3: 实现 `app/captcha.py`**

- 字符集 `0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ`，随机 5 位。
- `randomCode` 用 `uuid.uuid4().hex`。
- Pillow 生成 120×40 JPEG：白底、随机颜色字符、干扰线/噪点；字体优先 `PIL.ImageFont.truetype` 常见路径，失败用 `ImageFont.load_default(size=28)`。
- `redis.setex(f"captcha:{randomCode}", CAPTCHA_TTL_SECONDS, code)`；返回 dataURL。

- [ ] **Step 4: 实现 `app/security.py`**

- Werkzeug `generate_password_hash(raw)` / `check_password_hash(hashed, raw)`。
- JWT：`jwt.encode({"email": user.email, "userId": str(user.id), "iat": now, "exp": now + seconds}, JWT_SECRET, algorithm="HS256")`；写入 Redis `TOKEN_{email}` setex 同寿命。
- `_authenticate(required: bool)`：读 `Authorization`；缺失 required→401 `用户未登录`；解码失败/缓存不一致/用户不存在/删除/禁用→ required 时 401 `Token认证失败`，optional 时返回 None。
- 装饰器均在调用前设置 `g.current_user`；`roles_required` 在 401 之后判角色，不匹配 `BusinessError(403, "无权限")`。
- 注意：装饰器顺序保证 Flask 路由函数名唯一（`functools.wraps`）。

- [ ] **Step 5: 实现 `app/services/auth_service.py`**

- `login`：取 `captcha:{randomCode}` 并**先删除**；缺失或 `cached.lower() != code.lower()` → `BusinessError(400, "验证码错误")`。
  按 email 查 `deleted=False` 用户；不存在/密码错 → 400 `账号或密码错误`；`disable=True` → 400 `账号已被禁用`；更新 `last_login_date`；签发 token。
- `sign_in`：同样校验验证码；email 唯一（400 `用户已经注册!`）；password 6–12（400 `密码长度需为 6-12 位`）；phoneNo 必填；写入 role=3、disable/deleted=False、register_date/create_date。
- `logout`：`revoke_token(email)`。

- [ ] **Step 6: 实现 `app/api/auth.py`**

路由：
- `GET /captcha` 公开 → `ok(create_captcha())`
- `POST /user/login` 公开 → `ok({"token": auth_service.login(...)})`
- `POST /user/logout` `@login_required` → `auth_service.logout(current_user().email)`；`ok(True)`
- `PUT /user/signIn` 公开 → `auth_service.sign_in(request_data())`；`ok(True)`
- `GET /user/unauthorized` `@login_required` → `ok("unauthorized")`

在 `app/api/__init__.py` 末尾 `from . import auth  # noqa`。

- [ ] **Step 7: 修改 `create_app` 初始化 Redis**

`init_redis(app)`：若 `app.config.get("REDIS_CLIENT")` 存在用它，否则 `redis.Redis.from_url(app.config["REDIS_URL"], decode_responses=True)`，存 `app.extensions["redis"]`。

- [ ] **Step 8: 追加 conftest fixtures**

- `redis_client`：`fakeredis.FakeRedis(decode_responses=True)` 注入 `test_config["REDIS_CLIENT"]`（需在 `create_app` 前构造；调整 `app` fixture 签名）。
- `users`：admin（role=1）、teacher（role=2）、student（role=3），email 分别为 `admin@test.com`、`teacher@test.com`、`student@test.com`，密码 `pass1234`，均 `deleted=False, disable=False`。
- `login_as`：GET captcha → `redis_client.get(f"captcha:{randomCode}")` 取 code → POST login → 返回 `{"token": ...}`。
- `admin_headers` / `teacher_headers` / `student_headers`：`{"Authorization": login_as(...)}`。

- [ ] **Step 9: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_auth.py -v`
Expected: PASS（全部）

- [ ] **Step 10: 提交**

```bash
git add backend/app backend/tests
git commit -m "feat(backend): add captcha, JWT auth, login/logout/signin and role decorators

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 4: MinIO 存储与上传接口

**Files:**
- Create: `backend/app/storage.py`
- Create: `backend/app/api/files.py`
- Modify: `backend/app/api/__init__.py`
- Modify: `backend/app/__init__.py`（初始化 storage）
- Modify: `backend/manage.py`（`init-db` 调用 `ensure_bucket`）
- Modify: `backend/tests/conftest.py`（`FakeStorage` 注入）
- Create: `backend/tests/test_files.py`

**Interfaces:**
- Produces:
  - `class Storage(ABC)`：`ensure_bucket() -> None`、`store(file_storage: FileStorage) -> str`、`store_bytes(data: bytes, key: str, content_type: str) -> str`
  - `class MinioStorage(Storage)`、`class FakeStorage(Storage)`（Fake 放 `backend/tests/fakes.py`，供后续 seed 测试复用）
  - `get_storage() -> Storage`（`app.extensions["storage"]`）
  - `POST /api/file`（role 1/2）→ `ok(url)`
  - 配置键 `STORAGE_OVERRIDE`（测试注入）

- [ ] **Step 1: 写失败测试 `backend/tests/test_files.py`**

```python
def test_upload_requires_login(client):
    resp = client.post("/api/file", data={"file": (io.BytesIO(b"x"), "a.png")},
                       content_type="multipart/form-data")
    assert resp.status_code == 401

def test_student_cannot_upload(client, student_headers):
    resp = client.post("/api/file", data={"file": (io.BytesIO(b"x"), "a.png")},
                       content_type="multipart/form-data", headers=student_headers)
    assert resp.status_code == 403

def test_teacher_upload_returns_minio_url(client, teacher_headers, fake_storage):
    resp = client.post("/api/file", data={"file": (io.BytesIO(b"abc"), "封面.png")},
                       content_type="multipart/form-data", headers=teacher_headers)
    body = resp.get_json()
    assert body["code"] == 200 and body["data"].startswith("http://minio.test/nb-school/")
    assert re.fullmatch(r"\d{4}/\d{2}/\d{2}/[0-9a-f]{32}封面\.png", fake_storage.last_key)

def test_empty_upload_rejected(client, teacher_headers): ...  # 400 message "Failed to store empty file."
def test_invalid_extension_rejected(client, teacher_headers): ...  # .exe → 400
def test_upload_sanitizes_filename(client, teacher_headers, fake_storage):
    # 文件名 "../../evil.png" → key 中 basename 为 "evil.png"，不含 ".."

def test_oversize_upload_returns_413_envelope(client, teacher_headers, app):
    app.config["MAX_CONTENT_LENGTH"] = 2
    resp = client.post(... b"abc" ...)
    assert resp.status_code == 413
    assert resp.get_json() == {"code": 413, "message": "文件过大", "data": None}
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 `app/storage.py`**

- `MinioStorage.__init__` 创建 `Minio(endpoint, access_key, secret_key, secure=...)`。
- `ensure_bucket`：`bucket_exists` 否则 `make_bucket`；`set_bucket_policy` 设置匿名 `s3:GetObject`（资源 `arn:aws:s3:::{bucket}/*`）。
- `store`：
  - 空文件（`file_storage.filename` 为空或流为空）→ `BusinessError(400, "Failed to store empty file.")`。
  - 扩展名不在白名单 → `BusinessError(400, "不支持的文件类型")`。
  - `original = os.path.basename(file.filename).replace("\\", "/").split("/")[-1][:100]`，再用 `uuid.uuid4().hex` 前缀。
  - key = `datetime.now().strftime("%Y/%m/%d") + "/" + uuid + original`。
  - `put_object(bucket, key, file_alike, length=size, content_type=file.mimetype)`；用 `file.stream.seek(0, os.SEEK_END)` 取 size 后 seek(0)，避免整块读内存。
  - 返回 `f"{public_url.rstrip('/')}/{bucket}/{key}"`。
- `store_bytes`：同上但 key 由调用方给，`put_object(bucket, key, BytesIO(data), length=len(data), content_type=...)`，返回 URL。
- `init_storage(app)`：若 `app.config.get("STORAGE_OVERRIDE")` 用它，否则 `MinioStorage(...)`，存 `app.extensions["storage"]`。

- [ ] **Step 4: 实现 `app/api/files.py`**

`POST /file`，`@roles_required(1, 2)`；取 `request.files.get("file")`；缺失/空 → 400；`url = get_storage().store(file)`；`ok(url)`。

- [ ] **Step 5: 接线 app / manage / conftest**

- `create_app` 调 `init_storage(app)`。
- `manage.py init-db` 在 `init_schema` 后调 `get_storage().ensure_bucket()`。
- conftest：`FakeStorage`（记录 `last_key`，返回 `http://minio.test/nb-school/{key}`；`store_bytes` 同样记录）注入 `test_config["STORAGE_OVERRIDE"]`；`fake_storage` fixture 返回它。
- 413 handler：`@app.errorhandler(413)` → `fail(413, "文件过大")`。

- [ ] **Step 6: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_files.py -v`
Expected: PASS

- [ ] **Step 7: 提交**

```bash
git add backend/
git commit -m "feat(backend): add MinIO storage and authenticated file upload endpoint

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 5: 用户模块

**Files:**
- Create: `backend/app/dto.py`（本任务只加 `user_dto`）
- Create: `backend/app/services/user_service.py`
- Create: `backend/app/api/users.py`
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_users.py`

**Interfaces:**
- Produces:
  - `app.dto.user_dto(user: User) -> dict`，字段 `id,name,email,gender,role,phoneNo,disable,avatar,registerDate,lastLoginDate,updateDate`（时间为毫秒，无密码）
  - `user_service.list_users(name, email, page_num, size) -> dict`（分页对象）
  - `user_service.add_user(data) -> None`、`update_user(data) -> None`、`change_password(user, current_pass, password) -> None`
  - `user_service.teacher_options(current_user) -> list[dict]`
  - `user_service.growth() -> dict`（`{"times": [...], "series": [...]}`）

- [ ] **Step 1: 写失败测试 `backend/tests/test_users.py`**

覆盖：
- `test_detail_returns_current_user_without_password`（admin_headers；`"pass_word" not in data`、`"passWord" not in data`）
- `test_list_requires_admin`（teacher/student → 403）
- `test_list_filters_and_paginates`（name/email 模糊；`pageNum=1,size=2`；断言 total/list/pageSize）
- `test_add_user_and_login`（admin 新增 role=2，密码 6–12；用新账号登录成功）
- `test_add_duplicate_email_400`
- `test_update_user_keeps_email_and_changes_role_disable`（提交新 email 被忽略；role/disable 生效）
- `test_change_password_wrong_old_400`
- `test_change_password_other_user_forbidden`（传 userId != self → 400）
- `test_change_password_success_and_old_token_still_valid`（改密后登录新密码成功；原 token 仍有效，直到登出——原系统行为）
- `test_list_all_teachers_admin_and_teacher_scope`（管理员看到全部；教师只看到自己）
- `test_user_growth_groups_by_date`（两个同日期用户 → series 合并）

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_users.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 `user_dto` 与 `user_service`**

- 分页查询：`select(User).where(User.deleted.is_(False))`，条件 `.like(f"%{name}%")`；按 `create_date` 倒序（原系统未显式排序，用户管理通常按创建时间；设计未固定，统一倒序）。
- `add_user`：必填 email/phoneNo/passWord；密码 6–12；email 唯一；role 默认 3；写审计。
- `update_user`：只更新 `name,gender,phoneNo,disable,avatar,role`；email 忽略；`update_date=utcnow()`。
- `change_password`：`g.current_user`；若 `data["userId"]` 存在且 != 当前用户 id → 400 `只能修改本人密码`；旧密码错误 → 400 `旧密码错误`；新密码 6–12。
- `teacher_options`：admin 查全部 role=2 & 未删除；teacher 只返回自己；`[{"id": u.id, "value": u.name}]`。
- `growth`：取所有 `deleted=False` 的 `create_date`，按日期字符串分组计数，按日期升序；返回 times/series。

- [ ] **Step 4: 实现 `app/api/users.py`**

- `GET /user/detail` `@login_required` → `ok(user_dto(current_user()))`
- `POST /user/list` `@roles_required(1)` → `ok(user_service.list_users(...))`
- `POST /user/add` `@roles_required(1)` → `ok(True)`
- `POST /user/update` `@roles_required(1)` → `ok(True)`
- `POST /user/updatePassWord` `@login_required` → `ok(True)`
- `GET /user/listAllTeachers` `@login_required` → `ok(user_service.teacher_options(current_user()))`
- `GET /user/userGrowth` `@roles_required(1)` → `ok(user_service.growth())`

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_users.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add user management, password change and growth stats

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 6: 课程分类模块

**Files:**
- Create: `backend/app/services/subject_service.py`
- Create: `backend/app/api/subjects.py`
- Modify: `backend/app/dto.py`（`subject_dto`、`cascader_dto`）
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_subjects.py`

**Interfaces:**
- Produces:
  - `subject_dto(subject: Subject, create_user_name="", update_user_name="", has_children=False) -> dict`
  - `subject_service.list_subjects(title, page_num, size) -> dict`
  - `subject_service.children(parent_id) -> list[dict]`
  - `subject_service.all_first_level() -> list[dict]`
  - `subject_service.save_or_update(data, actor: User) -> None`
  - `subject_service.cascader() -> list[dict] | None`

- [ ] **Step 1: 写失败测试 `backend/tests/test_subjects.py`**

覆盖：
- `test_create_first_and_second_level`（level=1 parentId=-1；level=2 parentId=firstLevel）
- `test_list_first_level_only_with_has_children_and_user_names`（仅 parentId=-1；hasChildren true/false；createUserName）
- `test_query_children_returns_parent_name`
- `test_query_all_first_level_public`（无 token 200，按 sort 升序）
- `test_duplicate_title_under_same_parent_400`
- `test_edit_does_not_change_parent`（编辑 level=2 只改 title/sort）
- `test_cascader_two_level_structure`（无子分类时 children 为空数组或省略；前端兼容）
- `test_student_cannot_access_admin_subject_endpoints`（403）
- `test_teacher_can_manage_subjects`

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_subjects.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 service**

- `list_subjects`：parent_id=-1、deleted=False、title like、sort asc/create_date asc；分页；批量填 `createUserName`/`updateUserName`（查 User 表，无则空字符串）；`hasChildren` 批量查 `parent_id in ids AND deleted=False`。
- `children(parent_id)`：查子分类；父分类不存在/已删 → 404；填 `parentName` 与操作人。
- `all_first_level`：parent=-1、deleted=False、sort asc/create_date asc。
- `save_or_update`：
  - level=1：title=firstLevelName，parent=-1；level=2：title=secondLevelName，parent=firstLevel（必填且存在、必须是顶级）。
  - 新增写 create_user/date、deleted=False；编辑按 id 更新 title/sort/update_user/date，不改 parent；id 不存在 → 404。
  - 同一 parent+title（未删除，排除自身）→ 400 `分类名称已存在`。
  - 非法 level（非 1/2）→ 400。
- `cascader`：一级列表 + 二级按 parent 分组；`children` 为空时返回 `[]`（不省略，简化前端）。

- [ ] **Step 4: 实现 API**

- `POST /subject/list` `@roles_required(1,2)`
- `GET /subject/querySubject/<int:parent_id>` `@roles_required(1,2)`
- `GET /subject/queryAllFirstLevel` 公开（`optional_login` 不需要）
- `POST /subject/saveOrUpdate` `@roles_required(1,2)`
- `GET /subject/cascader` `@roles_required(1,2)`

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_subjects.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add two-level subject management and cascader

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 7: 课程管理端（列表、保存、教师隔离）

**Files:**
- Create: `backend/app/services/course_service.py`
- Create: `backend/app/api/courses.py`
- Modify: `backend/app/dto.py`（`course_dto`）
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_courses_admin.py`

**Interfaces:**
- Produces:
  - `course_dto(course: Course, teacher_name="", subject_name="", subject_parent_name="", create_user_name="", is_collect=False) -> dict`
  - `course_service.admin_list(query: dict, actor: User) -> dict`
  - `course_service.save_or_update(data: dict, actor: User) -> None`
  - 内部复用：`_owned_course_or_403(course_id, actor) -> Course`（教师隔离，Task 9/10 使用；Task 10 会导入）
  - `_build_course_query(query: dict, actor: User | None) -> Select`（管理端与公开端共用过滤条件，Task 9 导入）

- [ ] **Step 1: 写失败测试 `backend/tests/test_courses_admin.py`**

fixture：`course_factory(session, users)` 创建 2 个教师、3 门课程（不同 teacher/status/subject），供测试使用。

覆盖：
- `test_admin_list_returns_all_with_names_and_filters`（title/status/subjectParentId/pageNum/size；teacherName/subjectName/subjectParentName/createUserName 非空）
- `test_teacher_list_only_own_courses`（teacher_headers；即使传其他 teacherId 也只返回本人）
- `test_create_course_admin`（审计字段/默认 deleted）
- `test_teacher_create_forces_self_teacher_id`（提交 teacherId=other → 保存后 teacher_id=本人；或 403——采用**强制覆盖本人**并测试）
- `test_teacher_cannot_edit_other_course`（403）
- `test_save_rejects_invalid_teacher`（role=3/不存在 → 400）
- `test_save_rejects_subject_parent_mismatch`（subjectParentId 与 subjectId 父子不一致 → 400）
- `test_student_cannot_list_or_save`（403）
- `test_admin_can_edit_any_course`

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_courses_admin.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 service**

- `admin_list`：
  - actor.role==2 → 强制 `teacher_id=actor.id`。
  - 条件：title like、status eq、subject_parent_id eq、teacher_id eq、deleted=False；按 create_date 倒序；分页。
  - 批量填 teacherName/createUserName（User）、subjectName/subjectParentName（Subject）。
- `save_or_update`：
  - 校验 title/teacherId/subjectId/subjectParentId 必填；teacher 存在、role=2、未删除；subject 存在、parent_id=subjectParentId；否则 400。
  - actor.role==2：`teacher_id=actor.id`（强制），编辑时课程必须属于本人（否则 403）。
  - 新增：deleted=False、create_user/date、view_count 默认 0。
  - 编辑：更新允许字段 + update_user/date；id 不存在 404。
- `_owned_course_or_403(course_id, actor)`：查未删除课程；不存在 404；actor.role==2 且 teacher_id != actor.id → 403；返回课程。

- [ ] **Step 4: 实现 API**

- `POST /course/list` `@roles_required(1,2)` → `ok(admin_list(request_data(), current_user()))`
- `POST /course/saveOrUpdate` `@roles_required(1,2)` → `ok(True)`

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_courses_admin.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add admin course listing and save with teacher isolation

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 8: 收藏模块（课程公开端的前置依赖）

**Files:**
- Create: `backend/app/services/collect_service.py`
- Create: `backend/app/api/collects.py`
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_collect.py`

**Interfaces:**
- Produces:
  - `collect_service.is_collected(user_id: int, course_id: int) -> bool`
  - `collect_service.collected_course_ids(user_id: int) -> list[int]`
  - `collect_service.set_status(user_id: int, course_id: int, is_collect: bool) -> None`

- [ ] **Step 1: 写失败测试 `backend/tests/test_collect.py`**

覆盖：
- `test_collect_requires_login`（GET/POST 无 token 401）
- `test_collect_state_and_toggle`（GET false → POST true → GET true → POST false → GET false）
- `test_collect_toggle_keeps_single_row`（反复切换后表中始终 1 行）
- `test_collect_rejects_missing_course`（404）
- `test_admin_and_teacher_can_collect`（角色不限制）
- `test_collected_course_ids_only_true_and_not_deleted`

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_collect.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 `collect_service`（含并发冲突重试）**

- `set_status`：
  1. 查课程 `deleted=False`，不存在 → 404。
  2. `select(Collect).where(user_id, course_id, deleted=False)`。
  3. 有 → 更新 `is_collect`、update_user/date。
  4. 无 → insert；捕获 `IntegrityError` → `session.rollback()` → 重新查询并更新（唯一约束冲突不 500）。
- `is_collected`：存在且 `is_collect=True`。
- `collected_course_ids`：`select(Collect.course_id).where(user_id, is_collect=True, deleted=False)`。

- [ ] **Step 4: 实现 `app/api/collects.py`**

- `GET /collect/<int:course_id>` `@login_required` → `ok(collect_service.is_collected(current_user().id, course_id))`
- `POST /collect` `@login_required` → `ok(True)`；请求体 `{courseId, isCollect}`。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_collect.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add course collect with unique toggle

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 9: 课程公开端与看板统计

**Files:**
- Modify: `backend/app/services/course_service.py`
- Modify: `backend/app/api/courses.py`
- Create: `backend/tests/test_courses_public.py`

**Interfaces:**
- Consumes: `collect_service.is_collected`、`collect_service.collected_course_ids`（Task 8）。
- Produces:
  - `course_service.detail(course_id: int, viewer: User | None) -> dict`
  - `course_service.index_query() -> dict`（`popularEduCourseDtos`、`newestEduCourseDtos`，各自 `list[list[course]]`）
  - `course_service.page_course_list(query: dict, viewer: User | None) -> dict`（嵌套 list）
  - `course_service.increment_view(course_id: int) -> None`
  - `course_service.subject_pie() -> list[dict]`
  - `course_service.view_count_top() -> dict`

- [ ] **Step 1: 写失败测试 `backend/tests/test_courses_public.py`**

覆盖：
- `test_detail_public_fills_names_and_is_collect`（无 token 200；isCollect=False；带 student token 且已收藏 → True）
- `test_detail_not_found_404`
- `test_index_query_groups_by_four_and_only_published`（构造 9 门 status=1/2 混合；只出现 status=1；每组 ≤4；热门按 view_count 倒序）
- `test_page_course_list_nested_groups_and_status_filter`（`list[0]` 是列表；total 按课程数；status=1）
- `test_query_collect_anonymous_returns_empty_page`（无 token + queryCollect=true → total=0、list=[]）
- `test_query_collect_returns_only_my_collected`（先 POST /collect 收藏一门课；再分页查询）
- `test_public_course_endpoints_ignore_bad_token`（Authorization: garbage → 200 匿名）
- `test_view_count_increment_atomic`（并发式两次调用后 +2）
- `test_subject_pie_admin_only_and_status_published`（admin 200；teacher 403；只统计 status=1）
- `test_course_view_count_top_ten_reversed`（status=1 前 10；titles 顺序与 counts 对应，服务端逆序）

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_courses_public.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 service**

- `_fill_course_names(courses)`：批量查 User/Subject，返回 `course_dto` 列表。
- `detail`：查未删除课程；不存在 404；填 names；viewer 非空时用 `collect_service.is_collected` 填 isCollect。
- `index_query`：status=1；热门 `order_by(view_count.desc(), create_date.desc()).limit(8)`；最新 `order_by(create_date.desc()).limit(8)`；各自按 4 分组；填 names。
- `page_course_list`：复用 Task 7 的查询构造（`_build_course_query(query, actor)`）；公开接口 viewer 可为 None；`queryCollect=true` 且 viewer None → 直接返回空分页；否则用 `collect_service.collected_course_ids(viewer.id)` 加 `id.in_(ids)`；status/其他条件照旧；分页；填 names，并用一次性 `collected_course_ids` 集合批量填 `isCollect`（避免 N+1）；按 4 分组写入 `list`。
- `increment_view`：`session.execute(update(Course).where(Course.id==id, Course.deleted.is_(False)).values(view_count=Course.view_count + 1))`；rowcount 0 → 404。
- `subject_pie`：`select(Course.subject_id, func.count()).where(status==1, deleted==False).group_by(subject_id)`；再查 Subject 标题；返回 `[{"value": count, "name": title}]`。
- `view_count_top`：status=1 按 view_count 倒序 limit 10；反转数组后返回 `titles/counts`。

- [ ] **Step 4: 实现 API**

- `GET /course/queryCourseById/<int:course_id>` 公开 `@optional_login`
- `GET /course/pageIndexQuery` 公开
- `POST /course/pageCourseList` 公开 `@optional_login`
- `GET /course/viewCountIncr/<int:course_id>` 公开
- `GET /course/subjectPip` `@roles_required(1)`
- `GET /course/courseViewCount` `@roles_required(1)`

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_courses_public.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add public course endpoints, view counter and dashboard stats

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 10: 章节模块

**Files:**
- Create: `backend/app/services/video_service.py`
- Create: `backend/app/api/videos.py`
- Modify: `backend/app/dto.py`（`video_dto`）
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_videos.py`

**Interfaces:**
- Produces:
  - `video_dto(video: Video) -> dict`
  - `video_service.list_videos(course_id, title, page_num, size, actor) -> dict`
  - `video_service.save_or_update(data, actor) -> None`
  - `video_service.delete(video_id, actor) -> None`
  - `video_service.list_by_course(course_id) -> list[dict]`

- [ ] **Step 1: 写失败测试 `backend/tests/test_videos.py`**

覆盖：
- `test_save_and_list_requires_teacher_or_admin`（student 403）
- `test_teacher_can_manage_own_course_videos`
- `test_teacher_cannot_touch_other_video`（list/save/delete 均 403）
- `test_delete_is_logical`（deleted=True；公开列表不再返回；重复删除 200）
- `test_public_list_sorted_by_sort_then_id`
- `test_list_filters_by_course_and_title_with_pagination`
- `test_save_update_audit_fields`
- `test_save_rejects_invalid_course`（404/400）

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_videos.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 service**

- 复用 `_owned_course_or_403`（从 `course_service` 导入）；教师对 `video.list/save/delete` 均先校验课程归属。
- `list_videos`：course_id 必填；title like；deleted=False；create_date 倒序；分页。
- `save_or_update`：courseId 必填且课程存在；教师课程归属；新增 deleted=False/create_user/date；编辑 id 不存在 404；更新 title/videoSource/videoOriginalName/sort/duration/size/update_user/date。
- `delete`：查视频（未删除）→ 课程归属校验 → 置 deleted=True + update 审计；不存在返回成功（原行为）。
- `list_by_course`：deleted=False，`order_by(sort.asc(), id.asc())`。

- [ ] **Step 4: 实现 API**

- `POST /video/saveOrUpdate` `@roles_required(1,2)`
- `POST /video/list` `@roles_required(1,2)`
- `DELETE /video/<int:video_id>` `@roles_required(1,2)`
- `GET /video/listVideoByCourseId/<int:course_id>` 公开

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_videos.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add video chapter management with teacher ownership

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 11: 评论模块

**Files:**
- Create: `backend/app/services/comment_service.py`
- Create: `backend/app/api/comments.py`
- Modify: `backend/app/dto.py`（`comment_dto`）
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_comments.py`

**Interfaces:**
- Produces:
  - `comment_dto(comment: Comment, user_name: str) -> dict`
  - `comment_service.list_comments(course_id, page_num, size) -> dict`
  - `comment_service.add_comment(course_id, text, actor) -> None`

- [ ] **Step 1: 写失败测试 `backend/tests/test_comments.py`**

覆盖：
- `test_list_public_empty_returns_empty_page`（不存在的 courseId → total=0、list=[]，不是 null）
- `test_list_fills_user_name_and_sorted_desc`
- `test_add_requires_login`（无 token 401）
- `test_add_success_creates_comment`（user_id=当前用户）
- `test_add_rejects_empty_and_over_500`
- `test_add_rejects_missing_course`（404）
- `test_pagination_metadata`

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_comments.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 service**

- `list_comments`：course_id 必填（缺失 400）；deleted=False；create_date 倒序；分页；批量查 User 填 userName，缺失显示 `匿名`。
- `add_comment`：text 去空白后非空且 ≤500，否则 400；课程存在且未删除，否则 404；写入 user_id=actor.id、create_user_id=actor.id、deleted=False、create_date。

- [ ] **Step 4: 实现 API**

- `POST /comment/listPageInfo` 公开
- `POST /comment/add` `@login_required`

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_comments.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add course comments with login-required publishing

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 12: 点赞模块

**Files:**
- Create: `backend/app/services/thumb_service.py`
- Create: `backend/app/api/thumb_ups.py`
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_thumb.py`

**Interfaces:**
- Produces:
  - `thumb_service.query_status(user_id: int, business_type: int, business_id: int) -> dict`（`{count, thumbUp}`）
  - `thumb_service.set_status(user_id: int, business_type: int, business_id: int, thumb_up: bool) -> None`

- [ ] **Step 1: 写失败测试 `backend/tests/test_thumb.py`**

覆盖：
- `test_thumb_query_requires_login`（401）
- `test_thumb_query_counts_and_viewer_state`
- `test_thumb_toggle_keeps_single_row`（add true → add false → add true；表中始终 1 行；count 正确）
- `test_thumb_rejects_missing_course`（404）
- `test_thumb_cancel_keeps_record_with_false`（取消后记录仍在，thumb_up=False）

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_thumb.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 `thumb_service`（含并发冲突重试）**

- `set_status`：
  1. 校验业务对象：`business_type=1` → 课程存在且未删除，否则 404；其他类型按 400 处理（当前仅课程）。
  2. `select(ThumbUp).where(user_id, business_type, business_id, deleted=False)`。
  3. 有 → 更新 `thumb_up`、update_user/date。
  4. 无 → insert；捕获 `IntegrityError` → `session.rollback()` → 重新查询并更新（唯一约束冲突不 500）。
- `query_status`：`count` 只统计 `thumb_up=True AND deleted=False`；`thumbUp` 为当前用户对该对象的记录值（无记录 False）。

- [ ] **Step 4: 实现 `app/api/thumb_ups.py`**

- `POST /thumbUp/queryThumbUp` `@login_required`（字段 `businessType`、`businessId`）→ `ok(query_status(...))`
- `POST /thumbUp/add` `@login_required` → `ok(True)`；字段 `businessType,businessId,thumbUp`。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_thumb.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add course thumb-up with unique toggle

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 13: 动态菜单模块

**Files:**
- Create: `backend/app/services/menu_service.py`
- Create: `backend/app/api/menus.py`
- Modify: `backend/app/dto.py`（`menu_dto`）
- Modify: `backend/app/api/__init__.py`
- Create: `backend/tests/test_menus.py`

**Interfaces:**
- Produces:
  - `menu_dto(menu: SysMenu) -> dict`
  - `menu_service.list_all_menu(actor: User) -> list[dict]`

- [ ] **Step 1: 写失败测试 `backend/tests/test_menus.py`**

覆盖：
- `test_admin_gets_all_parent_menus_with_children_and_index`
- `test_teacher_only_gets_content_management`（仅 id=3 及其子项，需在 fixture 建菜单 id=1/2/3/4/5/7/8）
- `test_student_forbidden`（403）
- `test_disabled_and_deleted_menus_excluded`
- `test_children_null_or_list`（子菜单 children 为空列表）

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_menus.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 service**

- 查 layer=1、deleted=False、disable=False；教师只保留标题为「内容管理」的父菜单（按 id=3，与原逻辑一致）。
- 查 layer=2、parent_id in 父 ids、deleted=False、disable=False。
- 父 `index=str(id)`；子 `index=f"{parent_id}-{id}"`；children 使用列表。
- 按 id 升序稳定输出。

- [ ] **Step 4: 实现 API**

`GET /menu/listAllMenu` `@roles_required(1,2)` → `ok(...)`

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_menus.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add role-filtered dynamic menu API

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 14: 种子数据与占位封面

**Files:**
- Create: `backend/app/seed.py`
- Modify: `backend/manage.py`（`init-db --seed`）
- Modify: `backend/tests/conftest.py`（如需要 FakeStorage 复用）
- Create: `backend/tests/test_seed.py`

**Interfaces:**
- Produces:
  - `seed_all(session, storage) -> None`（幂等：`sys_user` 非空则直接返回）
  - `create_placeholder_cover(storage) -> str`（`static/course-cover-placeholder.png`）
  - `manage.py init-db --seed` 执行 `ensure_database + init_schema + ensure_bucket + seed_all`

- [ ] **Step 1: 写失败测试 `backend/tests/test_seed.py`**

覆盖：
- `test_seed_populates_expected_counts`（用户 36、菜单 7、分类 9、课程 23、章节 3、评论 9、点赞 1、收藏 1）
- `test_seed_is_idempotent`（执行两次计数不变）
- `test_seeded_admin_can_login`（`admin@gmail.com` / `admin123`）
- `test_seeded_courses_use_placeholder_cover`（所有种子课程 cover 相同且以 `http://minio.test/nb-school/static/course-cover-placeholder.png` 开头）
- `test_seeded_teacher_course_visibility`（teacher01 登录后 course/list 只看到自己的课程）

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_seed.py -v`
Expected: FAIL

- [ ] **Step 3: 实现 `app/seed.py`**

- 用户（36）：
  - 管理员：`admin@gmail.com` / 名称「管理员」/ role=1。
  - 教师 5：`teacher01@example.com` … `teacher05@example.com`，中文名（武欢、刘雷、周琳、陈磊、孔涛），role=2。
  - 学生 30：`student01@example.com` … `student30@example.com`，名称「学生01」…「学生30」，role=3。
  - `create_date`/`register_date` 按 `2022-03-01 + (i % 30) 天 09:00 UTC` 分布；`gender=True`；`phone_no` 唯一占位；`pass_word=hash_password("admin123")`；`disable=False, deleted=False`。
- 菜单 7 条（图标用 ng-zorro 名；路径 `/admin/*`）：
  - 1 系统管理 / 无路径 / `setting`；2 用户管理 parent=1 `/admin/users` `user`
  - 3 内容管理 / 无路径 / `appstore`；4 课程主题 parent=3 `/admin/subjects` `read`；5 课程列表 parent=3 `/admin/courses` `video-camera`
  - 7 报表统计 / 无路径 / `bar-chart`；8 数据看板 parent=7 `/admin/dashboard` `dashboard`
- 分类 9 条（原示例）：后端(1,-1)、Java(2,1)、Golang(3,1)、前端(4,-1)、Css(5,4)、Vue(6,4)、数据库(8,-1)、Mysql(11,8)、Sqlserver(12,8)。
- 课程 23 条：沿用原 SQL 的 id/title/subject_id/subject_parent_id/status/view_count/create_date；`cover=placeholder_url`；`deleted=False`；`create_user_id=1`。**teacher_id 不能直接沿用原库 id**（原 4/5/9/10/11/17/19 在本库不存在）：把原教师 id 去重后依次映射到 5 位种子教师对象（插入后从 session 收集），至少保证 teacher01 拥有课程。
- 章节 3 条（course_id=23）：标题「第一节 Java基础」「第二节 Java泛型」「第三节 Java 网络通信」，sort 3/2/4，`video_source=None`，其余媒体字段 None。
- 评论 9 条（course_id=23，user_id=1，内容用原示例）；点赞 1 条（user_id=student01.id, business_id=23, business_type=1, thumb_up=True）；收藏 1 条（student01, course_id=23, is_collect=True）。
- 占位封面：Pillow 生成 640×360 图（背景 `#17B3A3`，白色文字「智慧教育」），`storage.store_bytes(png_bytes, "static/course-cover-placeholder.png", "image/png")` 返回 URL。
- 幂等：`if session.scalar(select(func.count(User.id))) > 0: return`。

- [ ] **Step 4: 接入 `manage.py`**

`init-db` 增加 `--seed` 参数；顺序 `ensure_database` → `init_schema` → `storage.ensure_bucket()` → `seed_all`。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest tests/test_seed.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat(backend): add idempotent demo seed data and MinIO placeholder cover

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 15: 全链路测试、真实服务验证、README

**Files:**
- Create: `backend/tests/test_e2e_flow.py`
- Modify: `README.md`
- Modify: `backend/.env.example`

**Interfaces:**
- Consumes: 所有前置任务。
- Produces: 一条端到端测试与可照做的本地启动文档。

- [ ] **Step 1: 写 `backend/tests/test_e2e_flow.py`**

覆盖完整业务链（使用 fixtures 与 FakeStorage）：
1. admin 登录 → 创建一级/二级分类 → 创建教师（或使用 fixture teacher）→ 创建课程（上传封面）→ 创建章节（上传视频）。
2. 未注册学生：captcha → signIn → login → 首页推荐/课程分页 → 课程详情 → 章节列表。
3. 学生发评论、点赞、收藏；再查点赞状态、收藏状态、`queryCollect` 列表。
4. 管理员看板三接口返回数据结构。
5. 教师登录：菜单仅内容管理；课程列表仅本人；尝试编辑管理员课程 403。
6. 登出后 token 失效。

```python
def test_full_platform_flow(client, redis_client, admin_headers, teacher_headers, fake_storage):
    # 每步断言 HTTP 状态与 body code
    ...
```

- [ ] **Step 2: 运行全量测试**

Run: `cd backend && ../.venv/bin/python -m pytest -v`
Expected: 全部 PASS（包括 Task 1~14 的测试）

- [ ] **Step 3: 启动真实 MySQL/Redis/MinIO 验证**

Run:
```bash
cd backend
../.venv/bin/python manage.py init-db --seed
../.venv/bin/python run.py
```
另开终端：
```bash
curl -s http://127.0.0.1:5000/api/captcha
# 从 Redis 取验证码：docker exec redis redis-cli get "captcha:<randomCode>"
curl -s -X POST http://127.0.0.1:5000/api/user/login \
  -H 'Content-Type: application/json' \
  -d '{"data":{"email":"admin@gmail.com","passWord":"admin123","randomCode":"<randomCode>","code":"<code>"}}'
```
Expected: 登录返回 token；带 token 调 `/api/menu/listAllMenu`、`/api/user/userGrowth` 返回 200；MinIO 控制台能看到 `nb-school` 桶与占位封面。

- [ ] **Step 4: 验证上传**

```bash
curl -s -X POST http://127.0.0.1:5000/api/file \
  -H "Authorization: <token>" \
  -F "file=@/Users/garen/Code/wisdom/wisdom_front_admin-master/src/assets/logo.png"
```
Expected: 返回 `http://127.0.0.1:9000/nb-school/...`，浏览器能打开。

- [ ] **Step 5: 更新 README**

至少包含：
- 后端依赖安装、`manage.py init-db --seed`、启动命令、`PORT` 说明。
- 本地 MySQL/Redis/MinIO 默认配置与环境变量覆盖。
- 种子账号：`admin@gmail.com / admin123`、`teacher01@example.com / admin123`、`student01@example.com / admin123`。
- 测试命令。
- 与设计文档的偏差提示（时间毫秒、错误码、MinIO）。

- [ ] **Step 6: 提交**

```bash
git add backend/ README.md
git commit -m "test(backend): add end-to-end flow and document local setup

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

## 后端验收清单

- [ ] `cd backend && ../.venv/bin/python -m pytest -v` 全绿。
- [ ] 全新 MySQL 上 `manage.py init-db --seed` 一次成功。
- [ ] `nb-school` 桶存在、匿名可读、占位封面可访问。
- [ ] 37 个接口全部注册（`flask routes` 或测试覆盖）。
- [ ] 教师隔离、可选登录、并发 toggle、上传边界四类 Review Focus 测试通过。
