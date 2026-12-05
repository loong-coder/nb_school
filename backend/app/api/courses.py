from app.api import api_bp
from app.responses import ok, request_data
from app.security import current_user, roles_required
from app.services import course_service


@api_bp.post("/course/list")
@roles_required(1, 2)
def course_list():
    return ok(course_service.admin_list(request_data(), current_user()))


@api_bp.post("/course/saveOrUpdate")
@roles_required(1, 2)
def course_save_or_update():
    course_service.save_or_update(request_data(), current_user())
    return ok(True)
