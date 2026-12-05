from sqlalchemy import select

from app.db import get_session
from app.dto import menu_dto
from app.models import SysMenu, User


def list_all_menu(actor: User) -> list[dict]:
    session = get_session()
    parents = list(
        session.scalars(
            select(SysMenu)
            .where(
                SysMenu.layer == 1,
                SysMenu.deleted.is_(False),
                SysMenu.disable.is_(False),
            )
            .order_by(SysMenu.id.asc())
        ).all()
    )

    if actor.role == 2:
        parents = [parent for parent in parents if parent.id == 3]
    if not parents:
        return []

    parent_ids = [parent.id for parent in parents]
    children = session.scalars(
        select(SysMenu)
        .where(
            SysMenu.layer == 2,
            SysMenu.parent_id.in_(parent_ids),
            SysMenu.deleted.is_(False),
            SysMenu.disable.is_(False),
        )
        .order_by(SysMenu.id.asc())
    ).all()

    grouped: dict[int, list[dict]] = {}
    for child in children:
        grouped.setdefault(child.parent_id, []).append(menu_dto(child))

    return [menu_dto(parent, grouped.get(parent.id, [])) for parent in parents]
