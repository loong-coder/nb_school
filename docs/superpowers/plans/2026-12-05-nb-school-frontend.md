# nb_school 前端迁移（Angular + ng-zorro）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 Angular 22 应用内实现学生端与管理端全部页面，调用 Flask `/api` 接口，覆盖登录/注册、课程浏览与播放、评论/点赞/收藏、用户/分类/课程/章节管理、数据看板与改密。

**Architecture:** 单 Angular standalone 应用，两个懒加载区域：学生端 `/` 与 `src/app/routes/student.routes.ts`，管理端 `/admin` 与 `src/app/routes/admin.routes.ts`。核心层提供会话存储、ApiService（自动包装 `{data}`/解包）、HTTP 拦截器、路由守卫、菜单与上传服务；页面使用 ng-zorro，图表使用 ECharts。

**Tech Stack:** Angular 22.3、ng-zorro-antd 22.2、TypeScript 6、RxJS 7.8、ECharts、Vitest（Angular unit-test builder）、Node 26/npm 11。

**Spec:** `docs/superpowers/specs/2026-12-05-wisdom-migration-design.md`
后端计划/契约：`docs/superpowers/plans/2026-12-05-nb-school-backend.md`、`docs/docs/design/00~10`。

## Global Constraints

- 前端命令在 `frontend/` 下执行；CLI 用 `npx`，不全局安装。
- 单应用：学生端路由 `/`、`/courses`、`/course/:courseId`、`/login`、`/me`；管理端 `/admin/**`。
- API 基址 `/api`，开发期走 `proxy.conf.json` 到 `http://localhost:5000`。
- POST/PUT JSON 一律由 `ApiService` 包装为 `{data: payload}`；服务层解包响应 `data`。
- 响应 `{code,message,data}`；HTTP 状态与 code 一致；登录失败 400，会话失效 401，无权限 403。
- localStorage keys：`token`、`userType`（`student`/`admin`）、`user`（JSON）、`adminMenus`（菜单缓存）。
- 时间字段为毫秒时间戳，显示格式 `YYYY-MM-DD HH:mm`；空值显示空字符串。
- 主色 `#17B3A3`；管理端侧栏深色；中文界面。
- 管理端仅管理员/教师；数据看板与用户管理仅管理员（role=1）；教师只看到内容管理菜单、只能操作本人课程。
- 公开页面带过期 token 不应崩溃；登录页失败原地提示，不跳转。
- 组件均为 standalone；学生/管理路由文件用 `loadChildren` 懒加载。
- 测试命令：`npx ng test --watch=false`；构建命令：`npx ng build`。
- 测试不得依赖真实后端；HTTP 层用 `provideHttpClientTesting` 或 mock `ApiService`。
- 每次提交消息末尾加 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。

## Review Focus

1. **空数据页面**：看板三个接口返回空数组、课程列表 total=0、评论为空、无章节时，页面必须正常渲染而不是抛错。→ Task 5/6/7 测试 `renders empty groups safely`、`shows empty state when no chapters`、`dashboard handles empty stats`。
2. **视频元数据读取失败**：浏览器读不出本地视频时长时，`duration` 为 null 仍必须能保存章节，size/原始文件名照常提交。→ Task 11 测试 `saves with null duration when metadata fails`。
3. **上传失败/取消**：封面上传失败或用户取消时，表单已有 URL/预览不能被清空或写坏；只有成功回调才更新 URL。→ Task 8/10/11 测试 `upload error keeps previous avatar`、`upload success sets cover url`、`video upload failure keeps previous source`。
4. **过期/失效 token**：受保护页面被 401 时清会话并跳对应登录页；公开页面不应因坏 token 崩溃或循环跳转。→ Task 1 测试 `401 clears session and navigates by area`；Task 5 测试 `public pages tolerate bad token responses`。
5. **教师界面权限**：教师登录后落到课程列表、侧栏无看板/用户管理、课程表单讲师锁定本人；直接输入 `/admin/users` 被守卫重定向。→ Task 2/7/10 测试 `teacher hides admin-only menus`、`teacher lands on courses`、`teacher course form locks teacher`。

---

### Task 1: 核心层（会话、API、拦截器、守卫、格式、模型、菜单、上传）

**Files:**
- Modify: `frontend/package.json`（加 `echarts`）
- Create: `frontend/src/app/core/models.ts`
- Create: `frontend/src/app/core/session.ts`
- Create: `frontend/src/app/core/format.ts`
- Create: `frontend/src/app/core/format.spec.ts`
- Create: `frontend/src/app/core/api.service.ts`
- Create: `frontend/src/app/core/api.service.spec.ts`
- Create: `frontend/src/app/core/auth.service.ts`
- Create: `frontend/src/app/core/auth.service.spec.ts`
- Create: `frontend/src/app/core/auth.interceptor.ts`
- Create: `frontend/src/app/core/auth.interceptor.spec.ts`
- Create: `frontend/src/app/core/auth.guard.ts`
- Create: `frontend/src/app/core/auth.guard.spec.ts`
- Create: `frontend/src/app/core/menu.service.ts`
- Create: `frontend/src/app/core/file.service.ts`
- Create: `frontend/src/app/core/file.service.spec.ts`
- Modify: `frontend/src/app/app.config.ts`（注册拦截器与图标）
- Modify: `frontend/src/styles.scss`
- Delete: `frontend/src/app/hello.service.ts`、`frontend/src/app/hello.service.spec.ts`

**Interfaces:**
- Produces:
  - `models.ts` 类型：`ApiResponse<T>`, `Page<T>`, `User`, `Captcha`, `LoginPayload`, `LoginResult`, `Subject`, `SubjectCascader`, `Course`, `CourseIndex`, `Video`, `Comment`, `Menu`, `TeacherOption`, `UserGrowth`, `SubjectPip`, `CourseViewCount`。
  - `session.ts`：`getToken(): string | null`、`getUserType(): 'student' | 'admin' | null`、`getStoredUser(): User | null`、`saveSession(token, userType, user?)`、`saveUser(user)`、`clearSession()`、`getCachedMenus(): Menu[]`、`saveCachedMenus(menus)`、`clearCachedMenus()`。
  - `format.ts`：`formatMillis(ms: number | null | undefined): string`、`roleText(role: number): string`、`statusText(status: number): string`、`genderText(gender: boolean | null | undefined): string`。
  - `ApiService`：`get<T>(path: string): Observable<T>`、`post<T>(path: string, data?: unknown): Observable<T>`、`put<T>(path: string, data?: unknown): Observable<T>`、`delete<T>(path: string): Observable<T>`。
  - `AuthService`：signal `user: Signal<User | null>`、`userType`、`isLoggedIn(): boolean`、`isAdmin(): boolean`、`isSuperAdmin(): boolean`、`login(payload: LoginPayload, userType: 'student' | 'admin'): Observable<User>`、`logout(): void`、`refreshUser(): Observable<User>`、`ensureUser(): Observable<User | null>`、`clearSession(): void`。
  - `authInterceptor: HttpInterceptorFn`。
  - `authGuard`、`adminGuard`、`adminOnlyGuard`（均为 `CanActivateFn`）。
  - `MenuService`：`menus: Signal<Menu[]>`、`load(): void`、`loadFromCache(): void`、`clear(): void`。
  - `FileService.upload(file: File): Observable<string>`。
  - 注册图标：`SettingOutline, UserOutline, AppstoreOutline, ReadOutline, VideoCameraOutline, BarChartOutline, DashboardOutline, HomeOutline, LogoutOutline, EditOutline, DeleteOutline, PlusOutline, SearchOutline, UploadOutline, EyeOutline, LikeOutline, StarOutline, MessageOutline, LockOutline, LoginOutline, MenuFoldOutline, TeamOutline, TagsOutline, PlayCircleOutline`。

- [ ] **Step 1: 安装 echarts**

Run: `cd frontend && npm install echarts`
Expected: `package.json` 出现 `echarts`，安装成功。

- [ ] **Step 2: 写失败测试（核心层）**

`format.spec.ts`：
```ts
import { formatMillis, roleText, statusText } from './format';
it('formats millis and null', () => {
  expect(formatMillis(null)).toBe('');
  expect(formatMillis(Date.UTC(2022, 2, 1, 12, 0))).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});
it('maps role/status text', () => {
  expect(roleText(1)).toBe('管理员');
  expect(roleText(2)).toBe('老师');
  expect(roleText(3)).toBe('学生');
  expect(statusText(1)).toBe('已发布');
  expect(statusText(2)).toBe('未发布');
});
```
> `formatMillis` 使用本地 Date 显示；断言只校验格式与 null 空串，避免时区依赖。

`api.service.spec.ts`：
```ts
it('post wraps data and unwraps response data', () => {
  let result: Page<User> | undefined;
  service.post<Page<User>>('/user/list', { pageNum: 1 }).subscribe(r => (result = r));
  const req = httpMock.expectOne('/api/user/list');
  expect(req.request.method).toBe('POST');
  expect(req.request.body).toEqual({ data: { pageNum: 1 } });
  req.flush({ code: 200, message: 'success', data: { total: 0, list: [] } });
  expect(result?.total).toBe(0);
});
```

`auth.service.spec.ts`：登录先 POST `/api/user/login` 再 GET `/api/user/detail`；断言 localStorage 三个 key 与 `isAdmin()`；学生角色 `isAdmin()===false`；`logout()` 清理。

`auth.interceptor.spec.ts`：
- 有 token 时请求头 `Authorization` 等于 token；
- 返回 401 时调用 `clearSession`（通过 localStorage 为空断言）并 `router.navigate(['/admin/login'])`（当前 URL `/admin/users`）；
- 400 时调用 `NzMessageService.error('验证码错误')` 并继续抛错；
- HTTP 200 但 body `code=400` 时同样抛错并提示（防代理/服务端包装差异）。

`auth.guard.spec.ts`：无 token → `authGuard` 返回 UrlTree `/login`；有 token 但 role=3 → `adminGuard` 返回 `/`；role=2 → true；role=2 访问 `adminOnlyGuard` → `/admin/courses`。

`file.service.spec.ts`：`upload(new File(['x'], 'a.png'))` 发出 `POST /api/file`，body 为 FormData 且含 `file`；flush `{code:200,data:'http://x/y'}` → 返回 URL。

- [ ] **Step 3: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL（模块不存在）

- [ ] **Step 4: 实现 `models.ts`**

```ts
export interface ApiResponse<T> { code: number; message: string; data: T; }
export interface Page<T> {
  total: number; list: T[]; pageNum: number; pageSize: number; size: number; pages: number;
  hasNextPage: boolean; hasPreviousPage: boolean; isFirstPage: boolean; isLastPage: boolean;
}
export interface User {
  id: number; name: string; email: string; gender: boolean; role: number; phoneNo: string;
  disable: boolean; avatar: string | null; registerDate: number | null;
  lastLoginDate: number | null; updateDate: number | null;
}
export interface Captcha { captchaImg: string; randomCode: string; }
export interface LoginPayload { email: string; passWord: string; randomCode: string; code: string; }
export interface LoginResult { token: string; }
export interface Subject {
  id: number; parentId: number; parentName?: string; title: string; sort: number;
  createUserId?: number; createUserName?: string; createDate?: number;
  updateUserId?: number; updateUserName?: string; updateDate?: number; hasChildren?: boolean;
}
export interface SubjectCascader { value: number; label: string; children?: SubjectCascader[]; }
export interface Course {
  id: number; teacherId: number; subjectId: number; subjectParentId: number; title: string;
  price?: number | null; lessonNum: number | null; cover: string | null; viewCount: number | null;
  status: number; createDate: number | null; updateDate: number | null;
  teacherName?: string; subjectName?: string; subjectParentName?: string; createUserName?: string;
  isCollect?: boolean;
}
export interface CourseIndex {
  popularEduCourseDtos: Course[][];
  newestEduCourseDtos: Course[][];
}
export interface Video {
  id: number; courseId: number; title: string; videoSource: string | null;
  videoOriginalName: string | null; sort: number | null; playCount: number | null;
  duration: number | null; size: number | null; deleted?: boolean;
  createDate?: number | null; updateDate?: number | null;
}
export interface Comment {
  id: number; courseId: number; userId: number; userName: string; comment: string;
  createDate: number | null;
}
export interface Menu {
  id: number; parentId: number; index: string; layer: number; title: string;
  path: string | null; icon: string | null; disable: boolean; children: Menu[];
}
export interface TeacherOption { id: number; value: string; }
export interface UserGrowth { times: string[]; series: number[]; }
export interface SubjectPip { value: number; name: string; }
export interface CourseViewCount { titles: string[]; counts: number[]; }
```

- [ ] **Step 5: 实现 `session.ts` 与 `format.ts`**

- `session.ts` 只用 localStorage，不注入 Angular（避免拦截器 ↔ AuthService 循环依赖）；解析 `user` 时 try/catch。
- `format.ts` 用 `new Date(ms)` 本地时间格式化为 `YYYY-MM-DD HH:mm`；null/undefined 返回 `''`。

- [ ] **Step 6: 实现 `ApiService`**

`base = '/api'`；GET 直接 `http.get<ApiResponse<T>>(base + path)`；POST/PUT body `{data}`；DELETE；统一 `.pipe(map(r => r.data))`。

- [ ] **Step 7: 实现 `AuthService`**

- `user` signal 初始为 `getStoredUser()`；`userType` signal 初始为 `getUserType()`。
- `login(payload, userType)`：
  1. `api.post<LoginResult>('/user/login', payload)`；
  2. 先 `saveSession(token, userType)`（让后续 detail 请求带上 token）；
  3. `api.get<User>('/user/detail')`，`saveUser(user)`、set signal；返回 user。
- `logout()`：若有 token，`api.post<boolean>('/user/logout', {}).subscribe({next/error: clear})`，并立即 `clearSession()`；`MenuService` 缓存由调用方清理或在此通过 `clearCachedMenus()`。
- `ensureUser()`：有 user 返回 `of(user)`；无 token 返回 `of(null)`；否则 `refreshUser()` 并 `catchError(() => of(null))`。

- [ ] **Step 8: 实现 `authInterceptor`**

- `const token = getToken(); const req2 = token ? req.clone({ setHeaders: { Authorization: token } }) : req;`
- 成功响应先校验 body：`map(res => { const body = res.body as ApiResponse<unknown> | null; if (body && body.code !== 200) { throw new HttpErrorResponse({ status: body.code, error: body }); } return res; })`。
- `catchError((err: HttpErrorResponse) => { const body = err.error as ApiResponse<unknown> | null; const code = body?.code ?? err.status; if (code === 401) { clearSession(); inject(Router).navigate([inject(Router).url.startsWith('/admin') ? '/admin/login' : '/login']); } else if (code !== 0) { inject(NzMessageService).error(body?.message || '系统异常'); } return throwError(() => err); })`
- 在 `app.config.ts` 用 `provideHttpClient(withInterceptors([authInterceptor]))`。

- [ ] **Step 9: 实现守卫**

- `authGuard`：`auth.isLoggedIn() ? true : router.createUrlTree(['/login'])`。
- `adminGuard`：无 token → `/admin/login`；有 token 无 user → `auth.ensureUser().pipe(map(u => u && (u.role === 1 || u.role === 2) ? true : router.createUrlTree([u ? '/' : '/admin/login'])), catchError(...))`；有 user 且 role 1/2 → true；否则 `/`。
- `adminOnlyGuard`：role===1 → true；role===2 → `/admin/courses`；否则 `/admin/login`。

- [ ] **Step 10: 实现 `MenuService` 与 `FileService`**

- `MenuService.load()`：`api.get<Menu[]>('/menu/listAllMenu')` → signal + `saveCachedMenus`；`loadFromCache()` 读取缓存；`clear()` 清 signal + 缓存。
- `FileService.upload(file)`：FormData append `file`；`http.post<ApiResponse<string>>('/api/file', form).pipe(map(r => r.data))`；错误交给拦截器。

- [ ] **Step 11: 注册图标与全局样式**

`app.config.ts` 的 providers 追加 `provideNzIcons([...])`；`styles.scss` 设置 `html, body` 高度、字体、主色变量（`:root { --brand: #17B3A3; }`）。

- [ ] **Step 12: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS（核心层 spec 全绿；删除 hello service 后旧 spec 不再引用）

- [ ] **Step 13: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add core session, api, interceptors, guards and models

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 2: 应用外壳、双布局、路由与页面占位

**Files:**
- Modify: `frontend/src/app/app.ts`、`app.html`、`app.scss`（改为 `<router-outlet />`）
- Modify: `frontend/src/app/app.routes.ts`
- Create: `frontend/src/app/routes/student.routes.ts`
- Create: `frontend/src/app/routes/admin.routes.ts`
- Create: `frontend/src/app/layout/student-layout/student-layout.ts|html|scss`
- Create: `frontend/src/app/layout/admin-layout/admin-layout.ts|html|scss`
- Create: `frontend/src/app/pages/admin/admin-home-redirect.ts`
- Create: 所有页面占位组件（后续任务替换）：
  - `pages/student/{index,courses,video,login,user-center}/{...}.ts`
  - `pages/admin/{login,dashboard,users,subjects,courses,videos,user-center}/{...}.ts`
- Create: `frontend/public/course-placeholder.svg`
- Modify: `frontend/src/index.html`（`lang="zh-CN"`、title「智慧教育在线学习平台」）
- Replace: `frontend/src/app/app.spec.ts`
- Create: `frontend/src/app/layout/student-layout/student-layout.spec.ts`
- Create: `frontend/src/app/layout/admin-layout/admin-layout.spec.ts`

**Interfaces:**
- Produces:
  - `studentRoutes: Routes`、`adminRoutes: Routes`
  - `StudentLayout`、`AdminLayout`、`AdminHomeRedirect`
  - 页面组件类名：`StudentIndexPage, StudentCoursesPage, StudentVideoPage, StudentLoginPage, StudentUserCenterPage, AdminLoginPage, AdminDashboardPage, AdminUsersPage, AdminSubjectsPage, AdminCoursesPage, AdminVideosPage, AdminUserCenterPage`

- [ ] **Step 1: 写失败测试**

`student-layout.spec.ts`：
- 未登录时页头显示「登录/注册」链接，不显示用户名。
- 登录时（mock AuthService user signal）显示姓名、下拉含「个人中心」「退出」。

`admin-layout.spec.ts`：
- 管理员：菜单 mock 两项，侧栏渲染标题；固定「首页」存在。
- 教师：固定「首页」不存在，仅 API 菜单。
- 点击退出调用 `AuthService.logout`。

`app.spec.ts`：`App` 渲染 `<router-outlet>`（使用 `provideRouter([])`）。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现路由**

`app.routes.ts`：
```ts
export const routes: Routes = [
  { path: '', loadChildren: () => import('./routes/student.routes').then(m => m.studentRoutes) },
  { path: 'admin', loadChildren: () => import('./routes/admin.routes').then(m => m.adminRoutes) },
  { path: '**', redirectTo: '' },
];
```
`student.routes.ts`：`StudentLayout` 包裹 `''`（首页）、`courses`、`course/:courseId`（authGuard）、`login`、`me`（authGuard）。
`admin.routes.ts`：`login` 独立；`''` → `AdminLayout`（adminGuard）包裹 `''`→`AdminHomeRedirect`、`dashboard`（adminOnlyGuard）、`users`（adminOnlyGuard）、`subjects`、`courses`、`courses/:courseId/videos`、`me`。

- [ ] **Step 4: 实现 `App` 与全局样式**

`app.ts` 仅 `imports: [RouterOutlet]`，模板 `<router-outlet />`；移除 HelloService。`index.html` 标题与语言。全局样式设置品牌色、重置边距。

- [ ] **Step 5: 实现学生布局**

- 页头：品牌名「智慧教育在线学习平台」、导航「首页/课程」、搜索框（回车跳 `/courses?title=...`）、右侧未登录「登录/注册」；已登录头像+姓名下拉（个人中心、退出）。
- 页脚：版权文案。
- 初始化：若 token 存在且 user 为空 → `auth.refreshUser()`。
- 退出：`auth.logout(); router.navigate(['/login'])`。

- [ ] **Step 6: 实现管理布局**

- `nz-layout`：`nz-sider` 220px（可折叠）+ 顶栏。
- 初始化：`menuService.load()`；若 API 失败用缓存 `loadFromCache()`。
- 侧栏：管理员固定「首页」→`/admin/dashboard`；遍历 `menuService.menus()` 渲染父菜单/子菜单，图标 `<nz-icon [nzType]="item.icon" />`；教师不显示固定首页。
- 顶栏：品牌、用户头像/姓名下拉（个人中心、退出）、「网站」→`/`。
- `AdminHomeRedirect`：`role===1 ? /admin/dashboard : /admin/courses`。

- [ ] **Step 7: 创建占位页面组件**

每个页面一个 standalone 组件，模板仅 `<h2>页面名</h2>`，便于路由编译；后续任务替换实现。

- [ ] **Step 8: 运行测试确认通过 + 构建**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS
Run: `cd frontend && npx ng build`
Expected: 构建成功。

- [ ] **Step 9: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add app shell, student/admin layouts and lazy routes

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 3: 共享组件（验证码、课程卡片、图表、改密表单）

**Files:**
- Create: `frontend/src/app/shared/captcha/captcha.ts|html|scss`
- Create: `frontend/src/app/shared/captcha/captcha.spec.ts`
- Create: `frontend/src/app/shared/course-card/course-card.ts|html|scss`
- Create: `frontend/src/app/shared/course-card/course-card.spec.ts`
- Create: `frontend/src/app/shared/chart/chart.ts|html|scss`
- Create: `frontend/src/app/shared/chart/chart.spec.ts`
- Create: `frontend/src/app/shared/password-form/password-form.ts|html|scss`
- Create: `frontend/src/app/shared/password-form/password-form.spec.ts`
- Modify: `frontend/src/app/app.config.ts`（如需）

**Interfaces:**
- Produces:
  - `CaptchaComponent`：inputs `code`, `randomCode`；outputs `codeChange`, `randomCodeChange`；`refresh(): void`；模板内输入框（maxlength=5）+ 可点击图片。
  - `CourseCardComponent`：input `course: Course`；input `showCollect = false`；output `collectChange: Course`；封面为空用 `/course-placeholder.svg`。
  - `ChartComponent`：input `option: EChartsOption | null`；`ngAfterViewInit` 初始化，`ResizeObserver` resize，`ngOnDestroy` dispose。
  - `PasswordFormComponent`：input `heading = '修改密码'`；validation 6–12 + 两次一致；提交 `POST /user/updatePassWord`；成功 `NzMessageService.success('修改成功')` 并重置。

- [ ] **Step 1: 写失败测试**

`captcha.spec.ts`：mock `ApiService.get<Captcha>` 返回 `{captchaImg:'data:image/jpeg;base64,x', randomCode:'r1'}`；组件 `refresh()` 后图片 src 设置、`randomCodeChange` emit `r1`、`codeChange` emit `''`。

`course-card.spec.ts`：无封面时 `<img>` 的 src 为 `/course-placeholder.svg`；`showCollect=true` 时点击收藏按钮 emit 课程对象。

`chart.spec.ts`：`vi.mock('echarts', () => ({ init: vi.fn(() => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() })) }))`；传入 option 后 `init` 与 `setOption` 被调用；销毁调用 `dispose`。

`password-form.spec.ts`：旧密码为空/新密码 5 位/两次不一致 → 不调用 API；合法 → `api.post('/user/updatePassWord', {currentPass,password})`，成功提示。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现验证码组件**

`refresh()`：`api.get<Captcha>('/captcha').subscribe(data => { img = data.captchaImg; randomCode = data.randomCode; this.randomCodeChange.emit(...); this.codeChange.emit(''); })`；`ngOnInit` 调一次；图片 `(click)="refresh()"`。输入 `[(ngModel)]` 或 `(input)` 触发 `codeChange`。

- [ ] **Step 4: 实现课程卡片与图表组件**

- 卡片：封面 `<img [src]="course.cover || '/course-placeholder.svg'">`；标题、浏览量；`showCollect` 时星标按钮，点击 `collectChange.emit(course)`。
- 图表：`@ViewChild('host') host!: ElementRef<HTMLDivElement>`；`ngAfterViewInit` 中 `this.chart = echarts.init(host.nativeElement)` 并 `setOption(option)`；`ngOnChanges` 中 `setOption(option, true)`；`ResizeObserver`；`dispose`。

- [ ] **Step 5: 实现改密表单**

Reactive form：`currentPass`, `password`, `checkPass`；validator `password` required + minLength(6) + maxLength(12)，`checkPass` 与 `password` 一致；提交设置 loading，`api.post<boolean>('/user/updatePassWord', { currentPass, password })`，成功提示并 reset；错误由拦截器提示。

- [ ] **Step 6: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 7: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add captcha, course card, chart and password form components

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 4: 学生登录/注册与个人中心

**Files:**
- Modify: `frontend/src/app/pages/student/login/login.ts|html|scss`
- Modify: `frontend/src/app/pages/student/user-center/user-center.ts|html|scss`
- Create: `frontend/src/app/pages/student/login/login.spec.ts`
- Create: `frontend/src/app/pages/student/user-center/user-center.spec.ts`

**Interfaces:**
- Consumes: `AuthService.login`, `ApiService.put`, `CaptchaComponent`, `PasswordFormComponent`。
- Produces: 可用的学生登录/注册页与个人中心。

- [ ] **Step 1: 写失败测试**

`login.spec.ts`：
- 登录 Tab：填写 email/passWord/code/randomCode → 点击登录 → `auth.login` 收到 `{email,passWord,randomCode,code}` 且 userType=`student`；成功后 `router.navigate(['/'])`。
- 切到注册 Tab：填写表单 → 点击注册 → `api.put('/user/signIn', {...})` 被调用；成功后回到登录 Tab 且 email 预填。
- 注册密码不一致 → 不发请求。

`user-center.spec.ts`：渲染 `PasswordFormComponent` 与当前用户姓名。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现登录/注册页**

- `nz-tabs` 两个 Tab：登录/注册。
- 登录表单：email（必填/email 格式）、passWord（必填）、`app-captcha` 双向绑定 code/randomCode；提交调 `auth.login(form, 'student')`，成功跳 `/`。
- 注册表单：email、phoneNo、name、gender（radio true/false）、passWord、checkPass、验证码；提交 `api.put<boolean>('/user/signIn', form)`；成功切登录 Tab、预填 email、重新获取验证码。
- 错误由拦截器 toast；表单校验失败不请求。

- [ ] **Step 4: 实现个人中心**

显示 `你好！{{ auth.user()?.name }}`；`<app-password-form heading="修改密码" />`。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add student login/register and password center

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 5: 学生首页与课程列表

**Files:**
- Modify: `frontend/src/app/pages/student/index/index.ts|html|scss`
- Modify: `frontend/src/app/pages/student/courses/courses.ts|html|scss`
- Create: `frontend/src/app/pages/student/index/index.spec.ts`
- Create: `frontend/src/app/pages/student/courses/courses.spec.ts`

**Interfaces:**
- Consumes: `CourseIndex`, `Page<Course[]>`, `Subject`, `CourseCardComponent`, `AuthService`。
- Produces: 首页（推荐/最新各 8 个、每行 4 个）与课程列表（分类 Tab、搜索、分页、我的收藏）。

- [ ] **Step 1: 写失败测试**

`index.spec.ts`：
- `api.get('/course/pageIndexQuery')` 返回两组各 4 个课程 → 渲染 8 个 `app-course-card`。
- 空数组 → 页面显示「暂无课程」且不抛错。
- 搜索框回车 → `router.navigate(['/courses'], { queryParams: { title: 'java' } })`。

`courses.spec.ts`：
- 初始化：`api.get('/subject/queryAllFirstLevel')` + `api.post('/pageCourseList')`（status=1, pageNum=1, size=12）→ 渲染扁平后的课程卡片。
- 点击分类 Tab → 重新请求且 `subjectParentId` 正确。
- 分页切换 → pageNum 更新。
- 未登录点击收藏 → 跳 `/login`；已登录 → `api.post('/collect', {courseId, isCollect:true})` 并更新卡片。
- 后端返回 401（模拟坏 token）→ 页面 catch 并显示空列表，不崩溃（公开页面容错）。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现首页**

- 初始化 `api.get<CourseIndex>('/course/pageIndexQuery')`。
- 两个区块「好课推荐」「最新课程」，每组用 CSS grid 每行 4 个。
- 卡片点击跳 `/course/:id`；搜索框回车跳课程页。
- 空数据渲染 `nz-empty`。

- [ ] **Step 4: 实现课程列表**

- query params：`title`、`collect`；`queryForm = {pageNum:1, size:12, status:1, subjectParentId: null, title: null, queryCollect: false}`。
- 分类 Tab：首项「全部」+ 一级分类；点击更新 subjectParentId 并查询。
- 搜索框绑定 title，点按钮/回车查询（重置 pageNum=1）。
- 登录后显示「我的收藏」开关；切换设置 queryCollect 并查询。
- `api.post<Page<Course[]>>('/course/pageCourseList', queryForm)` → `courses = page.list.flat()`；总数用于分页。
- 收藏按钮：未登录跳 `/login`；已登录调用 `/collect`，成功后翻转 local 状态；失败由拦截器提示，状态不变（不做乐观更新）。
- 空列表显示 `nz-empty`。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add student home and course listing pages

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 6: 学生视频学习页

**Files:**
- Modify: `frontend/src/app/pages/student/video/video.ts|html|scss`
- Create: `frontend/src/app/pages/student/video/video.spec.ts`

**Interfaces:**
- Consumes: `Course`, `Video`, `Page<Comment>`, `ApiService`, `AuthService`。
- Produces: 播放器 + 章节目录 + 评论 + 点赞 + 收藏；无章节空态。

- [ ] **Step 1: 写失败测试**

- 初始化：GET course、GET videos、POST comment list、POST thumbUp query、GET collect；videos 非空时自动选中第一集并设置 `<video>` src。
- 无章节：显示「暂无章节」，不设置 src，不抛错。
- 点击点赞：`api.post('/thumbUp/add', {businessType:1,businessId,thumbUp:true})`；接口报错时状态与数量回滚。
- 发布评论：`api.post('/comment/add', {comment,courseId})` 成功后清空输入、回到第 1 页并重新拉列表。
- 收藏：`api.post('/collect', {courseId,isCollect})` 成功后翻转图标。
- 浏览量：初始化调用 GET `/course/viewCountIncr/:id`（失败不影响渲染）。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现页面**

- 路由参数 `courseId`；初始化并行请求 course/videos/comments/thumb/collect；`viewCountIncr` fire-and-forget。
- 面包屑：首页 / 课程 / 课程标题。
- 视频区：`<video #player controls [src]="selected()?.videoSource || ''">`；标题显示选中章节。
- 目录：章节列表（按后端 sort 顺序），点击切换选中；显示实际章节数。
- 点赞：按钮 + 数量；点击先算 next 状态，请求成功更新，失败回滚。
- 收藏：按钮；未登录（理论被 guard 拦截，仍容错）跳登录。
- 评论：列表（头像占位、用户名、内容、格式化时间）、分页、textarea + 发布按钮（必填、maxlength 500）。
- 空章节/空评论使用 `nz-empty`。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add student video learning page with comments and reactions

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 7: 管理端登录与数据看板

**Files:**
- Modify: `frontend/src/app/pages/admin/login/login.ts|html|scss`
- Modify: `frontend/src/app/pages/admin/dashboard/dashboard.ts|html|scss`
- Create: `frontend/src/app/pages/admin/login/login.spec.ts`
- Create: `frontend/src/app/pages/admin/dashboard/dashboard.spec.ts`

**Interfaces:**
- Consumes: `AuthService`, `CaptchaComponent`, `ChartComponent`, `ApiService`, `UserGrowth/SubjectPip/CourseViewCount`。
- Produces: 管理登录（角色分流）与三项看板图。

- [ ] **Step 1: 写失败测试**

`login.spec.ts`：
- 管理员登录成功 → `router.navigate(['/admin/dashboard'])`。
- 教师登录成功 → `router.navigate(['/admin/courses'])`。
- 学生角色登录 → 调用 `auth.logout()`、提示「仅管理员/教师可登录」、不跳转。

`dashboard.spec.ts`：
- mock 三个 GET 返回数据 → 三个 `ChartComponent` 收到非空 option（线/饼/柱）。
- 三个接口返回空数组 → 页面正常渲染，option data 为空数组，不抛错。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现管理登录页**

- 与学登录相同的验证码组件；提交 `auth.login(form,'admin')`。
- 成功：`user.role===3` → `auth.logout()` + `NzMessageService.error('仅管理员/教师可登录')`；否则按角色跳转。
- 页面样式居中卡片，品牌标题「智慧教育在线学习平台 · 管理后台」。

- [ ] **Step 4: 实现数据看板**

- `forkJoin` 三个 GET：`/user/userGrowth`、`/course/subjectPip`、`/course/courseViewCount`。
- 折线：xAxis `times`，series data `series`；饼：`[{value,name}]`；横向柱：yAxis `titles`，series `counts`。
- 空数据用 `?? []`；`ChartComponent` 三个实例。
- 标题：「用户增长量统计」「课程分布」「TOP10 课程（浏览量）」。

- [ ] **Step 5: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add admin login with role routing and dashboard charts

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 8: 管理端用户管理

**Files:**
- Modify: `frontend/src/app/pages/admin/users/users.ts|html|scss`
- Create: `frontend/src/app/pages/admin/users/users.spec.ts`

**Interfaces:**
- Consumes: `Page<User>`, `ApiService`, `FileService`, `formatMillis/roleText/genderText`。
- Produces: 用户搜索/分页、新增/编辑、禁用/启用、头像上传。

- [ ] **Step 1: 写失败测试**

- 初始化 POST `/user/list` `{pageNum:1,size:10}` → 表格渲染行。
- 搜索：输入 name/email 点查询 → 请求体包含条件且 pageNum=1。
- 新增：打开弹窗 → 填 email/phone/passWord/role → 保存 POST `/user/add`；成功后重新查询并关闭。
- 编辑：回填行；email 输入禁用；保存 POST `/user/update`（不含 email）。
- 禁用/启用：POST `/user/update` `{id,disable:!row.disable}`，成功后行状态翻转。
- 头像上传失败：FileService 返回 error → 原 avatar 不变。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现页面**

- 表格列：序号、姓名、性别、角色标签（管理员/老师/学生）、邮箱、手机号、注册日期、最近登录、启用状态、操作（编辑/禁用启用）。
- 搜索表单：姓名、邮箱；查询/新增按钮。
- 分页：`nz-table` 后端分页（`nzFrontPagination=false`，`nzTotal`，`(nzPageIndexChange)`）。
- 新增弹窗：姓名、性别 radio、角色 radio（1/2/3）、邮箱、手机号、密码（6–12，仅新增）、头像 `nz-upload`（customRequest → FileService，成功后写 avatar 并预览）。
- 编辑弹窗：同字段但 email 禁用、无密码。
- 保存：`api.post('/user/add'|'/user/update', form)`；成功后刷新。
- 启用/禁用：直接 `api.post('/user/update', {id, disable: !row.disable})`，成功后更新行。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add admin user management page

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 9: 管理端课程分类

**Files:**
- Modify: `frontend/src/app/pages/admin/subjects/subjects.ts|html|scss`
- Create: `frontend/src/app/pages/admin/subjects/subjects.spec.ts`

**Interfaces:**
- Consumes: `Page<Subject>`, `Subject[]`, `SubjectCascader[]`（如需）, `ApiService`。
- Produces: 一级分类分页 + 懒加载二级 + 新增/编辑（层级锁定）。

- [ ] **Step 1: 写失败测试**

- 初始化 POST `/subject/list` → 一级表格渲染，`hasChildren=true` 行可展开。
- 展开行 → GET `/subject/querySubject/:parentId`，嵌套表格渲染子项。
- 新增一级：层级 radio=1 → 请求体含 `subjectLevel:1, firstLevelName, sort`。
- 新增二级：层级=2 → 下拉加载 `GET /subject/queryAllFirstLevel`；请求体含 `firstLevel`、`secondLevelName`。
- 编辑一级/二级：回填；层级 radio 禁用；二级显示父名只读；保存 POST `/subject/saveOrUpdate` 带 id。
- 空一级列表 → 显示空态。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现页面**

- 搜索表单（分类名）+ 查询 + 新增。
- 一级表格列：序号、分类名、排序分、创建人、创建时间、修改人、修改时间、操作（编辑）。
- 展开：用 `td[nzShowExpand]` + `tr[nzExpand]`；点击时若未加载调 `GET /subject/querySubject/:id`，缓存在 `Map<number, Subject[]>`；嵌套 `nz-table` 无分页。
- 新增/编辑弹窗：
  - `subjectLevel` radio 1/2；编辑时 disabled。
  - level=1：一级分类名称输入；level=2：一级分类 `nz-select`（`queryAllFirstLevel`）+ 二级名称输入。
  - 排序分输入（数字）。
  - 编辑二级时一级分类显示父名且禁用（使用 `parentName`）。
- 保存：`api.post('/subject/saveOrUpdate', form)`；成功提示、刷新列表、清空已加载子项缓存。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add admin two-level subject management with lazy children

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 10: 管理端课程管理

**Files:**
- Modify: `frontend/src/app/pages/admin/courses/courses.ts|html|scss`
- Create: `frontend/src/app/pages/admin/courses/courses.spec.ts`

**Interfaces:**
- Consumes: `Page<Course>`, `SubjectCascader`, `TeacherOption`, `ApiService`, `FileService`, `AuthService`。
- Produces: 课程筛选/分页、新增/编辑（级联分类、讲师、封面）、章节入口、教师锁定。

- [ ] **Step 1: 写失败测试**

- 初始化 POST `/course/list`；表格渲染 teacherName/subjectParentName-subjectName。
- 筛选/清空/分页。
- 打开新增：GET `/subject/cascader`、GET `/user/listAllTeachers`；选择级联 `[1,2]` → 表单 `subjectParentId=1, subjectId=2`。
- 保存 POST `/course/saveOrUpdate` 含 teacherId/title/status/lessonNum/cover。
- 封面：上传成功写 cover 并预览；上传失败保持旧 cover。
- 教师登录（AuthService role=2）：讲师字段显示本人且禁用；不在讲师下拉中选他人。
- 空列表显示空态。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现页面**

- 筛选：课程名 + 状态下拉（1/2）+ 查询/清空/新增。
- 表格列：序号、课程名、状态、授课讲师、分类（`一级-二级`）、课时数、添加时间、浏览量、操作（编辑、章节管理）。
- 章节管理按钮 `routerLink=['/admin/courses', row.id, 'videos']`。
- 弹窗：
  - 分类：`nz-cascader [nzOptions]="cascaderOptions"`，选中 `[parentId, subjectId]` 拆字段。
  - 讲师：`nz-autocomplete`，数据源 `teachers`；选择写 teacherId。教师角色时输入框预填本人姓名且禁用。
  - 标题、状态 radio、课时数。
  - 封面：`nz-upload`（customRequest → FileService），成功后写 cover 并显示 `<img>` 预览；失败保持原值。
- 保存：POST `/course/saveOrUpdate`；成功后关闭、刷新。
- 编辑：回填所有字段；cascader 值 `[subjectParentId, subjectId]`；封面预览已有值。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add admin course management with cover upload

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 11: 管理端章节管理

**Files:**
- Modify: `frontend/src/app/pages/admin/videos/videos.ts|html|scss`
- Create: `frontend/src/app/pages/admin/videos/videos.spec.ts`

**Interfaces:**
- Consumes: `Page<Video>`, `ApiService`, `FileService`。
- Produces: 课程上下文章节 CRUD、视频上传、时长/大小/文件名采集、删除确认。

- [ ] **Step 1: 写失败测试**

- 初始化：读取路由参数 courseId；POST `/video/list` 带 courseId；渲染表格。
- 保存：填写 title/sort；上传成功设置 videoSource；POST `/video/saveOrUpdate` 含 courseId/title/sort/videoSource/size/videoOriginalName/duration。
- **元数据失败**：mock 视频元素 `loadedmetadata` 不触发/报错 → 保存时 `duration` 为 null，但 size/name 仍提交，请求成功。
- 删除：确认后 DELETE `/video/:id`，刷新列表。
- 上传失败：保留旧 videoSource。
- 空章节列表显示空态。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现页面**

- 面包屑：课程列表 / 章节管理；课程名可通过 GET `/course/queryCourseById/:id` 显示（可选）。
- 搜索章节目录 + 查询/清空/新增。
- 表格列：序号、章节名、时长、文件大小、排序分、添加时间、播放量、操作（编辑/删除）。
- 弹窗：
  - 章节名、排序分。
  - `nz-upload`：编辑时显示已有视频 `<video controls [src]="videoSource">`；选择文件时：
    - 记录 `file.name`、`file.size`；
    - 用 `URL.createObjectURL(file)` + `document.createElement('video')` 监听 `loadedmetadata` 取 `duration`；失败/超时 3 秒则保持 null，不阻塞；
    - `nzCustomRequest` 调 FileService 上传，成功写 `videoSource`；失败保留旧值。
- 保存 POST `/video/saveOrUpdate`；删除用 `NzModalService.confirm` 或 `nz-popconfirm`，成功后刷新。
- 时间/大小格式化（时长保留 1 位小数，大小显示 MB/KB）。

- [ ] **Step 4: 运行测试确认通过**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add frontend/
git commit -m "feat(frontend): add admin chapter management with video upload and duration

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 12: 管理端个人中心、全量测试、构建与 README

**Files:**
- Modify: `frontend/src/app/pages/admin/user-center/user-center.ts|html|scss`
- Modify: `README.md`
- Create: `frontend/src/app/pages/admin/user-center/user-center.spec.ts`

**Interfaces:**
- Consumes: `PasswordFormComponent`, `AuthService`。
- Produces: 管理端改密页、可运行的完整前端、更新后的启动文档。

- [ ] **Step 1: 写 `user-center.spec.ts`**

- 渲染 `PasswordFormComponent` 与当前用户名。
- 表单提交调用 `ApiService.post('/user/updatePassWord', ...)`（通过子组件测试或 mock）。

- [ ] **Step 2: 运行测试确认失败**

Run: `cd frontend && npx ng test --watch=false`
Expected: FAIL

- [ ] **Step 3: 实现管理端个人中心**

模板：`你好！{{ auth.user()?.name }}` + `<app-password-form heading="修改密码" />`。样式与后台内容区一致。

- [ ] **Step 4: 运行全量测试与构建**

Run: `cd frontend && npx ng test --watch=false`
Expected: 全部 PASS
Run: `cd frontend && npx ng build`
Expected: 构建成功，无 TS/模板错误。

- [ ] **Step 5: 真实前后端联调**

前置：后端已按后端计划完成并启动（5000），MinIO 可用。
Run: `cd frontend && npm start`
用浏览器验证：
- 学生端：`/` 首页两组课程；`/courses` 分类/搜索/分页；`/login` 注册→登录；`/course/:id` 播放（先由管理端上传视频）、评论、点赞、收藏；`/me` 改密。
- 管理端：`/admin/login` 管理员登录→看板三图；用户新增/编辑/禁用；分类新增/二级懒加载；课程新增/封面上传；章节新增/视频上传/时长自动；教师账号登录→无看板/用户管理、课程仅本人；`/admin/me` 改密。
- 上传后 MinIO URL 可在浏览器打开。

- [ ] **Step 6: 更新 README**

补充前端部分：
- `npm install` / `npm start`（4200，proxy 到 5000）。
- 路由说明（学生端/管理端）。
- 种子账号：`admin@gmail.com / admin123`、`teacher01@example.com / admin123`、`student01@example.com / admin123`。
- 测试/构建命令。
- MinIO 环境变量与上传说明。
- 常见问题（5000 被 AirPlay 占用、proxy 端口同步）。

- [ ] **Step 7: 提交**

```bash
git add frontend/ README.md
git commit -m "feat(frontend): add admin password center and document full-stack usage

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

## 前端验收清单

- [ ] `cd frontend && npx ng test --watch=false` 全绿。
- [ ] `cd frontend && npx ng build` 成功。
- [ ] 学生端链路可走通：注册→登录→浏览→播放→评论/点赞/收藏→改密。
- [ ] 管理端链路可走通：登录→看板→用户/分类/课程/章节管理→上传。
- [ ] 教师视角：菜单裁剪、课程隔离、表单讲师锁定、看板/用户管理不可达。
- [ ] 空数据/坏 token/上传失败三类边界不崩溃。
