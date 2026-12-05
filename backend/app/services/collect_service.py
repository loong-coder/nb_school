from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.db import get_session
from app.models import Collect, Course, utcnow
from app.responses import BusinessError


def _ensure_course(course_id: int) -> None:
    course = get_session().get(Course, course_id)
    if course is None or course.deleted:
        raise BusinessError(404, "课程不存在")


def is_collected(user_id: int, course_id: int) -> bool:
    row = get_session().scalar(
        select(Collect).where(
            Collect.user_id == user_id,
            Collect.course_id == course_id,
            Collect.deleted.is_(False),
        )
    )
    return bool(row and row.is_collect)


def collected_course_ids(user_id: int) -> list[int]:
    rows = get_session().scalars(
        select(Collect.course_id).where(
            Collect.user_id == user_id,
            Collect.is_collect.is_(True),
            Collect.deleted.is_(False),
        )
    ).all()
    return [value for value in rows if value is not None]


def set_status(user_id: int, course_id: int, is_collect: bool) -> None:
    _ensure_course(course_id)
    session = get_session()
    row = session.scalar(
        select(Collect).where(
            Collect.user_id == user_id,
            Collect.course_id == course_id,
            Collect.deleted.is_(False),
        )
    )
    now = utcnow()
    if row is not None:
        row.is_collect = bool(is_collect)
        row.update_user_id = user_id
        row.update_date = now
        session.commit()
        return

    row = Collect(
        user_id=user_id,
        course_id=course_id,
        is_collect=bool(is_collect),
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
            select(Collect).where(
                Collect.user_id == user_id,
                Collect.course_id == course_id,
                Collect.deleted.is_(False),
            )
        )
        if row is not None:
            row.is_collect = bool(is_collect)
            row.update_user_id = user_id
            row.update_date = utcnow()
            session.commit()
