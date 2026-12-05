from app.api import api_bp
from app.dto import user_dto
from app.responses import BusinessError, ok, request_data
from app.security import current_user, login_required, roles_required
from app.services import user_service


@api_bp.get("/user/detail")
@login_required
def user_detail():
    return ok(user_dto(current_user()))


@api_bp.post("/user/list")
@roles_required(1)
def user_list():
    data = request_data()
    return ok(
        user_service.list_users(
            data.get("name"),
            data.get("email"),
            data.get("pageNum"),
            data.get("size"),
        )
    )


@api_bp.post("/user/add")
@roles_required(1)
def user_add():
    user_service.add_user(request_data())
    return ok(True)


@api_bp.post("/user/update")
@roles_required(1)
def user_update():
    user_service.update_user(request_data())
    return ok(True)


@api_bp.post("/user/updatePassWord")
@login_required
def user_update_password():
    data = request_data()
    user = current_user()
    target = data.get("userId")
    if target is not None and str(target) != str(user.id):
        raise BusinessError(400, "只能修改本人密码")
    user_service.change_password(
        user,
        data.get("currentPass", ""),
        data.get("password", ""),
    )
    return ok(True)


@api_bp.get("/user/listAllTeachers")
@login_required
def user_list_teachers():
    return ok(user_service.teacher_options(current_user()))


@api_bp.get("/user/userGrowth")
@roles_required(1)
def user_growth():
    return ok(user_service.growth())
