# nb_school

智慧教育在线学习平台：把原 Java + Vue 的 wisdom 平台迁移到 **Flask + Angular(ng-zorro)**，对象存储由阿里云 OSS 换成本地 **MinIO**。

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
├── frontend/                # Angular 22 + ng-zorro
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
- 上传：`POST /api/file`（multipart 字段 `file`，管理员/教师），返回 MinIO URL；上限 1GB
- 文件路径：`{yyyy}/{MM}/{dd}/{32位uuid}{文件名}`；桶 `nb-school` 匿名只读

角色：管理员 role=1、教师 role=2、学生 role=3。教师只能维护本人课程/章节；看板统计与用户管理仅管理员。

## 启动前端

```bash
cd frontend
npm install
npm start        # http://localhost:4200，/api 代理到 5000
```

当前前端处于迁移实施阶段；完整的学生端与管理端页面按 `docs/superpowers/plans/2026-12-05-nb-school-frontend.md` 实现。

## 测试

```bash
# 后端（离线：SQLite + fakeredis + FakeStorage）
cd backend && ../.venv/bin/python -m pytest -v

# 前端
cd frontend && npx ng test --watch=false
cd frontend && npx ng build
```

后端测试覆盖 37 个接口、教师隔离、可选登录、验证码一次性、点赞/收藏唯一性、上传边界与端到端业务链。

## 与设计文档的已知偏差

- 错误码：HTTP 状态与 body `code` 一致；登录失败用 400，401 只表示会话失效。
- 验证码不返回明文；注册也校验验证码；密码使用强哈希（非 MD5）。
- 字段长度按新栈放宽（`pass_word` 255、URL 类 1024）。
- 菜单图标为 ng-zorro 名称，路径改为 `/admin/*`；原「首页/数据看板」重复入口合并。
- 公开课程接口对无效 token 按匿名处理；未登录 `queryCollect=true` 返回空分页。

更多细节见迁移设计 §8。
