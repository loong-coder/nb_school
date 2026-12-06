# nb_school

智慧教育在线学习平台：把原 Java + Vue 的 wisdom 平台迁移到 **Flask + Angular(ng-zorro)**，对象存储由阿里云 OSS 换成本地 **MinIO**。后端 37 个接口、学生端与管理端页面均已实现并通过自动化测试。

- 功能规格：`docs/docs/design/00~10-*.md`
- 迁移设计：`docs/superpowers/specs/2026-12-05-wisdom-migration-design.md`
- 实施计划：`docs/superpowers/plans/2026-12-05-nb-school-backend.md`、`...-frontend.md`

## 目录结构

```
nb_school/
├── backend/                 # Flask 后端
│   ├── app/
│   │   ├── api/             # 蓝图：auth/users/subjects/courses/videos/comments/...
│   │   ├── services/        # 业务逻辑
│   │   ├── models.py        # 8 张表
│   │   ├── seed.py          # 演示数据
│   │   └── ...
│   ├── tests/
│   ├── manage.py            # init-db [--seed]
│   ├── run.py               # dev server
│   └── requirements.txt
├── frontend/                # Angular 22 + ng-zorro（单应用双区域）
│   ├── src/app/core/        # 会话、ApiService、拦截器、守卫
│   ├── src/app/shared/      # 验证码、课程卡片、图表、改密表单
│   ├── src/app/layout/      # 学生端/管理端布局
│   ├── src/app/pages/       # 学生端与管理端页面
│   ├── src/app/routes/      # 懒加载路由
│   └── proxy.conf.json      # /api → http://localhost:5000
└── docs/
```

## 环境要求

- Python ≥ 3.15（仓库自带 `.venv`）
- Node ≥ 20 / npm（当前 Node 26、npm 11）
- 本地 MySQL 8.4、Redis、MinIO（配置见下）

## 本地服务

| 服务 | 默认地址 | 账号 | 来源 |
|---|---|---|---|
| MySQL | 127.0.0.1:3306 | root / `Asd5421@` | `/Users/garen/soft/base/docker-compose.yml` |
| Redis | 127.0.0.1:6379 | 无密码 | 同上 |
| MinIO | http://127.0.0.1:9000（控制台 9001） | `minioadmin` / `OpsXlab@2024` | `/Users/garen/soft/minio/docker-compose.yml` |

后端默认值集中在 `backend/app/config.py`；生产环境必须用环境变量覆盖密钥与账号。可参考 `backend/.env.example`（提交到仓库，仅本地开发默认值）。

## 启动后端

```bash
# 首次：安装依赖
.venv/bin/pip install -r backend/requirements.txt

cd backend
# 建库 + 建表 + 初始化 MinIO 桶 + 写入演示数据（幂等）
../.venv/bin/python manage.py init-db --seed

# 启动 dev server
../.venv/bin/python run.py                 # 默认 5000
PORT=5001 ../.venv/bin/python run.py       # 5000 被占用时
```

> macOS 的「隔空播放接收器」常占用 5000 端口。可在 系统设置 → 通用 → 隔空播放与接力 中关闭，或改用 `PORT=5001`，同时修改 `frontend/proxy.conf.json` 的 target。

### 种子账号（密码均为 `admin123`）

| 角色 | 邮箱 |
|---|---|
| 管理员 | `admin@gmail.com` |
| 教师 | `teacher01@example.com` … `teacher05@example.com` |
| 学生 | `student01@example.com` … `student30@example.com` |

种子数据：36 用户、7 菜单、9 分类、23 课程、3 章节、9 评论、1 点赞、1 收藏。课程封面使用 MinIO 中生成的 `static/course-cover-placeholder.png`；原阿里云媒体已 404，不导入。

## 接口约定

- 基址：`/api`
- 请求体：`{"data": {...}}`
- 响应：`{"code": int, "message": str, "data": any}`；HTTP 状态与 `code` 一致
- 时间：毫秒时间戳
- 鉴权：`Authorization: <JWT>`（7 天）；Redis 保存 `TOKEN_{email}`，登出立即失效
- 验证码：5 位、5 分钟一次性、忽略大小写；响应不含明文 code
- 上传（≤5MiB）：`POST /api/file`（multipart 字段 `file`，管理员/教师），返回 MinIO URL；上限 1GB
- 分片上传（>5MiB，前端自动启用）：`POST /api/file/upload/init` → `POST /api/file/upload/chunk`（multipart：`uploadId`/`partNumber`/`file`）→ `POST /api/file/upload/merge`；分片大小由后端返回（默认 5MiB），会话 Redis TTL 24h
- 文件路径：`{yyyy}/{MM}/{dd}/{32位uuid}{文件名}`；桶 `nb-school` 匿名只读

角色：管理员 role=1、教师 role=2、学生 role=3。教师只能维护本人课程/章节；看板统计与用户管理仅管理员。

## 启动前端

```bash
cd frontend
npm install
npm start        # http://localhost:4200，/api 代理到 5000
```

单 Angular 应用包含两个懒加载区域：

| 区域 | 路由 | 页面 |
|---|---|---|
| 学生端 | `/` | 首页：好课推荐 + 最新课程 |
| 学生端 | `/courses` | 课程列表：分类筛选、搜索、分页、我的收藏 |
| 学生端 | `/course/:courseId` | 视频学习：播放器、章节目录、评论、点赞、收藏（需登录） |
| 学生端 | `/login` | 登录/注册（图形验证码） |
| 学生端 | `/me` | 个人中心：修改密码 |
| 管理端 | `/admin/login` | 管理员/教师登录（学生账号被拒绝） |
| 管理端 | `/admin/dashboard` | 数据看板：用户增长折线、课程分布饼图、浏览量 TOP10（仅管理员） |
| 管理端 | `/admin/users` | 用户管理：搜索、分页、新增/编辑、禁用/启用、头像（仅管理员） |
| 管理端 | `/admin/subjects` | 两级课程分类：懒加载子分类、新增/编辑 |
| 管理端 | `/admin/courses` | 课程管理：筛选、新增/编辑、级联分类、讲师、封面上传、章节入口 |
| 管理端 | `/admin/courses/:courseId/videos` | 章节管理：新增/编辑/删除、视频上传、时长/大小采集 |
| 管理端 | `/admin/me` | 个人中心：修改密码 |

教师登录后落到 `/admin/courses`：菜单仅「内容管理」，课程/章节仅本人数据，讲师字段锁定本人。

> 若后端改用 `PORT=5001`，请同步修改 `frontend/proxy.conf.json` 的 target，否则 `/api` 会代理到 5000 失败。

## 测试

```bash
# 后端（离线：SQLite + fakeredis + FakeStorage）
cd backend && ../.venv/bin/python -m pytest -v

# 前端
cd frontend && npx ng test --watch=false
cd frontend && npx ng build
```

后端测试（129 项）覆盖 40 个接口、教师隔离、可选登录、验证码一次性、点赞/收藏唯一性、上传边界与端到端业务链；前端测试（83 项）覆盖核心服务/拦截器/守卫、共享组件与全部学生端/管理端页面。`ng build` 成功；管理端图表（ECharts）在 `/admin` 懒加载块中。

## 与设计文档的已知偏差

- 错误码：HTTP 状态与 body `code` 一致；登录失败用 400，401 只表示会话失效。
- 验证码不返回明文；注册也校验验证码；密码使用强哈希（非 MD5）。
- 字段长度按新栈放宽（`pass_word` 255、URL 类 1024）。
- 菜单图标为 ng-zorro 名称，路径改为 `/admin/*`；原「首页/数据看板」重复入口合并。
- 公开课程接口对无效 token 按匿名处理；未登录 `queryCollect=true` 返回空分页。

更多细节见迁移设计 §8。
