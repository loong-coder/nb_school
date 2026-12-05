from sqlalchemy import select

from app.db import get_session, paginate
from app.dto import subject_cascader_dto, subject_dto
from app.models import Subject, User, utcnow
from app.responses import BusinessError, page_payload


def _as_int(value) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _user_names(subjects: list[Subject]) -> dict[int, str]:
    ids = set()
    for subject in subjects:
        if subject.create_user_id is not None:
            ids.add(subject.create_user_id)
        if subject.update_user_id is not None:
            ids.add(subject.update_user_id)
    if not ids:
        return {}
    users = get_session().scalars(select(User).where(User.id.in_(ids))).all()
    return {user.id: user.name for user in users}


def _to_dto(subject: Subject, names: dict[int, str], has_children: bool = False) -> dict:
    return subject_dto(
        subject,
        create_user_name=names.get(subject.create_user_id, ""),
        update_user_name=names.get(subject.update_user_id, ""),
        has_children=has_children,
    )


def list_subjects(title: str | None, page_num, size) -> dict:
    session = get_session()
    stmt = select(Subject).where(Subject.parent_id == -1, Subject.deleted.is_(False))
    if title:
        stmt = stmt.where(Subject.title.like(f"%{title}%"))
    stmt = stmt.order_by(Subject.sort.asc(), Subject.create_date.asc())

    current_page = _as_int(page_num)
    current_size = _as_int(size)
    total, items = paginate(session, stmt, current_page, current_size)

    names = _user_names(items)
    parent_ids = {subject.id for subject in items}
    child_parent_ids: set[int] = set()
    if parent_ids:
        rows = session.scalars(
            select(Subject.parent_id).where(
                Subject.parent_id.in_(parent_ids),
                Subject.deleted.is_(False),
            )
        ).all()
        child_parent_ids = {value for value in rows if value is not None}

    dto_list = [
        _to_dto(subject, names, has_children=subject.id in child_parent_ids)
        for subject in items
    ]
    return page_payload(total, dto_list, current_page, current_size)


def children(parent_id: int) -> list[dict]:
    session = get_session()
    parent = session.get(Subject, parent_id)
    if parent is None or parent.deleted:
        raise BusinessError(404, "分类不存在")

    items = session.scalars(
        select(Subject)
        .where(Subject.parent_id == parent_id, Subject.deleted.is_(False))
        .order_by(Subject.sort.asc(), Subject.create_date.asc())
    ).all()
    names = _user_names(list(items))
    result = []
    for subject in items:
        dto = _to_dto(subject, names)
        dto["parentName"] = parent.title
        result.append(dto)
    return result


def all_first_level() -> list[dict]:
    items = get_session().scalars(
        select(Subject)
        .where(Subject.parent_id == -1, Subject.deleted.is_(False))
        .order_by(Subject.sort.asc(), Subject.create_date.asc())
    ).all()
    return [subject_dto(subject) for subject in items]


def _title_for(data: dict, level: int) -> str:
    if level == 1:
        return str(data.get("firstLevelName") or "").strip()
    return str(data.get("secondLevelName") or "").strip()


def _ensure_unique(parent_id: int, title: str, exclude_id: int | None = None) -> None:
    stmt = select(Subject).where(
        Subject.parent_id == parent_id,
        Subject.title == title,
        Subject.deleted.is_(False),
    )
    if exclude_id is not None:
        stmt = stmt.where(Subject.id != exclude_id)
    if get_session().scalar(stmt) is not None:
        raise BusinessError(400, "分类名称已存在")


def save_or_update(data: dict, actor: User) -> None:
    session = get_session()
    level = _as_int(data.get("subjectLevel"))
    if level not in (1, 2):
        raise BusinessError(400, "分类层级不合法")

    subject_id = _as_int(data.get("id"))
    sort = _as_int(data.get("sort")) or 0
    title = _title_for(data, level)
    if not title:
        raise BusinessError(400, "分类名称不能为空")

    if subject_id is None:
        if level == 1:
            parent_id = -1
        else:
            first_level = _as_int(data.get("firstLevel"))
            if first_level is None:
                raise BusinessError(400, "一级分类不能为空")
            parent = session.get(Subject, first_level)
            if parent is None or parent.deleted or parent.parent_id != -1:
                raise BusinessError(400, "一级分类不存在")
            parent_id = first_level

        _ensure_unique(parent_id, title)
        now = utcnow()
        session.add(
            Subject(
                parent_id=parent_id,
                title=title,
                sort=sort,
                deleted=False,
                create_user_id=actor.id,
                create_date=now,
            )
        )
        session.commit()
        return

    subject = session.get(Subject, subject_id)
    if subject is None or subject.deleted:
        raise BusinessError(404, "分类不存在")

    _ensure_unique(subject.parent_id, title, exclude_id=subject.id)
    subject.title = title
    subject.sort = sort
    subject.update_user_id = actor.id
    subject.update_date = utcnow()
    session.commit()


def cascader() -> list[dict]:
    session = get_session()
    parents = session.scalars(
        select(Subject)
        .where(Subject.parent_id == -1, Subject.deleted.is_(False))
        .order_by(Subject.sort.asc(), Subject.create_date.asc())
    ).all()
    if not parents:
        return []

    parent_ids = [parent.id for parent in parents]
    children_rows = session.scalars(
        select(Subject)
        .where(Subject.parent_id.in_(parent_ids), Subject.deleted.is_(False))
        .order_by(Subject.sort.asc(), Subject.create_date.asc())
    ).all()
    grouped: dict[int, list[dict]] = {}
    for child in children_rows:
        grouped.setdefault(child.parent_id, []).append(subject_cascader_dto(child))

    return [subject_cascader_dto(parent, grouped.get(parent.id, [])) for parent in parents]
