from sqlalchemy import select

from app.db import get_session, paginate
from app.dto import video_dto
from app.models import User, Video, utcnow
from app.responses import BusinessError, page_payload
from app.services.course_service import _owned_course_or_403
from app.storage import get_storage


def _as_int(value) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _as_float(value) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def list_videos(course_id, title: str | None, page_num, size, actor: User) -> dict:
    course_id = _as_int(course_id)
    if course_id is None:
        raise BusinessError(400, "courseId 不能为空")
    _owned_course_or_403(course_id, actor)

    stmt = select(Video).where(Video.course_id == course_id, Video.deleted.is_(False))
    if title:
        stmt = stmt.where(Video.title.like(f"%{title}%"))
    stmt = stmt.order_by(Video.create_date.desc(), Video.id.desc())

    current_page = _as_int(page_num)
    current_size = _as_int(size)
    total, items = paginate(get_session(), stmt, current_page, current_size)
    return page_payload(total, [video_dto(video) for video in items], current_page, current_size)


def save_or_update(data: dict, actor: User) -> None:
    session = get_session()
    course_id = _as_int(data.get("courseId"))
    if course_id is None:
        raise BusinessError(400, "courseId 不能为空")
    _owned_course_or_403(course_id, actor)

    video_id = _as_int(data.get("id"))
    if video_id is None:
        now = utcnow()
        video = Video(
            course_id=course_id,
            title=data.get("title"),
            video_source=get_storage().object_key(data.get("videoSource")),
            video_original_name=data.get("videoOriginalName"),
            sort=_as_int(data.get("sort")),
            duration=_as_float(data.get("duration")),
            size=_as_int(data.get("size")),
            play_count=0,
            praise_count=0,
            deleted=False,
            create_user_id=actor.id,
            create_date=now,
        )
        session.add(video)
        session.commit()
        return

    video = session.get(Video, video_id)
    if video is None or video.deleted:
        raise BusinessError(404, "章节不存在")
    _owned_course_or_403(video.course_id, actor)

    video.course_id = course_id
    if "title" in data:
        video.title = data.get("title")
    if "videoSource" in data:
        video.video_source = get_storage().object_key(data.get("videoSource"))
    if "videoOriginalName" in data:
        video.video_original_name = data.get("videoOriginalName")
    if "sort" in data:
        video.sort = _as_int(data.get("sort"))
    if "duration" in data:
        video.duration = _as_float(data.get("duration"))
    if "size" in data:
        video.size = _as_int(data.get("size"))
    video.update_user_id = actor.id
    video.update_date = utcnow()
    session.commit()


def delete(video_id: int, actor: User) -> None:
    session = get_session()
    video = session.get(Video, video_id)
    if video is None or video.deleted:
        return

    _owned_course_or_403(video.course_id, actor)
    video.deleted = True
    video.update_user_id = actor.id
    video.update_date = utcnow()
    session.commit()


def list_by_course(course_id: int) -> list[dict]:
    items = get_session().scalars(
        select(Video)
        .where(Video.course_id == course_id, Video.deleted.is_(False))
        .order_by(Video.sort.asc(), Video.id.asc())
    ).all()
    return [video_dto(video) for video in items]
