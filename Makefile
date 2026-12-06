# nb_school：前端构建 + Flask 静态托管
PYTHON ?= .venv/bin/python
NPM ?= npm

FRONTEND_DIR := frontend
BACKEND_DIR := backend
STATIC_DIR := backend/app/static
DIST_DIR := frontend/dist/frontend/browser
PYTHON_ABS := $(abspath $(PYTHON))

.DEFAULT_GOAL := build
.PHONY: build frontend-build run serve dev dev-backend dev-frontend clean

build: frontend-build
	rm -rf $(STATIC_DIR)
	mkdir -p $(STATIC_DIR)
	cp -R $(DIST_DIR)/. $(STATIC_DIR)/

frontend-build: $(FRONTEND_DIR)/node_modules
	cd $(FRONTEND_DIR) && $(NPM) run build

$(FRONTEND_DIR)/node_modules: $(FRONTEND_DIR)/package.json $(FRONTEND_DIR)/package-lock.json
	cd $(FRONTEND_DIR) && $(NPM) ci

run: build
	cd $(BACKEND_DIR) && $(PYTHON_ABS) run.py

serve:
	cd $(BACKEND_DIR) && $(PYTHON_ABS) run.py

dev:
	@echo "前端 http://localhost:4200 ，后端 http://127.0.0.1:5000 （Ctrl+C 停止）"
	@$(MAKE) -j2 dev-backend dev-frontend

dev-backend:
	cd $(BACKEND_DIR) && $(PYTHON_ABS) run.py

dev-frontend:
	cd $(FRONTEND_DIR) && $(NPM) start

clean:
	rm -rf $(STATIC_DIR) $(FRONTEND_DIR)/dist
