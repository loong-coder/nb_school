# nb_school 初始化设计（短版）

日期: 2026-11-29
状态: 已批准

## 意图

在 `nb_school/` 下搭一个可运行的 Flask 后端 + Angular(ng-zorro) 前端骨架，作为学校管理系统的开发起点。

## 目标

- 前后端都能启动
- 前端页面通过 dev proxy 调用后端接口并显示结果
- README 写明启动步骤

## 非目标（本次不做）

数据库、登录/权限、部署配置、业务页面。

## 约束

- 复用现有 `.venv`（Python 3.14.8）
- Node 26 / npm 11 已就绪
- Angular CLI 用 `npx`，不全局安装
- Flask 后端跑在 5000 端口，前端 dev server 在 4200

## 方案取舍

monorepo（`backend/` + `frontend/` 并列）—— 前后端各自构建、开发期用 proxy 打通，这是标准做法；备选"Flask 托管前端静态文件"只适合部署期，不适合开发。

## 结构

```
nb_school/
├── backend/            # Flask
│   ├── app/            # 应用工厂 + api 蓝图
│   ├── run.py
│   └── requirements.txt
├── frontend/           # Angular standalone + ng-zorro
│   └── proxy.conf.json # /api → localhost:5000
└── README.md
```

## 核心行为

后端 `/api/hello` 返回 JSON；前端首页带一个 ng-zorro 按钮，点击后调用该接口并把消息显示出来，验证全链路通。

## 留给搭建者的决定

文件命名、样式细节由搭建者定，保证默认主题干净即可。
