from flask import Blueprint

api_bp = Blueprint("api", __name__, url_prefix="/api")

from . import auth  # noqa: E402,F401
from . import collects  # noqa: E402,F401
from . import comments  # noqa: E402,F401
from . import courses  # noqa: E402,F401
from . import files  # noqa: E402,F401
from . import learn  # noqa: E402,F401
from . import menus  # noqa: E402,F401
from . import subjects  # noqa: E402,F401
from . import thumb_ups  # noqa: E402,F401
from . import users  # noqa: E402,F401
from . import videos  # noqa: E402,F401

