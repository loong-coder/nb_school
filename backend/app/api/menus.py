from app.api import api_bp
from app.responses import ok
from app.security import current_user, roles_required
from app.services import menu_service


@api_bp.get("/menu/listAllMenu")
@roles_required(1, 2)
def menu_list():
    return ok(menu_service.list_all_menu(current_user()))
