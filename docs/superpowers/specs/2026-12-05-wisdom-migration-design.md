# wisdom 平台迁移设计：Java + Vue → Flask + Angular + MinIO

日期：2026-12-05
状态：已批准（2026-12-05）
参考实现：
- 后端：`/Users/garen/Code/wisdom/wisdom_api-master`（Spring Boot + MyBatis-Plus + Shiro + MySQL + Redis + 阿里云 OSS）
- 管理端：`/Users/garen/Code/wisdom/wisdom_front_admin-master`（Vue 2 + Element UI）
- 学生端：`/Users/garen/Code/wisdom/wisdom_front-master`（Vue 2 + Element UI）
- 功能规格：本仓库 `docs/docs/design/00~10`（接口契约以此为准，本设计列出全部偏差）

---

## 1. 意图与背景

把「智慧教育在线学习平台」从 Java + Vue 技术栈完整迁移到当前仓库的 Python(Flask) + Angular(ng-zorro) 技术栈，管理后台与学生端全部功能保留；对象存储从阿里云 OSS 切换为本机 MinIO；MySQL/Redis 使用 `/Users/garen/soft/base/docker-compose.yml` 中的本地实例。

动机是把平台统一到用户选定的新栈上继续开发，而不是保留双栈并行。原系统的功能、页面、角色权限与接口语义是迁移基准；原系统已知缺陷按 `docs/docs/design` 的「复刻建议」修复，修复项集中列在 §8。

---

## 2. 目标 / 非目标 / 反目标

### 2.1 目标

1. 后端 Flask 实现 11 个模块、37 个接口（§6），行为与设计文档一致（除 §8 偏差）。
2. 单 Angular 应用实现学生端与管理端两个懒加载区域，页面功能对齐原两个 Vue 端。
3. 文件（封面/头像/视频）上传到 MinIO，返回可公开访问的 URL；不再依赖阿里云。
4. 新建本地 MySQL 库 `nb_school`，提供可重复执行的建库 + 种子数据命令，页面打开即有示例数据。
5. 认证、角色权限、教师数据隔离（不仅列表过滤，写操作也校验归属）、看板统计可用。
6. 后端 pytest、前端 vitest、`ng build` 全绿；README 写明本地启动与验证步骤。

### 2.2 非目标

- 不保留/编译 Java、Vue 代码；参考项目只读。
- 不导入阿里云存量媒体（原 URL 已全部 404），种子数据不包含真实视频文件。
- 不做生产部署、CI/CD、Docker 化应用、HTTPS、反向代理配置。
- 不做菜单 CRUD（与原系统一致，菜单由种子数据预置）。
- 不做课程删除接口（原系统没有）。
- 不做邮件验证、找回密码、验证码短信、多语言、移动端专门适配。
- 不实现上传断点续传、客户端直传/预签名 URL、后台清理孤儿文件。

### 2.3 反目标

- 不照搬 Java 的分层命名与 MD5 口令；不把数据库/存储密钥硬编码进源码。
- 不为了“兼容”保留原系统明显错误（验证码明文、上传响应缺 code、越权改密等）。
- 不引入第二个前端应用或第二套认证实现。

---

## 3. 现状与约束

### 3.1 当前仓库

- `backend/`：Flask 3.1 应用工厂 + `/api/hello`，pytest 1 条。
- `frontend/`：Angular 22.3 standalone + ng-zorro 22.2，空路由，已有 `/api` dev proxy。
- `.venv`：Python 3.15.0。
- `docs/docs/design/`：11 份功能设计文档（接口契约来源）。
- `docs/superpowers/`：既有初始化设计/计划。

### 3.2 本地服务（已在运行）

| 服务 | 地址 | 账号 | 来源 |
|---|---|---|---|
| MySQL 8.4 | 127.0.0.1:3306 | root / `Asd5421@` | `/Users/garen/soft/base/docker-compose.yml` |
| Redis | 127.0.0.1:6379 | 无密码 | 同上 |
| MinIO | http://127.0.0.1:9000（控制台 9001） | `minioadmin` / `OpsXlab@2024` | `/Users/garen/soft/minio/docker-compose.yml` |

- MySQL 目前无业务库，需要新建 `nb_school`。
- MinIO 已有 `uploads` 桶（其它项目），本项目使用独立桶 `nb-school`，避免冲突。
- MinIO 容器健康检查显示 unhealthy 但 `GET /minio/health/live` 返回 200，按可用处理。

### 3.3 技术约束

- Python 3.15 + Flask 3.1；依赖装入现有 `.venv`。
- Node 26 / npm 11 / Angular 22.3 / ng-zorro 22.2；CLI 用 `npx`，不全局安装。
- 后端 dev server 默认 5000（macOS AirPlay 可能占用，`PORT` 可覆盖）；前端 4200，`/api` 走 proxy。
- 对外 API 基址统一 `/api`（不保留 `/api/wisdom`）。
- 上传上限 1024MB。
- 时间字段返回毫秒时间戳。
- JWT 有效期 7 天，Redis 保留同寿命的 token 副本以支持强制登出。

---

## 4. 方案取舍（已确认）

### 4.1 前端结构

| 方案 | 说明 | 结论 |
|---|---|---|
| **A. 单应用双区域** | 一个 Angular 应用，学生端 `/` 与管理端 `/admin/**` 各自懒加载布局，共用认证/HTTP/上传/模型 | **采用**。一个 dev server、一份基础设施、构建简单；路由级懒加载控制体积 |
| B. 两个 Angular 应用 | 仿原项目拆两个 SPA | 放弃：认证/HTTP/上传重复，本地需两个 dev server 与两份 proxy |
| C. 单布局按角色显示菜单 | 学生/管理共用一个壳 | 放弃：无法还原学生站与后台控制台两种信息架构 |

### 4.2 API 契约

| 方案 | 说明 | 结论 |
|---|---|---|
| **A. 沿用设计文档契约** | `{data: ...}` 请求包装、`{code,message,data}` 响应、毫秒时间戳、分页对象 | **采用**。迁移映射清晰，`docs/docs/design` 可直接作为验收依据 |
| B. 重设计为纯 REST | HTTP 语义化、无包装 | 放弃：文档、测试、前后端映射都要重写，收益低 |

### 4.3 数据访问

- **采用 SQLAlchemy 2.0 ORM + PyMySQL**：模型与 8 张表一一对应，便于测试与后续维护。
- 放弃裸 SQL（重复、易错）和 Flask-SQLAlchemy（对应用工厂约束更紧，此项目无必要）。
- 测试用 SQLite + fakeredis + FakeStorage，保持与线上 MySQL 行为一致（统计用可移植 SQL / Python 聚合）。

### 4.4 界面实现

- 全部使用 ng-zorro 组件（layout/menu/table/form/modal/upload/cascader/autocomplete/pagination/tag/avatar/icon）。
- 图表直接用 `echarts`（不引入 ngx-echarts 包装，减少与 Angular 22 的兼容风险）。
- 视觉沿用原系统主色 `#17B3A3`，学生端保留页头/页脚与课程卡片，管理端保留侧栏/顶栏。

---

## 5. 总体架构

```
┌──────────────────────────── Angular 单应用（4200）────────────────────────────┐
│  /            学生端（懒加载 Layout）     │  /admin/**  管理端（懒加载 Layout）  │
│  首页/课程/播放/登录/个人中心              │  登录/看板/用户/分类/课程/章节/个人中心 │
└───────────────────────────────┬───────────────────────────────────────────────┘
                                │ /api（dev proxy）
┌───────────────────────────────▼───────────────────────────────────────────────┐
│ Flask API（5000）                                                              │
│ 应用工厂 + 蓝图：auth/users/subjects/courses/videos/comments/thumb_ups/        │
│ collects/files/menus；服务层；JWT + Redis 会话；SQLAlchemy                      │
└───────┬───────────────────────────────┬───────────────────────────────────────┘
        │                               │
┌───────▼────────┐              ┌───────▼────────┐              ┌───────────────┐
│ MySQL nb_school│              │ Redis 0        │              │ MinIO         │
│ 8 张业务表      │              │ captcha/token  │              │ nb-school 桶  │
└────────────────┘              └────────────────┘              └───────────────┘
```

---

## 6. 后端设计

### 6.1 目录结构

```
backend/
├── app/
│   ├── __init__.py          # create_app：配置、蓝图、错误处理器、CORS 不需要
│   ├── config.py            # 环境变量读取，所有默认值集中
│   ├── db.py                # engine/session factory、BigInteger 兼容类型
│   ├── models.py            # 8 张表模型 + 审计字段
│   ├── security.py          # 密码哈希、JWT、认证/角色装饰器、可选登录
│   ├── responses.py         # ok/fail、BusinessError、分页对象、毫秒序列化
│   ├── storage.py           # MinIO 上传、桶初始化、公开 URL
│   ├── captcha.py           # Pillow 生成 5 位验证码图片
│   ├── services/
│   │   ├── auth_service.py
│   │   ├── user_service.py
│   │   ├── subject_service.py
│   │   ├── course_service.py
│   │   ├── video_service.py
│   │   ├── comment_service.py
│   │   ├── thumb_service.py
│   │   ├── collect_service.py
│   │   └── menu_service.py
│   └── api/
│       ├── __init__.py      # api_bp = Blueprint("api", url_prefix="/api")
│       ├── auth.py          # captcha, login, logout, signIn, unauthorized
│       ├── users.py
│       ├── subjects.py
│       ├── courses.py
│       ├── videos.py
│       ├── comments.py
│       ├── thumb_ups.py
│       ├── collects.py
│       ├── files.py
│       └── menus.py
├── manage.py                # init-db / seed 命令
├── tests/
│   ├── conftest.py          # SQLite + fakeredis + FakeStorage 应用夹具
│   └── test_*.py
├── requirements.txt
└── .env.example             # 本地开发默认值（不含远端/生产密钥）
```

### 6.2 后端依赖

```
Flask>=3.1.1
SQLAlchemy>=2.0
PyMySQL>=1.1
cryptography>=42          # MySQL 8 caching_sha2_password
redis>=5.0
PyJWT>=2.8
Pillow>=11
minio>=7.2
python-dotenv>=1.0
pytest>=8
fakeredis>=2.23
```

> 版本下限仅表达能力要求，安装时取当前稳定版。`fakeredis` 仅测试使用。

### 6.3 配置项（环境变量，带本地默认）

| 变量 | 默认值 | 说明 |
|---|---|---|
| `SECRET_KEY` | `dev-secret-change-me` | Flask/CSRF 用 |
| `MYSQL_HOST` / `MYSQL_PORT` | `127.0.0.1` / `3306` | |
| `MYSQL_USER` / `MYSQL_PASSWORD` | `root` / `Asd5421@` | 仅本地开发默认 |
| `MYSQL_DATABASE` | `nb_school` | |
| `REDIS_URL` | `redis://127.0.0.1:6379/0` | |
| `JWT_SECRET` | `dev-jwt-secret-change-me` | HS256 |
| `JWT_EXPIRE_SECONDS` | `604800` | 7 天 |
| `CAPTCHA_TTL_SECONDS` | `300` | 验证码 5 分钟一次性 |
| `MINIO_ENDPOINT` | `127.0.0.1:9000` | |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | `minioadmin` / `OpsXlab@2024` | 仅本地开发默认 |
| `MINIO_BUCKET` | `nb-school` | |
| `MINIO_SECURE` | `false` | |
| `MINIO_PUBLIC_URL` | `http://127.0.0.1:9000` | 返回给浏览器的前缀 |
| `MAX_CONTENT_LENGTH` | `1073741824` | 1GB |

生产环境必须覆盖默认密钥与账号。`.env.example` 提交，真实 `.env` 由 `.gitignore` 忽略（扩充 `.gitignore`）。

### 6.4 数据模型（8 张表）

字段、类型、逻辑删除与审计字段严格按 `docs/docs/design/00` §4 与各模块文档；以下是实现要点与索引：

| 表 | 关键字段 | 约束/索引 |
|---|---|---|
| `sys_user` | name, email, pass_word, role, gender, phone_no, avatar, register_date, last_login_date, disable, deleted, 审计 | `email` 唯一；`deleted` 过滤 |
| `sys_menu` | parent_id, layer, title, path, icon, disable, deleted, 审计 | 两级菜单，数据预置 |
| `edu_subject` | parent_id(-1 顶级), title, sort, deleted, 审计 | `(parent_id, deleted)` 索引；同一父下 title 不可重复 |
| `edu_course` | teacher_id, subject_id, subject_parent_id, title, price(保留), lesson_num, cover, view_count, status(1/2), deleted, 审计 | `teacher_id`、`subject_id`、`status` 索引 |
| `edu_video` | course_id, title, video_source, video_original_name, sort, praise_count(保留), play_count(预留), duration(秒, Decimal), status(未用), size, deleted, 审计 | `course_id` 索引 |
| `edu_comment` | course_id, user_id, comment(text), deleted, 审计 | `course_id` 索引 |
| `edu_thumb_up` | user_id, business_id, business_type, thumb_up, deleted, 审计 | 唯一 `(user_id, business_type, business_id)` |
| `edu_collect` | course_id, user_id, is_collect, deleted, 审计 | 唯一 `(user_id, course_id)` |

实现约定：

- 字段长度按新栈需要放宽（不复刻 MD5 时代的 64 字符限制）：`pass_word` 255（scrypt 哈希约 162 字符）、`email` 128、`phone_no` 32、`avatar`/`cover`/`video_source` 1024、`video_original_name` 255、`sys_menu.path`/`icon` 255；其余字段长度与原 DDL 一致。
- 主键 `BigInteger` 自增；SQLite 测试时用 `BigInteger().with_variant(Integer, "sqlite")`。
- `DateTime` 存 UTC（naive UTC）；序列化为毫秒时间戳时按 UTC 解释，浏览器按本地时区格式化。
- `deleted`、`disable`、`gender`、`thumb_up`、`is_collect` 使用布尔；`status` 整数。
- 时间戳序列化函数统一处理 `None -> null`。
- 字符集 `utf8mb4`；建库时指定。

### 6.5 通用契约（与设计文档一致的部分）

1. POST/PUT JSON 请求体统一为 `{"data": {...}}`；GET/DELETE 无请求体。
2. 响应统一为 `{"code": <int>, "message": <string>, "data": <any>}`。
3. HTTP 状态码与 `code` 一致（§8 偏差 1）：200 成功、400 业务校验、401 未登录/失效、403 无权限、404 不存在、413 过大、500 未预期异常。
4. 分页请求：`pageNum`、`size` 均为正整数才分页；否则返回全部数据单页。
5. 分页响应字段：
   `total, list, pageNum, pageSize, size, pages, hasNextPage, hasPreviousPage, isFirstPage, isLastPage`。
   `pages = ceil(total / pageSize)`；无数据时 `list=[]`、`total=0`、`pages=0`。
6. 字段命名 camelCase（JSON），数据库 snake_case。
7. 主键长整型；时间毫秒；密码永不出现在响应中。

### 6.6 认证与权限

**Redis 键**

| Key | Value | TTL |
|---|---|---|
| `captcha:{randomCode}` | 验证码字符串（比较忽略大小写） | `CAPTCHA_TTL_SECONDS`（300s），校验后立即删除 |
| `TOKEN_{email}` | 当前有效 JWT | 与 JWT 同寿命（7 天） |

**JWT**

- HS256，claims：`email`、`userId`（字符串）、`iat`、`exp`。
- 请求头：`Authorization: <token>`（裸 token，不加 `Bearer `，与前端契约保持一致）。
- 校验：签名/过期 → 读 Redis `TOKEN_{email}` 必须等于请求 token → 查库确认用户 `deleted=false` 且 `disable=false`。
- 失败返回 401，message `用户未登录` / `Token认证失败`。

**权限矩阵**

| 接口组 | 规则 |
|---|---|
| `/captcha`、`/user/login`、`/user/signIn`、`/subject/queryAllFirstLevel`、`/course/queryCourseById/*`、`/course/pageIndexQuery`、`/course/pageCourseList`、`/course/viewCountIncr/*`、`/video/listVideoByCourseId/*`、`/comment/listPageInfo` | 公开；带 token 时做可选登录（用于 isCollect/queryCollect/点赞状态） |
| `/user/detail`、`/user/updatePassWord`、`/user/login` 后的登出、`/thumbUp/*`、`/collect*` | 登录（任意角色） |
| `/comment/add` | 登录（任意角色，修复原匿名评论） |
| `/user/list`、`/user/add`、`/user/update`、`/user/userGrowth`、`/course/subjectPip`、`/course/courseViewCount` | 管理员（role=1） |
| `/menu/listAllMenu` | 管理员/教师（role 1/2） |
| `/subject/list`、`/subject/querySubject/*`、`/subject/cascader`、`/subject/saveOrUpdate`、`/course/saveOrUpdate`、`/course/list`、`/video/list`、`/video/saveOrUpdate`、`/video/{id}` DELETE、`/file` | 管理员/教师（role 1/2）；教师课程列表强制只看本人 |

- 教师（role=2）菜单仅返回「内容管理」及其子项。
- 学生（role=3）无法访问管理接口；前端路由守卫同样拦截。
- 被禁用/删除用户即使持有有效 token 也拒绝（401）。
- **教师数据隔离（服务端强制，不仅是列表过滤）**：
  - `/course/list`、`/course/saveOrUpdate`、`/video/list`、`/video/saveOrUpdate`、`DELETE /video/{id}` 均校验课程归属；教师只能读写 `teacher_id=本人` 的课程及其章节。
  - 教师提交 `/course/saveOrUpdate` 时，`teacherId` 强制为本人（与提交值不一致则拒绝 403）。
  - `/user/listAllTeachers` 对教师只返回本人；管理员返回全部教师。
- **管理看板仅管理员**：三项统计接口与 `/admin/dashboard` 均要求 role=1；教师登录后落到 `/admin/courses`，侧栏不显示固定「首页」。
- **可选登录语义**：公开接口收到缺失/无效/过期/已注销 token 时按匿名处理，不返回 401；`queryCollect=true` 且未登录时返回空分页（`total=0, list=[]`）。

### 6.7 模块与接口清单

完整请求/响应字段见 `docs/docs/design/01~10`。下表标注实现口径与偏差。

#### 6.7.1 认证（`01-认证模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/api/captcha` | 公开 | 返回 `{captchaImg, randomCode}`；**不返回明文 code**；5 位、大小写字母+数字、JPEG dataURL |
| POST | `/api/user/login` | 公开 | `{email,passWord,randomCode,code}` → `{token}`；验证码/账号/禁用失败均 **400** |
| POST | `/api/user/logout` | 登录 | 删除 `TOKEN_{email}` |
| PUT | `/api/user/signIn` | 公开 | 学生注册；新增 `randomCode`+`code` 并校验；role 固定 3 |
| GET | `/api/user/unauthorized` | 登录 | 返回 `{code:200,data:"unauthorized"}` 占位（原实现为失败，无实际用途） |

- 验证码一次性：无论比对成功与否都删除缓存。
- 登录成功后更新 `last_login_date`。
- 注册校验：email 唯一、password 6–12、phoneNo 必填。
- 登录不校验密码长度（兼容种子账号），仅比对哈希。

#### 6.7.2 用户（`02-用户管理模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/api/user/detail` | 登录 | 当前用户 DTO（不含密码） |
| POST | `/api/user/list` | 管理员 | name/email 模糊 + 分页 |
| POST | `/api/user/add` | 管理员 | 请求含 `passWord`（补原 UI 缺口）；role 可指定；email 唯一 |
| POST | `/api/user/update` | 管理员 | 更新 name/gender/phoneNo/disable/avatar/role；**email 不可改** |
| POST | `/api/user/updatePassWord` | 登录 | `{currentPass,password}`；只允许改本人（传他人 userId → 400）；新密码 6–12 |
| GET | `/api/user/listAllTeachers` | 登录 | `[{id,value}]`，role=2 且未删除；管理员返回全部，教师只返回本人 |
| GET | `/api/user/userGrowth` | 管理员 | `{times:[YYYY-MM-DD], series:[count]}`，按注册日期分组 |

#### 6.7.3 分类（`03-课程分类模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/subject/list` | 管理员/教师 | 一级分类分页；填充 createUserName/updateUserName/hasChildren；sort 升序 |
| GET | `/api/subject/querySubject/{parentId}` | 管理员/教师 | 二级分类；填充 parentName、操作人名称 |
| GET | `/api/subject/queryAllFirstLevel` | 公开 | 全部一级分类 |
| POST | `/api/subject/saveOrUpdate` | 管理员/教师 | level=1 用 firstLevelName、parentId=-1；level=2 用 firstLevel+secondLevelName；编辑不改层级 |
| GET | `/api/subject/cascader` | 管理员/教师 | `[{value,label,children}]`；无子分类时 children 省略/为空 |

- 同一父级下重名校验（400）。
- 分类固定两级。

#### 6.7.4 课程（`04-课程模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/course/list` | 管理员/教师 | 教师强制 `teacherId=本人`；title/status/subjectParentId 过滤；分页；填充 teacherName/subjectName/subjectParentName/createUserName |
| POST | `/api/course/saveOrUpdate` | 管理员/教师 | 校验 teacher 存在且 role=2、subject 存在、subjectParentId 与 subjectId 父子一致；新增/编辑审计字段；**教师只能创建/编辑本人课程，teacherId 强制本人** |
| GET | `/api/course/queryCourseById/{id}` | 公开 | 填充教师名、分类名；可选登录时返回该用户的 `isCollect` |
| GET | `/api/course/pageIndexQuery` | 公开 | 只取 status=1；热门按 view_count/create_date 倒序前 8，最新按 create_date 倒序前 8；每组 4 个；填充展示字段 |
| POST | `/api/course/pageCourseList` | 公开/可选登录 | 过滤同 list；`queryCollect=true` 时需登录，取该用户已收藏课程；返回嵌套 `list: [[课程×4], ...]`，分页元数据按课程数；填充展示字段与 `isCollect` |
| GET | `/api/course/viewCountIncr/{id}` | 公开 | 原子 `view_count = view_count + 1`；课程不存在 404 |
| GET | `/api/course/subjectPip` | 管理员 | status=1 按二级分类计数 `[{value,name}]` |
| GET | `/api/course/courseViewCount` | 管理员 | status=1 按浏览量倒序前 10，`{titles,counts}`（服务端逆序，适配横向柱状图） |

- 课程无删除接口。
- `price` 保留字段不使用。

#### 6.7.5 章节（`05-视频章节模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/video/saveOrUpdate` | 管理员/教师 | 请求字段同原契约；新增/编辑审计字段；**教师只能操作本人课程的章节** |
| POST | `/api/video/list` | 管理员/教师 | courseId 恒等 + title 模糊；分页；create_date 倒序；**教师只能查本人课程** |
| DELETE | `/api/video/{videoId}` | 管理员/教师 | 逻辑删除；不存在也返回成功；**教师只能删本人课程章节** |
| GET | `/api/video/listVideoByCourseId/{courseId}` | 公开 | 未删除章节，按 `sort` 升序、id 升序 |

- 删除不回收 MinIO 对象（与原系统一致）。
- 视频时长/大小/原始文件名由前端采集后随表单提交。

#### 6.7.6 评论（`06-评论模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/comment/listPageInfo` | 公开 | courseId 必填；create_date 倒序；填充 userName；空数据返回空分页对象 |
| POST | `/api/comment/add` | 登录 | `{comment,courseId}`；非空、≤500 字；user_id=当前用户；校验课程存在 |

#### 6.7.7 点赞（`07-点赞模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/thumbUp/queryThumbUp` | 登录 | `{businessType,businessId}` → `{count,thumbUp}` |
| POST | `/api/thumbUp/add` | 登录 | `{businessType,businessId,thumbUp}`；存在则更新，不存在则插入；取消保留记录；校验课程存在 |

- `businessType=1` 定义为课程点赞。

#### 6.7.8 收藏（`08-收藏模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/api/collect/{courseId}` | 登录 | 返回布尔值 |
| POST | `/api/collect` | 登录 | `{courseId,isCollect}`；查重后插入/更新；校验课程存在 |

- 「我的收藏」复用 `POST /course/pageCourseList` + `queryCollect=true`。
- 学生端补收藏入口（课程卡片、播放页、课程页筛选）。

#### 6.7.9 文件上传（`09-文件上传模块`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/file` | 管理员/教师 | multipart 字段 `file`；返回标准响应，`data` 为 URL |

MinIO 规则：

- 桶 `nb-school`，由 `manage.py init-db` 创建；若不存在则创建，并设置匿名只读策略（`s3:GetObject` on `arn:aws:s3:::nb-school/*`）。
- 对象键：`{yyyy}/{MM}/{dd}/{32位uuid}{原始文件名 basename，截断至 100 字符}`。
- 返回 URL：`{MINIO_PUBLIC_URL}/{bucket}/{key}`。
- 空文件 → 400 `Failed to store empty file.`；扩展名白名单 `jpg/jpeg/png/gif/webp/mp4`；超出限制 → 413。
- 服务端中转（浏览器 → Flask → MinIO），与原件一致；不使用预签名。

#### 6.7.10 菜单与看板（`10-系统菜单与数据看板`）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/api/menu/listAllMenu` | 管理员/教师 | 两级菜单；父 `index=id`、子 `index=parentId-id`；教师仅内容管理 |

- 菜单图标字段存 **ng-zorro 图标名**（如 `setting`、`user`、`appstore`、`read`、`video-camera`、`bar-chart`、`dashboard`），不再使用 Element 类名。
- 菜单 path 改为 `/admin/users`、`/admin/subjects`、`/admin/courses`、`/admin/dashboard`。
- 原「首页」与「数据看板」重复路由合并为一个 `/admin/dashboard`；侧栏保留固定「首页」项指向它。

### 6.8 错误处理

- 自定义 `BusinessError(code, message)`；全局 handler 输出标准响应，HTTP 状态=code。
- 验证错误（缺字段、类型错误）→ 400，message 明确（如 `email 不能为空`）。
- 未捕获异常 → 500，message `系统异常`（日志记录完整堆栈，响应不泄漏）。
- 413 → `{code:413,message:"文件过大"}`。
- 404 路由 → `{code:404,message:"接口不存在"}`。

### 6.9 初始化与种子数据

`manage.py`：

```
python manage.py init-db            # 建库（若不存在）+ create_all + 初始化 MinIO 桶/策略
python manage.py init-db --seed     # 上述 + 种子数据（仅当 sys_user 为空）
```

种子内容：

- 用户：1 个管理员 + 5 个教师 + 30 个学生，`create_date` 分布在 2022-03 多个日期，便于看板折线；所有种子账号密码 `admin123`。
  - 管理员：`admin@gmail.com`
  - 教师示例：`teacher01@example.com` …（姓名用中文示例名）
- 菜单：3 个父菜单 + 4 个子菜单（路径/图标按 §6.7.10）。
- 分类：沿用原示例 9 条（后端/Java/Golang、前端/Css/Vue、数据库/Mysql/Sqlserver）。
- 课程：沿用原示例 23 门（标题、教师、分类、状态、浏览量、创建日期）；`cover` 指向种子生成的占位封面。
- 章节：课程 23 的 3 条记录，`video_source` 为空，供章节管理页演示。
- 评论：课程 23 的 9 条示例；点赞 1 条；收藏 1 条。
- 占位封面：种子时用 Pillow 生成 640×360 纯色/文字图，上传到 `static/course-cover-placeholder.png`，所有种子课程引用该 URL。
- 幂等：重复执行不重复插入；`--seed` 在已有用户时跳过并提示。

### 6.10 后端测试策略

- `conftest.py`：应用工厂使用临时 SQLite 文件库（`StaticPool` 或文件）、`fakeredis.FakeRedis` 注入、`FakeStorage` 替换 MinIO、测试配置关闭真实网络。
- 按模块覆盖：
  - 认证：验证码图片/缓存、登录成功/失败/禁用、一次性验证码、注册+验证码+重复邮箱、登出失效、无 token/坏 token。
  - 权限：学生调管理接口 403；教师课程列表隔离；教师菜单裁剪；教师跨课程编辑/章节操作 403；教师调看板统计 403；教师列表只返回本人。
  - 可选登录：公开接口携带坏 token 仍匿名成功；未登录 `queryCollect` 返回空分页。
  - 用户：列表过滤分页、新增（含密码）、更新（email 不可改）、禁用、改密（旧密码错/改他人）、教师下拉、增长统计。
  - 分类：一级分页、hasChildren、子分类、级联、重名、编辑不改层级。
  - 课程：管理列表、教师过滤、保存校验、公开详情/首页/前台分页嵌套结构、浏览量原子自增、两项统计。
  - 章节：增改查删（逻辑删除）、公开列表排序。
  - 评论：公开分页、登录发布、空内容/超长、空分页结构。
  - 点赞/收藏：状态与切换、唯一性、校验课程存在、queryCollect 联动。
  - 上传：未登录 401、学生 403、空文件 400、成功返回 MinIO URL（FakeStorage 断言 key 规则）。
  - 菜单：管理员/教师/学生三种结果。
  - 通用：响应包装、HTTP 状态、时间毫秒、分页字段。

---

## 7. 前端设计

### 7.1 目录结构

```
frontend/src/app/
├── app.ts / app.html / app.scss       # 仅 <router-outlet>
├── app.config.ts                      # HttpClient+interceptor、Router、animations、i18n、icons
├── app.routes.ts                      # 顶层路由 + 懒加载
├── core/
│   ├── models.ts                      # User/Subject/Course/Video/Comment/Menu/Page<T>/ApiResponse
│   ├── api.service.ts                 # get/post/put/delete，自动 {data} 包装与 data 解包
│   ├── auth.service.ts                # login/logout/userType/user/currentUser 信号
│   ├── auth.interceptor.ts            # Authorization、401 清理跳转、错误消息
│   ├── auth.guard.ts                  # 登录守卫、管理员守卫
│   ├── file.service.ts                # FormData 上传，返回 URL
│   └── format.ts                      # 毫秒时间格式化、角色/状态文案
├── shared/
│   ├── captcha/captcha.ts|html|scss   # 获取/刷新/回传 randomCode+code
│   ├── course-card/                   # 课程卡片 + 收藏按钮 + 占位图
│   └── chart/                         # ECharts 容器（resize/销毁）
├── layout/
│   ├── student-layout/                # 页头/页脚/路由出口
│   └── admin-layout/                  # 侧栏（动态菜单）/顶栏/路由出口
├── pages/
│   ├── student/
│   │   ├── index/                     # 好课推荐 + 最新课程
│   │   ├── courses/                   # 分类 Tab + 搜索 + 分页 + 我的收藏
│   │   ├── video/                     # 播放器 + 目录 + 评论 + 点赞 + 收藏
│   │   ├── login/                     # 登录/注册双 Tab + 验证码
│   │   └── user-center/               # 改密
│   └── admin/
│       ├── login/                     # 管理端登录（验证码）
│       ├── dashboard/                 # 三个 ECharts
│       ├── users/                     # 用户 CRUD/禁用/头像
│       ├── subjects/                  # 两级分类维护（懒加载子表）
│       ├── courses/                   # 课程 CRUD/封面上传/跳章节
│       ├── videos/                    # 章节 CRUD/视频上传/时长采集
│       └── user-center/               # 改密
├── routes/
│   ├── student.routes.ts
│   └── admin.routes.ts
└── public/                            # 占位封面、favicon
```

### 7.2 路由

| 路径 | 区域 | 页面 | 守卫 |
|---|---|---|---|
| `/` | 学生端 | 首页 | 无 |
| `/courses` | 学生端 | 课程列表（支持 `?title=`、`?collect=1`） | 无 |
| `/course/:courseId` | 学生端 | 视频学习页 | 登录（与原系统一致） |
| `/login` | 学生端 | 登录/注册 | 无 |
| `/me` | 学生端 | 个人中心（改密） | 登录 |
| `/admin/login` | 管理端 | 管理登录 | 无 |
| `/admin` | 管理端 | 按角色重定向：管理员→`dashboard`，教师→`courses` | 管理员/教师 |
| `/admin/dashboard` | 管理端 | 数据看板 | 管理员 |
| `/admin/users` | 管理端 | 用户管理 | 管理员 |
| `/admin/subjects` | 管理端 | 课程分类 | 管理员/教师 |
| `/admin/courses` | 管理端 | 课程列表 | 管理员/教师 |
| `/admin/courses/:courseId/videos` | 管理端 | 章节管理 | 管理员/教师 |
| `/admin/me` | 管理端 | 个人中心 | 登录 |

- 学生端与管理端路由文件各自 `loadChildren`，实现懒加载。
- 未登录访问 `/admin/**` → `/admin/login`；已登录学生访问 → `/` 并提示无权限。
- 管理员登录成功 → `/admin/dashboard`；教师登录成功 → `/admin/courses`。
- 顶层 `**` → `/`。

### 7.3 核心服务与拦截器

- `ApiService`：
  - `get<T>(path)`、`post<T>(path, data)`、`put<T>(path, data)`、`delete<T>(path)`。
  - POST/PUT 自动包 `{data}`；成功响应解包返回 `data`。
- `auth.interceptor`：
  - 请求：有 token 时加 `Authorization`。
  - 响应：HTTP 2xx 且 `code===200` 放行；HTTP 错误或 `code!==200` → 用 `NzMessageService` 弹出 `message`（登录页除外），401 清理本地会话并按当前区域跳登录页；然后 `throwError`。
  - 登录失败使用 400，因此不会触发 401 跳转。
- `AuthService`：
  - localStorage keys：`token`、`userType`（`student`/`admin`）、`user`（JSON）。
  - `login(email,passWord,randomCode,code,userType)` → 保存 token + 拉 `/user/detail` + 保存 user。
  - `logout()` 调 `/user/logout`，失败也清理本地。
  - `isLoggedIn`、`isAdmin`（role 1/2）、`currentUser` signal。
- `authGuard` / `adminGuard` 为函数式守卫（`CanActivateFn`）。
- `FileService.upload(file)`：POST `/api/file`（multipart），返回 URL；供 nz-upload 的 `nzCustomRequest` 使用。
- `format.ts`：`formatMillis(ms)` → `YYYY-MM-DD HH:mm`；`roleText`、`statusText`。

### 7.4 页面行为

#### 学生端

- **首页**：两组课程卡片（热门/最新，每行 4 个，扁平渲染）；搜索框跳 `/courses?title=...`；卡片封面缺失时用占位图。
- **课程列表**：一级分类 Tab（首项“全部”）、标题搜索、分页（12/页）；登录后提供「我的收藏」开关（`queryCollect=true`）；卡片含收藏按钮（未登录点击跳登录）。
- **视频页**：需登录；面包屑；课程标题；`<video controls>` 播放选中章节；右侧目录（按 sort），加载后自动选第一集；显示实际章节数；点赞按钮（状态+数量，失败回滚）；收藏按钮；评论区（列表公开、发布需登录、500 字限制、发布后回第 1 页刷新）；浏览量 +1。
- **登录/注册**：双 Tab；登录/注册均带验证码，点击图片刷新；注册成功切登录并预填邮箱；登录成功按 userType 跳转（学生 `/`）。
- **个人中心**：显示姓名；旧密码/新密码/确认密码；6–12 位、两次一致；成功后清表单。

#### 管理端

- **登录**：验证码；成功后拉取菜单存本地，按角色跳转（管理员 `/admin/dashboard`，教师 `/admin/courses`）；管理入口不允许学生账号登录（role=3 → 提示并清理）。
- **布局**：侧栏动态菜单（管理员额外显示固定「首页」指向看板；教师只显示 API 返回的内容管理菜单，图标用 nz-icon）、顶栏用户头像/姓名下拉（个人中心、退出）、「网站」链接指向 `/`。
- **看板**：仅管理员可访问；并行请求三个统计接口；折线（用户增长）、饼图（课程分布）、横向柱状（浏览量 TOP10）；空数据安全渲染。
- **用户管理**：搜索（姓名/邮箱）+ 分页；列：序号/姓名/性别/角色标签/邮箱/手机/注册时间/最近登录/启用状态/操作；新增弹窗含密码（6–12）、性别、角色、邮箱、手机、头像上传；编辑弹窗不含密码、邮箱只读；禁用/启用行内切换。
- **课程分类**：一级表格懒加载二级（展开行内嵌二级表格，首次展开请求 `querySubject`）；新增/编辑弹窗：层级单选（编辑锁定）、一级名称或一级下拉、二级名称、排序；成功后刷新。
- **课程管理**：标题/状态筛选；列：序号/课程名/状态/讲师/分类/课时/添加时间/浏览量/操作；弹窗：两级级联分类、讲师自动完成、标题、状态、课时、封面上传+预览；行内「章节管理」跳转。
- **章节管理**：课程上下文；面包屑；标题筛选；列：序号/章节名/时长/大小/排序/添加时间/播放量/操作；弹窗：名称、排序、视频上传（拖拽，≤1024MB，MP4）、编辑时预览已有视频；选文件读取 size/name/duration；删除二次确认。
- **个人中心**：同学生端改密。

### 7.5 图表

- `chart` 组件：`@Input() option`，`ngAfterViewInit` 初始化 `echarts.init`，`ResizeObserver` 自适应，`ngOnDestroy` dispose。
- 依赖 `echarts`（npm）。
- 看板路由懒加载，避免影响学生端首屏。

### 7.6 样式与图标

- 主色 `#17B3A3`；管理端侧栏深色 `#001529`，学生端浅色页头。
- 使用 ng-zorro 默认字体与间距；课程卡片圆角 8–12px。
- 图标集中注册所需 nz-icon：`setting, user, appstore, read, video-camera, bar-chart, dashboard, home, logout, edit, delete, plus, search, upload, eye, like, star, message, lock, login, menu-fold` 等。
- 响应式：桌面优先，最小支持 1024px；窄屏侧栏可折叠。

### 7.7 前端测试策略

- `ApiService`：GET/POST 包装与解包、错误透传（HttpTestingController）。
- `AuthService`：登录存储、登出清理、isAdmin 判断。
- `auth.interceptor`：注入 Authorization；401 清理并导航；400 弹提示（mock NzMessageService）。
- `auth.guard` / `adminGuard`：有/无 token、学生/管理员角色。
- `format.ts`：毫秒格式化（含 null）。
- 组件冒烟：
  - 学生登录页渲染验证码并提交调用 AuthService。
  - 管理布局按菜单数据渲染菜单项、退出。
  - 用户管理页表格与分页数据绑定（mock ApiService）。
- 图表组件不依赖 canvas 断言，只测 option 传入与销毁逻辑（jsdom 下不实际绘制）。

---

## 8. 相对原系统的偏差清单（必须遵守）

| # | 偏差 | 原因 |
|---|---|---|
| 1 | HTTP 状态与 body `code` 一致；登录失败用 400 | 修复原系统“验证码错误被当作会话过期踢回登录页” |
| 2 | `/captcha` 不返回明文 `code`；TTL 300s、一次性 | 安全 |
| 3 | 登录/注册均校验图形验证码 | 原注册缺口 |
| 4 | 密码用 Werkzeug 强哈希（scrypt）；种子账号 `admin123` | 原 MD5 加盐不安全 |
| 5 | 禁用/删除用户不能登录，已有 token 也失效 | 原缺口 |
| 6 | `/user/add`、`/user/update`、统计接口仅管理员 | 原权限注解缺失 |
| 7 | `/file` 仅管理员/教师，扩展名白名单，标准响应包装 | 原匿名上传且响应缺 code |
| 8 | `/comment/add` 必须登录；评论非空 ≤500 字 | 原匿名评论与空内容 |
| 9 | `updatePassWord` 仅本人 | 原可越权改他人 |
| 10 | 浏览量原子自增；课程不存在 404 | 原读改写丢更新 |
| 11 | 空列表统一返回空分页对象，不返回 null | 前端稳定性 |
| 12 | `listVideoByCourseId` 按 sort 升序 | 原无排序 |
| 13 | `queryCourseById` 填充分类名；`pageIndexQuery` 只取已发布并填充展示字段 | 原展示缺口 |
| 14 | `pageCourseList` 返回 `isCollect`；学生端补收藏 UI | 原收藏模块无入口 |
| 15 | 菜单图标改为 ng-zorro 名称，路径改 `/admin/*`，合并重复看板入口 | 新技术栈/信息架构 |
| 16 | 登录响应 `code=400` 的验证码/账号错误由登录页原地提示；401 才跳登录 | 见 #1 |
| 17 | 分类同父下重名校验；课程保存校验讲师/分类父子一致 | 数据完整性 |
| 18 | 首页搜索框接入课程列表搜索 | 原控件无行为 |
| 19 | 管理端“网站”链接指向本应用 `/` | 单应用合并 |
| 20 | 时间存 UTC、返回毫秒、前端本地化显示 | 统一时区语义 |
| 21 | 教师写操作校验课程归属；教师讲师下拉/教师列表只含本人 | 落实“教师只能维护自己的课程” |
| 22 | 公开接口无效 token 按匿名处理；未登录 `queryCollect` 返回空分页 | 避免公共页面被过期会话踢出 |
| 23 | 字段长度放宽（`pass_word` 255、URL 类 1024 等） | 适配强哈希与 MinIO 长 URL |
| 24 | 管理看板仅管理员；教师登录落到课程列表，侧栏无固定首页 | 与菜单裁剪、统计权限保持一致 |

---

## 9. 本地运行与验证

### 9.1 启动步骤

```bash
# 后端
.venv/bin/pip install -r backend/requirements.txt
cd backend
../.venv/bin/python manage.py init-db --seed
../.venv/bin/python run.py                  # 5000，PORT 可覆盖

# 前端
cd frontend
npm install
npm start                                   # 4200，/api 代理到 5000
```

### 9.2 验收（Definition of Done）

1. `cd backend && ../.venv/bin/python -m pytest -v` 全绿。
2. `cd frontend && npx ng test --watch=false` 全绿；`npx ng build` 成功。
3. 全新 MySQL 上 `manage.py init-db --seed` 可一次成功；MinIO 出现 `nb-school` 桶且匿名可读。
4. 管理端链路：`admin@gmail.com / admin123` 登录 → 用户新增/编辑/禁用 → 分类新增/编辑（二级懒加载）→ 课程新增（上传封面）→ 章节新增（上传视频，时长自动）→ 看板三图有数据。
5. 学生端链路：注册（验证码）→ 登录 → 浏览首页/课程 → 进入章节页播放刚上传视频 → 评论/点赞/收藏 → 我的收藏列表可见 → 改密后重新登录成功。
6. 教师账号登录：落到 `/admin/courses`、侧栏仅内容管理、无看板入口；课程列表仅本人课程；直接调用他人课程/章节写接口返回 403。
7. README 更新：环境、初始化、账号、端口、测试、MinIO 说明。

### 9.3 手工 API 冒烟

- `GET /api/captcha` 返回 dataURL + randomCode。
- 从 Redis 读取 `captcha:{randomCode}` 得到验证码 → 登录拿 token。
- 带 token 调用 `/api/user/detail`、`/api/menu/listAllMenu`。
- `curl -F file=@<图片> -H "Authorization: <token>" http://localhost:5000/api/file` 返回 MinIO URL，浏览器可打开。

---

## 10. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 大视频经 Flask dev server 中转较慢/内存占用 | 仅本地开发；设 1GB 上限；流式 `put_object`（file-like），不整块读入 |
| MinIO 公开 URL 写死 localhost，换机不可用 | `MINIO_PUBLIC_URL` 配置项 |
| Angular 22 与 ng-zorro 22 组件 API 变化 | 先 `ng build` 验证，必要时查本地 node_modules 类型定义 |
| SQLite 测试与 MySQL 行为差异 | 统计/日期分组用可移植写法或 Python 聚合；不依赖 MySQL 方言 |
| ECharts 在 jsdom 下无法绘制 | 图表不进入断言路径；构建与浏览器手工验证 |
| 原素材 404，无法完整复刻视觉效果 | 种子占位封面 + 页面上传真实媒体；README 说明 |
| 单应用体积增大 | 学生/管理路由懒加载；ECharts 仅在看板路由引入 |
| 种子数据密码/本地密钥写进仓库 | 仅本地开发默认值，README 与 `.env.example` 标注生产必须覆盖 |

---

## 11. 留给搭建者的决定

- 具体视觉细节（间距、卡片比例、登录页插画）在不偏离 §7.6 的前提下自定。
- 验证码字体选择（系统字体回退即可）、噪点强度。
- 种子用户姓名/邮箱的具体清单（保证角色与日期分布满足看板）。
- ECharts 配色与标题文案细节。
- 是否补充超出本文列出的测试用例。
- 前端组件拆分粒度（按 §7.1 目录为准，可在内部再拆子组件）。
