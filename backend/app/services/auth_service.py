from flask import current_app
from sqlalchemy import select

from app.db import get_session
from app.models import User, utcnow
from app.responses import BusinessError
from app.security import generate_token, hash_password, revoke_token, verify_password


def _consume_captcha(random_code: str | None, code: str | None) -> None:
    if not random_code or not code:
        raise BusinessError(400, "验证码错误")

    key = f"captcha:{random_code}"
    redis_client = current_app.extensions["redis"]
    cached = redis_client.get(key)
    redis_client.delete(key)
    if not cached or cached.lower() != code.lower():
        raise BusinessError(400, "验证码错误")


def _find_by_email(email: str) -> User | None:
    return get_session().scalar(
        select(User).where(User.email == email, User.deleted.is_(False))
    )


def login(email: str, password: str, random_code: str, code: str) -> str:
    _consume_captcha(random_code, code)

    user = _find_by_email((email or "").strip())
    if user is None or not verify_password(password or "", user.pass_word):
        raise BusinessError(400, "账号或密码错误")
    if user.disable:
        raise BusinessError(400, "账号已被禁用")

    session = get_session()
    user.last_login_date = utcnow()
    session.commit()
    return generate_token(user)


def sign_in(data: dict) -> None:
    _consume_captcha(data.get("randomCode"), data.get("code"))

    email = str(data.get("email") or "").strip()
    phone_no = str(data.get("phoneNo") or "").strip()
    password = data.get("passWord") or ""

    if not email:
        raise BusinessError(400, "Email不能为空")
    if not phone_no:
        raise BusinessError(400, "手机号不能为空")
    if not isinstance(password, str) or not 6 <= len(password) <= 12:
        raise BusinessError(400, "密码长度需为 6-12 位")

    session = get_session()
    if session.scalar(select(User).where(User.email == email)) is not None:
        raise BusinessError(400, "用户已经注册!")

    now = utcnow()
    gender = data.get("gender")
    user = User(
        name=str(data.get("name") or ""),
        email=email,
        pass_word=hash_password(password),
        role=3,
        gender=True if gender is None else bool(gender),
        phone_no=phone_no,
        register_date=now,
        create_date=now,
        disable=False,
        deleted=False,
    )
    session.add(user)
    session.commit()


def logout(email: str) -> None:
    revoke_token(email)
