from sqlalchemy import select

from app.db import get_session, paginate
from app.dto import comment_dto
from app.models import Comment, Course, User, utcnow
from app.responses import BusinessError, page_payload


def _as_int(value) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def list_comments(course_id, page_num, size) -> dict:
    course_id = _as_int(course_id)
    if course_id is None:
        raise BusinessError(400, "courseId 不能为空")

    session = get_session()
    stmt = select(Comment).where(
        Comment.course_id == course_id,
        Comment.deleted.is_(False),
    ).order_by(Comment.create_date.desc(), Comment.id.desc())

    current_page = _as_int(page_num)
    current_size = _as_int(size)
    total, items = paginate(session, stmt, current_page, current_size)

    user_ids = {comment.user_id for comment in items if comment.user_id is not None}
    users = session.scalars(select(User).where(User.id.in_(user_ids))).all() if user_ids else []
    names = {user.id: user.name for user in users}

    dto_list = [
        comment_dto(comment, names.get(comment.user_id, "匿名"))
        for comment in items
    ]
    return page_payload(total, dto_list, current_page, current_size)


def add_comment(course_id, text, actor: User) -> None:
    course_id = _as_int(course_id)
    if course_id is None:
        raise BusinessError(400, "courseId 不能为空")

    content = str(text or "").strip()
    if not content:
        raise BusinessError(400, "评论内容不能为空")
    if len(content) > 500:
        raise BusinessError(400, "评论内容不能超过 500 字")

    session = get_session()
    course = session.get(Course, course_id)
    if course is None or course.deleted:
        raise BusinessError(404, "课程不存在")

    now = utcnow()
    session.add(
        Comment(
            course_id=course_id,
            user_id=actor.id,
            comment=content,
            deleted=False,
            create_user_id=actor.id,
            create_date=now,
        )
    )
    session.commit()
