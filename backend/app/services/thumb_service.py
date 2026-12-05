from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.db import get_session
from app.models import Course, ThumbUp, utcnow
from app.responses import BusinessError


def _ensure_business(business_type: int, business_id: int) -> None:
    if business_type != 1:
        raise BusinessError(400, "业务类型不支持")
    course = get_session().get(Course, business_id)
    if course is None or course.deleted:
        raise BusinessError(404, "课程不存在")


def query_status(user_id: int, business_type: int, business_id: int) -> dict:
    _ensure_business(business_type, business_id)
    session = get_session()

    count = session.scalar(
        select(func.count(ThumbUp.id)).where(
            ThumbUp.business_type == business_type,
            ThumbUp.business_id == business_id,
            ThumbUp.thumb_up.is_(True),
            ThumbUp.deleted.is_(False),
        )
    )
    row = session.scalar(
        select(ThumbUp).where(
            ThumbUp.user_id == user_id,
            ThumbUp.business_type == business_type,
            ThumbUp.business_id == business_id,
            ThumbUp.deleted.is_(False),
        )
    )
    return {"count": int(count or 0), "thumbUp": bool(row and row.thumb_up)}


def set_status(user_id: int, business_type: int, business_id: int, thumb_up: bool) -> None:
    _ensure_business(business_type, business_id)
    session = get_session()
    row = session.scalar(
        select(ThumbUp).where(
            ThumbUp.user_id == user_id,
            ThumbUp.business_type == business_type,
            ThumbUp.business_id == business_id,
            ThumbUp.deleted.is_(False),
        )
    )
    now = utcnow()
    if row is not None:
        row.thumb_up = bool(thumb_up)
        row.update_user_id = user_id
        row.update_date = now
        session.commit()
        return

    row = ThumbUp(
        user_id=user_id,
        business_type=business_type,
        business_id=business_id,
        thumb_up=bool(thumb_up),
        deleted=False,
        create_user_id=user_id,
        create_date=now,
    )
    session.add(row)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        row = session.scalar(
            select(ThumbUp).where(
                ThumbUp.user_id == user_id,
                ThumbUp.business_type == business_type,
                ThumbUp.business_id == business_id,
                ThumbUp.deleted.is_(False),
            )
        )
        if row is not None:
            row.thumb_up = bool(thumb_up)
            row.update_user_id = user_id
            row.update_date = utcnow()
            session.commit()
