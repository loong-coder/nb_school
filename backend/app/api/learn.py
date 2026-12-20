from app.api import api_bp
from app.responses import ok, request_data
from app.security import current_user, login_required
from app.services import learn_service


@api_bp.post("/learn/report")
@login_required
def learn_report():
    return ok(learn_service.report(current_user(), request_data()))


@api_bp.get("/learn/courseProgress/<int:course_id>")
@login_required
def learn_course_progress(course_id: int):
    return ok(learn_service.course_progress(course_id, current_user()))


@api_bp.get("/learn/myCourses")
@login_required
def learn_my_courses():
    return ok(learn_service.my_courses(current_user()))
