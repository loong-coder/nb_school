from app.api import api_bp
from app.responses import ok, request_data
from app.security import current_user, roles_required
from app.services import subject_service


@api_bp.post("/subject/list")
@roles_required(1, 2)
def subject_list():
    data = request_data()
    return ok(
        subject_service.list_subjects(
            data.get("title"),
            data.get("pageNum"),
            data.get("size"),
        )
    )


@api_bp.get("/subject/querySubject/<int:parent_id>")
@roles_required(1, 2)
def subject_children(parent_id: int):
    return ok(subject_service.children(parent_id))


@api_bp.get("/subject/queryAllFirstLevel")
def subject_all_first_level():
    return ok(subject_service.all_first_level())


@api_bp.post("/subject/saveOrUpdate")
@roles_required(1, 2)
def subject_save_or_update():
    subject_service.save_or_update(request_data(), current_user())
    return ok(True)


@api_bp.get("/subject/cascader")
@roles_required(1, 2)
def subject_cascader():
    return ok(subject_service.cascader())
