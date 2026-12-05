from app.api import api_bp
from app.responses import ok, request_data
from app.security import current_user, login_required
from app.services import comment_service


@api_bp.post("/comment/listPageInfo")
def comment_list():
    data = request_data()
    return ok(
        comment_service.list_comments(
            data.get("courseId"),
            data.get("pageNum"),
            data.get("size"),
        )
    )


@api_bp.post("/comment/add")
@login_required
def comment_add():
    data = request_data()
    comment_service.add_comment(
        data.get("courseId"),
        data.get("comment"),
        current_user(),
    )
    return ok(True)
