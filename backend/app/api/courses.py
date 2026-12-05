from app.api import api_bp
from app.responses import ok, request_data
from app.security import current_user, optional_login, roles_required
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


@api_bp.get("/course/queryCourseById/<int:course_id>")
@optional_login
def course_detail(course_id: int):
    return ok(course_service.detail(course_id, current_user()))


@api_bp.get("/course/pageIndexQuery")
def course_index_query():
    return ok(course_service.index_query())


@api_bp.post("/course/pageCourseList")
@optional_login
def course_page_list():
    return ok(course_service.page_course_list(request_data(), current_user()))


@api_bp.get("/course/viewCountIncr/<int:course_id>")
def course_view_count_incr(course_id: int):
    course_service.increment_view(course_id)
    return ok(True)


@api_bp.get("/course/subjectPip")
@roles_required(1)
def course_subject_pie():
    return ok(course_service.subject_pie())


@api_bp.get("/course/courseViewCount")
@roles_required(1)
def course_view_count_top():
    return ok(course_service.view_count_top())
