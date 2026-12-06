import os

import redis as redis_lib
from flask import Flask, abort, send_from_directory
from flask.json.provider import DefaultJSONProvider
from werkzeug.exceptions import HTTPException, NotFound
from werkzeug.routing import PathConverter

from app.api import api_bp
from app.config import Config
from app.db import close_session, init_engine
from app.responses import BusinessError, fail
from app.storage import init_storage


class _FrontendPathConverter(PathConverter):
    """Match SPA paths but never the /api namespace."""

    regex = r"(?!api(?:/|$))[^/].*?"


def _init_redis(app: Flask) -> None:
    client = app.config.get("REDIS_CLIENT")
    if client is None:
        client = redis_lib.Redis.from_url(
            app.config["REDIS_URL"],
            decode_responses=True,
        )
    app.extensions["redis"] = client


def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)
    app.config.setdefault(
        "FRONTEND_STATIC_DIR", os.path.join(app.root_path, "static")
    )

    if isinstance(app.json, DefaultJSONProvider):
        app.json.ensure_ascii = False
    init_engine(app)
    _init_redis(app)
    init_storage(app)
    app.register_blueprint(api_bp)
    app.teardown_appcontext(close_session)
    app.url_map.converters["frontend"] = _FrontendPathConverter

    @app.route("/", defaults={"path": ""})
    @app.route("/<frontend:path>")
    def serve_frontend(path: str):
        static_dir = app.config["FRONTEND_STATIC_DIR"]
        if path:
            try:
                return send_from_directory(static_dir, path)
            except NotFound:
                if "." in path.rsplit("/", 1)[-1]:
                    abort(404)
        index_path = os.path.join(static_dir, "index.html")
        if os.path.isfile(index_path):
            return send_from_directory(static_dir, "index.html")
        return fail(404, "前端资源不存在，请先运行 make build")

    @app.errorhandler(BusinessError)
    def handle_business_error(error: BusinessError):
        return fail(error.code, error.message)

    @app.errorhandler(413)
    def handle_too_large(error):
        return fail(413, "文件过大")

    @app.errorhandler(404)
    def handle_not_found(error):
        return fail(404, "接口不存在")

    @app.errorhandler(HTTPException)
    def handle_http_error(error: HTTPException):
        return fail(error.code or 500, error.description or "请求错误")

    @app.errorhandler(Exception)
    def handle_exception(error):
        app.logger.exception(error)
        return fail(500, "系统异常")

    return app
