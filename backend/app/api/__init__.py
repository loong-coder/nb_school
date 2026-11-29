from flask import Blueprint

api_bp = Blueprint("api", __name__, url_prefix="/api")

from . import hello  # noqa: E402,F401  注册路由
