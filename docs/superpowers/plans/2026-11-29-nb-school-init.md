# nb_school 最小骨架初始化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 nb_school/ 下初始化可运行的 Flask 后端 + Angular(ng-zorro) 前端最小骨架，前端页面通过 dev proxy 调用后端 `/api/hello` 并显示结果。

**Architecture:** monorepo：`backend/`（Flask 应用工厂 + api 蓝图）+ `frontend/`（Angular standalone + ng-zorro），开发期前后端独立启动，`/api` 由 Angular dev server 的 proxy 转发到 5000。

**Tech Stack:** Python 3.14 + Flask>=3.1.1 + pytest；Node 26 + Angular（`npx @angular/cli@latest`）+ ng-zorro-antd@latest；npm

**Spec:** docs/superpowers/specs/2026-11-29-nb-school-init-design.md

## Global Constraints

- 后端依赖装入现有 `.venv`（Python 3.14.8），命令用 `.venv/bin/pip` / `.venv/bin/python`
- Flask 后端默认端口 5000；`PORT` 环境变量可覆盖（`run.py` 读取）
- 前端 dev server 端口 4200；`/api` 经 `proxy.conf.json` 转发到 `http://localhost:5000`
- Angular CLI 一律用 `npx`，不全局安装
- 依赖取最新稳定版（`@latest`）；若 `ng-zorro-antd@latest` 与生成的 Angular 主版本不兼容，按 ng-zorro 官方兼容表降级
- 接口契约：`GET /api/hello` → 200 `{"message": "Hello from Flask!"}`
- 非目标：数据库、登录/权限、部署配置、业务页面
- 每次提交消息末尾加 `Co-Authored-By: Claude Code <noreply@anthropic.com>`

## Review Focus

以下输入/失败模式最可能在实际使用中咬人，已各自钉到任务中：

1. **macOS AirPlay Receiver 占用 5000 端口** → 后端启动报 "Address already in use"。预期：`run.py` 读 `PORT` 环境变量，README 说明此坑。→ 钉到 Task 4 步骤 1、5。
2. **Angular CLI 在已存在仓库内自建 git / 在非空目录报错** → `ng new` 必须带 `--skip-git`，且 `frontend/` 目录必须不存在。→ 钉到 Task 3 步骤 1。
3. **不带 proxy 启动前端时 `/api` 404** → `npm start` 脚本固定带 `--proxy-config proxy.conf.json`。→ 钉到 Task 4 步骤 3。
4. **Python 3.14 与 Flask 版本兼容性** → requirements 固定 `Flask>=3.1.1`（首个支持 3.14 的系列），Task 2 的测试运行即验证。→ 钉到 Task 2 步骤 2。
5. **ng-zorro 与 Angular 主版本不匹配导致编译/样式错误** → Task 3 用 `ng test` + `ng build` 双验证；不兼容时按官方兼容表降级。→ 钉到 Task 3 步骤 7。

---

### Task 1: 仓库初始化

**Files:**
- Create: `.gitignore`
- Delete: `main.py`（PyCharm 示例样板，被真实后端取代；结构按已批准设计不含根目录 main.py）
- 已存在（本计划开始时写入）: `docs/superpowers/specs/2026-11-29-nb-school-init-design.md`

**Interfaces:**
- Produces: 一个可提交的 git 仓库（供后续任务的 Commit 步骤使用）

- [ ] **Step 1: git init 并检查 git 身份**

Run: `git init && git config user.email`
Expected: 若 user.email 为空，跳过后续所有 Commit 步骤并在最终报告中说明（不伪造身份）。

- [ ] **Step 2: 写根 `.gitignore`**

内容（逐字）：

```
.venv/
__pycache__/
*.pyc
.idea/
node_modules/
dist/
.DS_Store
```

- [ ] **Step 3: 删除 `main.py`**

Run: `rm main.py`

- [ ] **Step 4: 提交**

```bash
git add .gitignore docs/
git commit -m "chore: init repo with gitignore and design doc

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

### Task 2: Flask 后端

**Files:**
- Create: `backend/requirements.txt`, `backend/app/__init__.py`, `backend/app/config.py`, `backend/app/api/__init__.py`, `backend/app/api/hello.py`, `backend/run.py`
- Test: `backend/tests/test_hello.py`

**Interfaces:**
- Produces: `create_app() -> Flask`（工厂，注册 api 蓝图）；`api_bp`（Blueprint，url_prefix="/api"）；`GET /api/hello` 返回 `{"message": "Hello from Flask!"}`；`run.py` 为 dev server 入口（`host="127.0.0.1"`, `port=int(os.environ.get("PORT", "5000"))`, `debug=True`）

- [ ] **Step 1: 写 `backend/requirements.txt` 并装入现有 .venv**

内容（逐字）：

```
Flask>=3.1.1
pytest>=8.0
```

Run: `.venv/bin/pip install -r backend/requirements.txt`
Expected: 安装成功，无报错。

- [ ] **Step 2: 写失败测试 `backend/tests/test_hello.py`**

```python
import pytest
from app import create_app


@pytest.fixture()
def client():
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def test_hello_returns_json_message(client):
    resp = client.get("/api/hello")
    assert resp.status_code == 200
    assert resp.get_json() == {"message": "Hello from Flask!"}
```

- [ ] **Step 3: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/python -m pytest -v`
Expected: FAIL（`ModuleNotFoundError: No module named 'app'`）

- [ ] **Step 4: 实现后端四个文件**

- `backend/app/config.py`：`class Config:` 含 `DEBUG = True`
- `backend/app/api/__init__.py`：`api_bp = Blueprint("api", __name__, url_prefix="/api")`，文件末尾 `from . import hello` 注册路由
- `backend/app/api/hello.py`：`@api_bp.get("/hello")` 返回 `{"message": "Hello from Flask!"}`
- `backend/app/__init__.py`：`create_app()` 创建 `Flask(__name__)`、`app.config.from_object(Config)`、`app.register_blueprint(api_bp)` 并返回
- `backend/run.py`：`app = create_app()`；`if __name__ == "__main__":` 时 `app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5000")), debug=True)`

- [ ] **Step 5: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/python -m pytest -v`
Expected: PASS（1 passed）

- [ ] **Step 6: 提交**

```bash
git add backend/
git commit -m "feat: add Flask backend with /api/hello endpoint

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

### Task 3: Angular 前端脚手架

**Files:**
- Create（生成）: `frontend/`（`ng new` 产物）
- Modify: `frontend/package.json`（start 脚本）、`frontend/angular.json`（styles）、`frontend/src/app/app.config.ts`（providers）
- Create: `frontend/proxy.conf.json`, `frontend/src/app/hello.service.ts`, `frontend/src/app/app.component.ts`, `frontend/src/app/app.component.html`
- Test: `frontend/src/app/hello.service.spec.ts`, `frontend/src/app/app.component.spec.ts`（重写 ng new 生成的同名默认 spec）

**Interfaces:**
- Consumes: `GET /api/hello` → `{"message": string}`（Task 2）
- Produces: `HelloResponse = { message: string }`（在 hello.service.ts 导出）；`HelloService.getHello(): Observable<HelloResponse>`；`npm start` = dev server + proxy；`npx ng test --watch=false`、`npx ng build` 通过

- [ ] **Step 1: 生成 Angular 应用**

前置检查：`frontend/` 不存在。

Run: `npx -y @angular/cli@latest new frontend --skip-git --style=scss --ssr=false --defaults`
Expected: 生成成功（standalone、无 routing）。内部 npm install 可能耗时 2–8 分钟；若超过前台 10 分钟限制，改为后台运行并等待完成通知。

- [ ] **Step 2: 安装 ng-zorro**

Run: `cd frontend && npm install ng-zorro-antd@latest`
Expected: 安装成功。

- [ ] **Step 3: 接线配置**

- `frontend/package.json`：`"start"` 改为 `"ng serve --proxy-config proxy.conf.json"`
- `frontend/angular.json`：`projects.frontend.architect.build.options.styles` 追加 `"node_modules/ng-zorro-antd/ng-zorro-antd.min.css"`
- `frontend/src/app/app.config.ts`：在生成的基础上追加三个 provider —— `provideHttpClient()`、`provideAnimationsAsync()`（来自 `@angular/platform-browser/animations/async`）、`provideNzI18n(zh_CN)`（来自 `ng-zorro-antd/i18n`）；保留 ng new 生成的其余 providers
- `frontend/proxy.conf.json`：

```json
{
  "/api": {
    "target": "http://localhost:5000",
    "secure": false,
    "changeOrigin": true
  }
}
```

- [ ] **Step 4: 写失败测试**

`frontend/src/app/hello.service.spec.ts`：

```ts
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { HelloService, HelloResponse } from './hello.service';

describe('HelloService', () => {
  let service: HelloService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(HelloService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('GET /api/hello 并返回 message', () => {
    let result: HelloResponse | undefined;
    service.getHello().subscribe(r => (result = r));
    const req = httpMock.expectOne('/api/hello');
    expect(req.request.method).toBe('GET');
    req.flush({ message: 'Hello from Flask!' });
    expect(result).toEqual({ message: 'Hello from Flask!' });
  });
});
```

`frontend/src/app/app.component.spec.ts`（重写默认 spec）：

```ts
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AppComponent } from './app.component';
import { HelloService } from './hello.service';

describe('AppComponent', () => {
  it('点击按钮后显示后端返回的消息', async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [{ provide: HelloService, useValue: { getHello: () => of({ message: 'Hello from Flask!' }) } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Hello from Flask!');
  });
});
```

- [ ] **Step 5: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL（`hello.service` 不存在 / 模板无 button 且无消息文本）

- [ ] **Step 6: 实现 service 与组件**

- `frontend/src/app/hello.service.ts`：导出 `interface HelloResponse { message: string }`；`@Injectable({ providedIn: 'root' })` 的 `HelloService`，`getHello(): Observable<HelloResponse>` 用 `inject(HttpClient)` 请求 `'/api/hello'`（相对路径，走 proxy）
- `frontend/src/app/app.component.ts`：`imports: [NzButtonModule]`；`inject(HelloService)`；`readonly message = signal('')`；`onFetch(): void` 订阅 `getHello()` 并把 `res.message` set 进 signal
- `frontend/src/app/app.component.html`：`<button nz-button nzType="primary" (click)="onFetch()">调用后端</button>` + `@if (message()) { <p>后端返回：{{ message() }}</p> }`

- [ ] **Step 7: 测试与构建双验证**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS（2 specs）

Run: `cd frontend && npx ng build`
Expected: 构建成功无错误（同时验证 ng-zorro 样式与 providers 接线）。若 ng-zorro 与 Angular 主版本不兼容导致失败，按官方兼容表降级 ng-zorro 版本后重跑两步。

- [ ] **Step 8: 提交**

```bash
git add frontend/
git commit -m "feat: scaffold Angular frontend with ng-zorro and hello page

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

### Task 4: 全链路验证 + README

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: Task 2（后端 dev server）、Task 3（前端 dev server + proxy）
- Produces: 全链路可运行的工作区 + 启动文档

- [ ] **Step 1: 检查 5000 端口**

Run: `lsof -nP -i :5000`
Expected: 空输出 → 用 5000 继续；若被 AirPlay 等占用 → 本任务验证用 `PORT=5001` 启动后端，并在 README 中说明（Review Focus 1）。

- [ ] **Step 2: 启动后端并验证**

Run（后台）: `cd backend && ../.venv/bin/python run.py`

Run: `curl -s http://localhost:5000/api/hello`
Expected: `{"message": "Hello from Flask!"}`

- [ ] **Step 3: 启动前端并验证 proxy 全链路**

Run（后台）: `cd frontend && npm start`（等待 dev server ready）

Run: `curl -s http://localhost:4200/api/hello`
Expected: `{"message": "Hello from Flask!"}`（证明 proxy 生效，Review Focus 3）

Run: `curl -s -o /dev/null -w "%{http_code}" http://localhost:4200/`
Expected: `200`

- [ ] **Step 4: 停止两个 dev server**

用后台任务工具停掉 Task 4 步骤 2、3 启动的进程。

- [ ] **Step 5: 写 `README.md`**

内容要点（中文）：
- 项目简介与目录结构
- 后端：`.venv/bin/pip install -r backend/requirements.txt` → `cd backend && ../.venv/bin/python run.py`（默认 5000；被占用时 `PORT=5001 ../.venv/bin/python run.py`，并提示 macOS AirPlay Receiver 常占 5000 及其关闭方法）
- 前端：`cd frontend && npm install && npm start`（4200，/api 自动代理到 5000；proxy 目标端口若改过需同步 `proxy.conf.json`）
- 测试命令：后端 pytest、前端 `npx ng test --watch=false`

- [ ] **Step 6: 提交**

```bash
git add README.md
git commit -m "docs: add README with startup instructions

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```
