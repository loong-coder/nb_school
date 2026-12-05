from flask import Flask
from werkzeug.exceptions import HTTPException

from app.api import api_bp
from app.config import Config
from app.db import close_session, init_engine
from app.responses import BusinessError, fail


def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    app.json.ensure_ascii = False
    init_engine(app)
    app.register_blueprint(api_bp)
    app.teardown_appcontext(close_session)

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
