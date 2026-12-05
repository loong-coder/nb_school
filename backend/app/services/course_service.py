from sqlalchemy import select

from app.db import get_session, paginate
from app.dto import course_dto
from app.models import Course, Subject, User, utcnow
from app.responses import BusinessError, page_payload


def _as_int(value) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _build_course_query(query: dict, actor: User | None):
    stmt = select(Course).where(Course.deleted.is_(False))

    title = query.get("title")
    if title:
        stmt = stmt.where(Course.title.like(f"%{title}%"))

    status = _as_int(query.get("status"))
    if status is not None:
        stmt = stmt.where(Course.status == status)

    subject_parent_id = _as_int(query.get("subjectParentId"))
    if subject_parent_id is not None:
        stmt = stmt.where(Course.subject_parent_id == subject_parent_id)

    teacher_id = _as_int(query.get("teacherId"))
    if actor is not None and actor.role == 2:
        stmt = stmt.where(Course.teacher_id == actor.id)
    elif teacher_id is not None:
        stmt = stmt.where(Course.teacher_id == teacher_id)

    return stmt.order_by(Course.create_date.desc(), Course.id.desc())


def _fill_course_names(courses: list[Course]) -> list[dict]:
    if not courses:
        return []

    user_ids = set()
    subject_ids = set()
    for course in courses:
        if course.teacher_id is not None:
            user_ids.add(course.teacher_id)
        if course.create_user_id is not None:
            user_ids.add(course.create_user_id)
        if course.subject_id is not None:
            subject_ids.add(course.subject_id)
        if course.subject_parent_id is not None:
            subject_ids.add(course.subject_parent_id)

    session = get_session()
    users = session.scalars(select(User).where(User.id.in_(user_ids))).all() if user_ids else []
    subjects = (
        session.scalars(select(Subject).where(Subject.id.in_(subject_ids))).all()
        if subject_ids
        else []
    )
    user_names = {user.id: user.name for user in users}
    subject_names = {subject.id: subject.title for subject in subjects}

    return [
        course_dto(
            course,
            teacher_name=user_names.get(course.teacher_id, ""),
            subject_name=subject_names.get(course.subject_id, ""),
            subject_parent_name=subject_names.get(course.subject_parent_id, ""),
            create_user_name=user_names.get(course.create_user_id, ""),
        )
        for course in courses
    ]


def admin_list(query: dict, actor: User) -> dict:
    current_page = _as_int(query.get("pageNum"))
    current_size = _as_int(query.get("size"))
    stmt = _build_course_query(query, actor)
    total, items = paginate(get_session(), stmt, current_page, current_size)
    return page_payload(total, _fill_course_names(list(items)), current_page, current_size)


def _validate_refs(teacher_id: int, subject_id: int, subject_parent_id: int) -> None:
    session = get_session()
    teacher = session.get(User, teacher_id)
    if teacher is None or teacher.deleted or teacher.role != 2:
        raise BusinessError(400, "授课教师不存在")

    subject = session.get(Subject, subject_id)
    if subject is None or subject.deleted:
        raise BusinessError(400, "课程分类不存在")
    if subject.parent_id != subject_parent_id:
        raise BusinessError(400, "分类层级不匹配")


def save_or_update(data: dict, actor: User) -> None:
    session = get_session()
    course_id = _as_int(data.get("id"))
    teacher_id = _as_int(data.get("teacherId"))
    subject_id = _as_int(data.get("subjectId"))
    subject_parent_id = _as_int(data.get("subjectParentId"))
    title = str(data.get("title") or "").strip()

    if not title:
        raise BusinessError(400, "课程名称不能为空")
    if actor.role == 2:
        teacher_id = actor.id
    if teacher_id is None or subject_id is None or subject_parent_id is None:
        raise BusinessError(400, "课程参数不完整")

    _validate_refs(teacher_id, subject_id, subject_parent_id)

    if course_id is None:
        now = utcnow()
        course = Course(
            teacher_id=teacher_id,
            subject_id=subject_id,
            subject_parent_id=subject_parent_id,
            title=title,
            price=_as_int(data.get("price")),
            lesson_num=_as_int(data.get("lessonNum")),
            cover=data.get("cover"),
            view_count=0,
            status=_as_int(data.get("status")) or 2,
            deleted=False,
            create_user_id=actor.id,
            create_date=now,
        )
        session.add(course)
        session.commit()
        return

    course = session.get(Course, course_id)
    if course is None or course.deleted:
        raise BusinessError(404, "课程不存在")
    if actor.role == 2 and course.teacher_id != actor.id:
        raise BusinessError(403, "无权限")

    course.teacher_id = teacher_id
    course.subject_id = subject_id
    course.subject_parent_id = subject_parent_id
    course.title = title
    if "price" in data:
        course.price = _as_int(data.get("price"))
    if "lessonNum" in data:
        course.lesson_num = _as_int(data.get("lessonNum"))
    if "cover" in data:
        course.cover = data.get("cover")
    if "status" in data:
        course.status = _as_int(data.get("status")) or 2
    course.update_user_id = actor.id
    course.update_date = utcnow()
    session.commit()


def _owned_course_or_403(course_id: int, actor: User) -> Course:
    course = get_session().get(Course, course_id)
    if course is None or course.deleted:
        raise BusinessError(404, "课程不存在")
    if actor.role == 2 and course.teacher_id != actor.id:
        raise BusinessError(403, "无权限")
    return course
