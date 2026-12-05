from flask import request

from app.api import api_bp
from app.responses import BusinessError, ok
from app.security import roles_required
from app.storage import get_storage


@api_bp.post("/file")
@roles_required(1, 2)
def upload_file():
    file = request.files.get("file")
    if file is None or not file.filename:
        raise BusinessError(400, "Failed to store empty file.")
    return ok(get_storage().store(file))
