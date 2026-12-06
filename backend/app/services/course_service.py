from sqlalchemy import func, select, update

from app.db import get_session, paginate
from app.dto import course_dto
from app.models import Course, Subject, User, utcnow
from app.responses import BusinessError, page_payload
from app.services import collect_service
from app.storage import get_storage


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
            cover=get_storage().object_key(data.get("cover")),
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
        course.cover = get_storage().object_key(data.get("cover"))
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


def _chunk(items: list, size: int = 4) -> list[list]:
    return [items[index : index + size] for index in range(0, len(items), size)]


def detail(course_id: int, viewer: User | None) -> dict:
    course = get_session().get(Course, course_id)
    if course is None or course.deleted:
        raise BusinessError(404, "课程不存在")

    dto = _fill_course_names([course])[0]
    if viewer is not None:
        dto["isCollect"] = collect_service.is_collected(viewer.id, course_id)
    return dto


def index_query() -> dict:
    session = get_session()
    popular = session.scalars(
        select(Course)
        .where(Course.status == 1, Course.deleted.is_(False))
        .order_by(Course.view_count.desc(), Course.create_date.desc())
        .limit(8)
    ).all()
    newest = session.scalars(
        select(Course)
        .where(Course.status == 1, Course.deleted.is_(False))
        .order_by(Course.create_date.desc())
        .limit(8)
    ).all()

    return {
        "popularEduCourseDtos": _chunk(_fill_course_names(list(popular))),
        "newestEduCourseDtos": _chunk(_fill_course_names(list(newest))),
    }


def page_course_list(query: dict, viewer: User | None) -> dict:
    current_page = _as_int(query.get("pageNum"))
    current_size = _as_int(query.get("size"))
    query_collect = bool(query.get("queryCollect"))

    if query_collect and viewer is None:
        return page_payload(0, [], current_page, current_size)

    stmt = _build_course_query(query, viewer)
    if query_collect and viewer is not None:
        collected_ids = collect_service.collected_course_ids(viewer.id)
        if not collected_ids:
            return page_payload(0, [], current_page, current_size)
        stmt = stmt.where(Course.id.in_(collected_ids))

    total, items = paginate(get_session(), stmt, current_page, current_size)
    dto_list = _fill_course_names(list(items))

    if viewer is not None:
        collected = set(collect_service.collected_course_ids(viewer.id))
        for item in dto_list:
            item["isCollect"] = item["id"] in collected

    return page_payload(total, _chunk(dto_list), current_page, current_size)


def increment_view(course_id: int) -> None:
    session = get_session()
    result = session.execute(
        update(Course)
        .where(Course.id == course_id, Course.deleted.is_(False))
        .values(view_count=func.coalesce(Course.view_count, 0) + 1)
    )
    session.commit()
    if result.rowcount == 0:
        raise BusinessError(404, "课程不存在")


def subject_pie() -> list[dict]:
    session = get_session()
    rows = session.execute(
        select(Course.subject_id, func.count(Course.id))
        .where(Course.status == 1, Course.deleted.is_(False))
        .group_by(Course.subject_id)
    ).all()

    subject_ids = [row[0] for row in rows if row[0] is not None]
    subjects = (
        session.scalars(select(Subject).where(Subject.id.in_(subject_ids))).all()
        if subject_ids
        else []
    )
    names = {subject.id: subject.title for subject in subjects}
    return [
        {"value": int(count), "name": names.get(subject_id, "")}
        for subject_id, count in rows
        if subject_id is not None
    ]


def view_count_top() -> dict:
    courses = get_session().scalars(
        select(Course)
        .where(Course.status == 1, Course.deleted.is_(False))
        .order_by(Course.view_count.desc(), Course.id.desc())
        .limit(10)
    ).all()
    ordered = list(reversed(courses))
    return {
        "titles": [course.title for course in ordered],
        "counts": [course.view_count or 0 for course in ordered],
    }
