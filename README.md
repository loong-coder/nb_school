# nb_school

智慧教育在线学习平台（开发中）。Flask 后端 + Angular(ng-zorro) 前端的最小骨架。

## 目录结构

```
nb_school/
├── backend/            # Flask 后端（应用工厂 + api 蓝图）
│   ├── app/
│   ├── tests/
│   ├── run.py          # dev server 入口
│   └── requirements.txt
└── frontend/           # Angular 22 + ng-zorro 前端
    └── proxy.conf.json # /api → http://localhost:5000
```

## 环境要求

- Python ≥ 3.14（本项目 venv 建于 Python 3.15）
- Node ≥ 20 / npm

## 启动后端

```bash
# 首次：创建 venv 并安装依赖（仓库自带 .venv 时可跳过）
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt

cd backend
../.venv/bin/python run.py          # 默认端口 5000
PORT=5001 ../.venv/bin/python run.py  # 端口被占用时改用其他端口
```

> **macOS 注意**：系统「隔空播放接收器」（AirPlay）常占用 5000 端口，
> 导致启动报 `Address already in use`。可在 系统设置 → 通用 → 隔空播放与接力
> 中关闭「隔空播放接收器」，或改用 `PORT=5001` 启动。

## 启动前端

```bash
cd frontend
npm install        # 首次
npm start          # http://localhost:4200，/api 自动代理到 5000
```

> 如果后端用了其他端口（如 `PORT=5001`），请同步修改
> `frontend/proxy.conf.json` 中的 `target`，保持前后端端口一致。

## 测试

```bash
# 后端
cd backend && ../.venv/bin/python -m pytest -v

# 前端
cd frontend && npx ng test --watch=false
```

## 验证全链路

1. 启动后端（默认 5000）
2. 启动前端（4200）
3. 打开 http://localhost:4200/ ，点击「调用后端」按钮，应显示 `后端返回：Hello from Flask!`
