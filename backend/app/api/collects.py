from app.api import api_bp
from app.responses import BusinessError, ok, request_data
from app.security import current_user, login_required
from app.services import collect_service


def _course_id(value) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        raise BusinessError(400, "courseId 不能为空")


@api_bp.get("/collect/<int:course_id>")
@login_required
def collect_state(course_id: int):
    return ok(collect_service.is_collected(current_user().id, course_id))


@api_bp.post("/collect")
@login_required
def collect_set():
    data = request_data()
    course_id = _course_id(data.get("courseId"))
    collect_service.set_status(current_user().id, course_id, bool(data.get("isCollect")))
    return ok(True)
