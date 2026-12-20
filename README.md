# nb_school

智慧教育在线学习平台：**Flask + Angular（ng-zorro）** 全栈实现，覆盖学生端与管理端，支持课程浏览、视频学习、学习进度与观看记录、评论/点赞/收藏、后台内容管理、数据看板，以及基于 MinIO 的大文件分片上传。

## 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Python 3.11+、Flask 3、SQLAlchemy 2、MySQL 8、Redis、PyJWT、MinIO、Pillow |
| 前端 | Angular 22、ng-zorro-antd 22、ECharts 6、Vitest |
| 测试 | pytest（SQLite + fakeredis + FakeStorage 离线运行）、Vitest |

## 功能概览

- **统一登录**：图形验证码、JWT 鉴权、Redis 会话失效控制，学生/教师/管理员共用登录入口。
- **学生端**：首页推荐、课程分类与搜索、课程详情、视频播放、章节目录、学习进度与观看记录（单集续播、章节完成状态、课程进度、个人中心「我的学习」、首页「继续学习」）、评论、点赞、收藏、个人中心。
- **管理端**：数据看板（用户增长、课程分布、浏览量 TOP10）、用户管理、两级课程分类、课程管理、章节与视频管理，教师仅能维护本人课程。
- **文件上传**：≤5 MiB 走普通上传；更大文件由前端自动切换为 MinIO 分片上传（init → chunk → merge）。
- **单服务部署**：`make build` 将 Angular 产物复制到 `backend/app/static/`，由 Flask 同时提供 API 与 SPA。

## 目录结构

```text
nb_school/
├── backend/
│   ├── app/
│   │   ├── api/              # REST 蓝图（auth/users/subjects/courses/videos/...）
│   │   ├── services/         # 业务逻辑
│   │   ├── models.py         # SQLAlchemy 模型
│   │   ├── storage.py        # MinIO 存储与分片上传
│   │   ├── seed.py           # 演示数据
│   │   └── config.py         # 配置（支持 .env 覆盖）
│   ├── tests/                # pytest 测试
│   ├── manage.py             # init-db [--seed]
│   ├── run.py                # 开发服务器
│   └── requirements.txt
├── frontend/
│   ├── src/app/core/         # 会话、API、拦截器、守卫
│   ├── src/app/shared/       # 验证码、课程卡片、图表、改密表单
│   ├── src/app/layout/       # 学生端 / 管理端布局
│   ├── src/app/pages/        # 页面组件
│   ├── src/app/routes/       # 懒加载路由
│   ├── src/tests/            # 前端单元测试
│   └── proxy.conf.json       # 开发代理：/api → http://127.0.0.1:5000
└── Makefile                  # 构建 / 启动 / 清理
```

## 环境要求

- Python 3.11+（开发环境为 3.15）
- Node.js 20+ / npm（开发环境为 Node 26、npm 11）
- MySQL 8、Redis、MinIO
- 可选：GNU Make（用于一键构建与启动）

## 快速开始

### 1. 准备后端环境

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt

# 复制配置模板，按实际环境修改数据库 / Redis / MinIO 连接信息
cp backend/.env.example backend/.env
```

启动 MySQL、Redis、MinIO（可使用 Docker Compose 或本机服务），然后初始化数据库与演示数据：

```bash
cd backend
../.venv/bin/python manage.py init-db --seed
```

`init-db --seed` 会创建数据库、建表、确保 MinIO 桶存在并写入演示数据；重复执行是幂等的。已有数据库升级代码后重新执行 `manage.py init-db` 可补齐新增数据表（幂等）。

启动后端：

```bash
cd backend
../.venv/bin/python run.py              # http://127.0.0.1:5000
PORT=5001 ../.venv/bin/python run.py    # 自定义端口
```

### 2. 启动前端开发服务器

```bash
cd frontend
npm ci
npm start                                # http://localhost:4200
```

开发服务器通过 `frontend/proxy.conf.json` 将 `/api` 代理到 `http://127.0.0.1:5000`。如后端改用其他端口，请同步修改该文件。

### 3. 单服务运行（Flask 托管前端）

```bash
make build    # 构建 Angular 并复制到 backend/app/static/
make serve    # 启动 Flask，访问 http://127.0.0.1:5000
```

其他 Makefile 目标：

| 目标 | 作用 |
|---|---|
| `make build` | 安装前端依赖、构建前端、复制产物到 `backend/app/static/` |
| `make run` | `build` + 启动 Flask |
| `make serve` | 直接启动 Flask（需先构建） |
| `make dev` | 并行启动后端 dev server 与 Angular dev server |
| `make clean` | 删除前端构建产物与 `backend/app/static/` |

## 演示账号

密码均为 `admin123`：

| 角色 | 账号 |
|---|---|
| 管理员 | `admin@gmail.com` |
| 教师 | `teacher01@example.com` … `teacher05@example.com` |
| 学生 | `student01@example.com` … `student30@example.com` |

种子数据包含 36 个用户、7 个菜单、9 个课程分类、23 门课程、3 个章节、9 条评论，以及点赞/收藏数据各 1 条、学习记录 2 条（归属 student01）。

## API 约定

- 基址：`/api`，共 43 个路由。
- 请求体：`{"data": {...}}`。
- 响应：`{"code": int, "message": str, "data": any}`，HTTP 状态码与 `code` 一致。
- 时间：毫秒时间戳。
- 鉴权：`Authorization: <JWT>`（默认 7 天）；Redis 保存 `TOKEN_{email}`，登出后立即失效。
- 验证码：5 位、5 分钟有效、一次性、忽略大小写；响应中不返回明文验证码。
- 上传：普通上传 `POST /api/file`（multipart 字段 `file`）；大文件使用 `POST /api/file/upload/init` → `POST /api/file/upload/chunk` → `POST /api/file/upload/merge`。
- 学习进度：`POST /api/learn/report`（上报单集进度，进度单调不减）、`GET /api/learn/courseProgress/<courseId>`（课程进度与单集状态）、`GET /api/learn/myCourses`（我的学习列表），均需登录。
- 文件路径：`{yyyy}/{MM}/{dd}/{32位uuid}{文件名}`，MinIO 桶默认匿名只读。

角色：管理员 `role=1`、教师 `role=2`、学生 `role=3`。教师只能维护本人课程/章节；看板统计与用户管理仅管理员可用。

## 测试

```bash
# 后端：183 项（离线使用 SQLite + fakeredis + FakeStorage）
cd backend && ../.venv/bin/python -m pytest -v

# 前端：147 项
cd frontend && npx ng test --watch=false

# 前端生产构建
cd frontend && npm run build
```

## 配置说明

后端配置集中在 `backend/app/config.py`，可通过 `backend/.env` 覆盖。主要环境变量：

| 变量 | 说明 |
|---|---|
| `SECRET_KEY` / `JWT_SECRET` | Flask 与 JWT 密钥，生产环境必须修改 |
| `MYSQL_HOST` / `MYSQL_PORT` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` | MySQL 连接 |
| `REDIS_URL` | Redis 连接地址 |
| `MINIO_ENDPOINT` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `MINIO_BUCKET` | MinIO 连接与桶名 |
| `MINIO_PUBLIC_URL` | 文件公开访问前缀 |
| `MAX_CONTENT_LENGTH` | 单次请求上限（默认 1 GiB） |
| `UPLOAD_CHUNK_SIZE` | 分片大小（默认 5 MiB） |
| `UPLOAD_SESSION_TTL_SECONDS` | 分片会话 TTL（默认 24 小时） |

> 生产环境请务必通过环境变量或 `.env` 覆盖全部密钥与数据库/对象存储账号，不要使用仓库中的开发默认值。

## 说明

- `frontend/dist/`、`backend/app/static/`、`node_modules/`、`.venv/`、`__pycache__/` 等均为构建/运行产物，已在 `.gitignore` 中忽略。
- 本项目仓库仅保留后端 Python 与前端 Angular 源码及必要配置；设计文档、实施计划与本地 IDE/助手配置不入库。
- 项目使用 Apache License 2.0，详见 `LICENSE`。
