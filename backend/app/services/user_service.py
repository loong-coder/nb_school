from sqlalchemy import select

from app.db import get_session, paginate
from app.dto import user_dto
from app.models import User, utcnow
from app.responses import BusinessError, page_payload
from app.security import hash_password, verify_password
from app.storage import get_storage


def _as_int(value) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def list_users(name: str | None, email: str | None, page_num, size) -> dict:
    session = get_session()
    stmt = select(User).where(User.deleted.is_(False))
    if name:
        stmt = stmt.where(User.name.like(f"%{name}%"))
    if email:
        stmt = stmt.where(User.email.like(f"%{email}%"))
    stmt = stmt.order_by(User.create_date.desc(), User.id.desc())

    current_page = _as_int(page_num)
    current_size = _as_int(size)
    total, items = paginate(session, stmt, current_page, current_size)
    return page_payload(total, [user_dto(user) for user in items], current_page, current_size)


def _validate_password(password) -> str:
    if not isinstance(password, str) or not 6 <= len(password) <= 12:
        raise BusinessError(400, "密码长度需为 6-12 位")
    return password


def add_user(data: dict) -> None:
    session = get_session()
    email = str(data.get("email") or "").strip()
    phone_no = str(data.get("phoneNo") or "").strip()
    password = _validate_password(data.get("passWord") or "")

    if not email:
        raise BusinessError(400, "Email不能为空")
    if not phone_no:
        raise BusinessError(400, "手机号不能为空")
    if session.scalar(select(User).where(User.email == email)) is not None:
        raise BusinessError(400, "用户已经注册!")

    role = _as_int(data.get("role"))
    if role is None:
        role = 3
    if role not in (1, 2, 3):
        raise BusinessError(400, "角色不合法")

    gender = data.get("gender")
    now = utcnow()
    user = User(
        name=str(data.get("name") or ""),
        email=email,
        pass_word=hash_password(password),
        role=role,
        gender=True if gender is None else bool(gender),
        phone_no=phone_no,
        avatar=get_storage().object_key(data.get("avatar")),
        register_date=now,
        create_date=now,
        disable=False,
        deleted=False,
    )
    session.add(user)
    session.commit()


def update_user(data: dict) -> None:
    session = get_session()
    user_id = _as_int(data.get("id"))
    if user_id is None:
        raise BusinessError(400, "用户 id 不能为空")

    user = session.get(User, user_id)
    if user is None or user.deleted:
        raise BusinessError(404, "用户不存在")

    for field in ("name", "gender", "phoneNo", "disable"):
        if field in data:
            setattr(user, field, data[field])
    if "avatar" in data:
        user.avatar = get_storage().object_key(data.get("avatar"))
    if "role" in data:
        role = _as_int(data.get("role"))
        if role not in (1, 2, 3):
            raise BusinessError(400, "角色不合法")
        user.role = role

    user.update_date = utcnow()
    session.commit()


def change_password(user: User, current_pass: str, password: str) -> None:
    if not verify_password(current_pass or "", user.pass_word):
        raise BusinessError(400, "旧密码错误")
    _validate_password(password)

    user.pass_word = hash_password(password)
    user.update_date = utcnow()
    get_session().commit()


def teacher_options(current_user: User) -> list[dict]:
    stmt = select(User).where(User.role == 2, User.deleted.is_(False))
    if current_user.role == 2:
        stmt = stmt.where(User.id == current_user.id)
    stmt = stmt.order_by(User.id.asc())
    return [{"id": user.id, "value": user.name} for user in get_session().scalars(stmt)]


def growth() -> dict:
    session = get_session()
    dates = session.scalars(
        select(User.create_date).where(User.deleted.is_(False))
    ).all()

    counts: dict[str, int] = {}
    for value in dates:
        if value is None:
            continue
        key = value.strftime("%Y-%m-%d")
        counts[key] = counts.get(key, 0) + 1

    times = sorted(counts)
    return {"times": times, "series": [counts[time] for time in times]}
