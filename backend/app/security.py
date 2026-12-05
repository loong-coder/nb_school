from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import current_app, g, request
from sqlalchemy import select
from werkzeug.security import check_password_hash, generate_password_hash

from app.db import get_session
from app.models import User
from app.responses import BusinessError


def hash_password(raw: str) -> str:
    return generate_password_hash(raw)


def verify_password(raw: str, hashed: str) -> bool:
    try:
        return check_password_hash(hashed, raw)
    except ValueError:
        return False


def _token_key(email: str) -> str:
    return f"TOKEN_{email}"


def generate_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    expire_seconds = current_app.config["JWT_EXPIRE_SECONDS"]
    payload = {
        "email": user.email,
        "userId": str(user.id),
        "iat": now,
        "exp": now + timedelta(seconds=expire_seconds),
    }
    token = jwt.encode(payload, current_app.config["JWT_SECRET"], algorithm="HS256")
    current_app.extensions["redis"].setex(_token_key(user.email), expire_seconds, token)
    return token


def revoke_token(email: str) -> None:
    current_app.extensions["redis"].delete(_token_key(email))


def _authenticate(required: bool) -> User | None:
    token = (request.headers.get("Authorization") or "").strip()
    if token.lower().startswith("bearer "):
        token = token[7:].strip()

    if not token:
        if required:
            raise BusinessError(401, "用户未登录")
        return None

    try:
        payload = jwt.decode(
            token,
            current_app.config["JWT_SECRET"],
            algorithms=["HS256"],
        )
    except jwt.PyJWTError:
        if required:
            raise BusinessError(401, "Token认证失败")
        return None

    email = payload.get("email")
    if not email:
        if required:
            raise BusinessError(401, "Token认证失败")
        return None

    cached = current_app.extensions["redis"].get(_token_key(email))
    if cached != token:
        if required:
            raise BusinessError(401, "Token认证失败")
        return None

    user = get_session().scalar(
        select(User).where(User.email == email, User.deleted.is_(False))
    )
    if user is None or user.disable:
        if required:
            raise BusinessError(401, "Token认证失败")
        return None
    return user


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        g.current_user = _authenticate(required=True)
        return fn(*args, **kwargs)

    return wrapper


def roles_required(*roles: int):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            g.current_user = _authenticate(required=True)
            if g.current_user.role not in roles:
                raise BusinessError(403, "无权限")
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def optional_login(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        g.current_user = _authenticate(required=False)
        return fn(*args, **kwargs)

    return wrapper


def current_user() -> User | None:
    return getattr(g, "current_user", None)
