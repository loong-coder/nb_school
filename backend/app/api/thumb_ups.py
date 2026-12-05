from app.api import api_bp
from app.responses import BusinessError, ok, request_data
from app.security import current_user, login_required
from app.services import thumb_service


def _as_int(value, field: str) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        raise BusinessError(400, f"{field} 不能为空")


@api_bp.post("/thumbUp/queryThumbUp")
@login_required
def thumb_query():
    data = request_data()
    return ok(
        thumb_service.query_status(
            current_user().id,
            _as_int(data.get("businessType"), "businessType"),
            _as_int(data.get("businessId"), "businessId"),
        )
    )


@api_bp.post("/thumbUp/add")
@login_required
def thumb_add():
    data = request_data()
    thumb_service.set_status(
        current_user().id,
        _as_int(data.get("businessType"), "businessType"),
        _as_int(data.get("businessId"), "businessId"),
        bool(data.get("thumbUp")),
    )
    return ok(True)
