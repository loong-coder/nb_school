from app.api import api_bp
from app.responses import ok, request_data
from app.security import current_user, roles_required
from app.services import video_service


@api_bp.post("/video/saveOrUpdate")
@roles_required(1, 2)
def video_save_or_update():
    video_service.save_or_update(request_data(), current_user())
    return ok(True)


@api_bp.post("/video/list")
@roles_required(1, 2)
def video_list():
    data = request_data()
    return ok(
        video_service.list_videos(
            data.get("courseId"),
            data.get("title"),
            data.get("pageNum"),
            data.get("size"),
            current_user(),
        )
    )


@api_bp.delete("/video/<int:video_id>")
@roles_required(1, 2)
def video_delete(video_id: int):
    video_service.delete(video_id, current_user())
    return ok(True)


@api_bp.get("/video/listVideoByCourseId/<int:course_id>")
def video_list_by_course(course_id: int):
    return ok(video_service.list_by_course(course_id))
