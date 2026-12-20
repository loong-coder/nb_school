import math

from sqlalchemy import select

from app.db import get_session
from app.dto import learn_record_dto
from app.models import Course, LearnRecord, User, Video, utcnow
from app.responses import BusinessError, to_millis
from app.storage import get_storage

FINISH_RATIO = 0.9
MAX_PROGRESS_SECONDS = 100_000_000
MAX_BIGINT = 2**63 - 1


def _parse_video_id(value) -> int:
    if isinstance(value, bool) or value is None or value == "":
        raise BusinessError(400, "videoId 不能为空")
    if isinstance(value, int):
        video_id = value
    elif isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer():
            raise BusinessError(400, "videoId 不能为空")
        video_id = int(value)
    elif isinstance(value, str):
        if not value.strip().isdigit():
            raise BusinessError(400, "videoId 不能为空")
        video_id = int(value.strip())
    else:
        raise BusinessError(400, "videoId 不能为空")
    if video_id <= 0 or video_id > MAX_BIGINT:
        raise BusinessError(400, "videoId 不能为空")
    return video_id


def _parse_progress(value) -> int:
    if isinstance(value, bool) or value is None or value == "":
        raise BusinessError(400, "学习进度不合法")
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        raise BusinessError(400, "学习进度不合法")
    if (
        not math.isfinite(number)
        or number < 0
        or number > MAX_PROGRESS_SECONDS
    ):
        raise BusinessError(400, "学习进度不合法")
    return math.floor(number)


def report(user: User, data: dict) -> dict:
    session = get_session()
    video_id = _parse_video_id(data.get("videoId"))
    video = session.get(Video, video_id)
    if video is None or video.deleted:
        raise BusinessError(404, "章节不存在")

    reported_progress = _parse_progress(data.get("progress"))
    reported_finished = bool(data.get("finished"))

    duration = float(video.duration) if video.duration is not None else None
    now = utcnow()
    record = session.scalar(
        select(LearnRecord).where(
            LearnRecord.user_id == user.id,
            LearnRecord.video_id == video_id,
            LearnRecord.deleted.is_(False),
        )
    )
    if record is None:
        record = LearnRecord(
            user_id=user.id,
            video_id=video_id,
            progress=0,
            finished=False,
            last_learn_date=now,
            deleted=False,
            create_user_id=user.id,
            create_date=now,
        )
        session.add(record)

    progress = max(record.progress or 0, reported_progress)
    if duration is not None and duration > 0:
        progress = min(progress, math.ceil(duration))
        finished_by_ratio = progress >= FINISH_RATIO * duration
    else:
        finished_by_ratio = False

    record.progress = progress
    record.finished = (
        bool(record.finished) or reported_finished or finished_by_ratio
    )
    record.last_learn_date = now
    record.update_user_id = user.id
    record.update_date = now
    session.commit()
    return {
        "videoId": video_id,
        "progress": record.progress,
        "finished": record.finished,
    }


def course_progress(course_id: int, user: User) -> dict:
    session = get_session()
    course = session.get(Course, course_id)
    if course is None or course.deleted:
        raise BusinessError(404, "课程不存在")

    videos = session.scalars(
        select(Video)
        .where(Video.course_id == course_id, Video.deleted.is_(False))
        .order_by(Video.sort.asc(), Video.id.asc())
    ).all()
    total = len(videos)
    video_ids = [video.id for video in videos]
    records = []
    if video_ids:
        records = session.scalars(
            select(LearnRecord).where(
                LearnRecord.user_id == user.id,
                LearnRecord.video_id.in_(video_ids),
                LearnRecord.deleted.is_(False),
            )
        ).all()
    by_video = {record.video_id: record for record in records}
    ordered = [by_video[video.id] for video in videos if video.id in by_video]
    finished_count = sum(1 for record in ordered if record.finished)
    percent = (finished_count * 100 // total) if total else 0
    return {
        "courseId": course_id,
        "finishedCount": finished_count,
        "total": total,
        "percent": percent,
        "records": [learn_record_dto(record) for record in ordered],
    }


def my_courses(user: User) -> list[dict]:
    session = get_session()
    records = session.scalars(
        select(LearnRecord).where(
            LearnRecord.user_id == user.id,
            LearnRecord.deleted.is_(False),
        )
    ).all()
    if not records:
        return []

    video_ids = {record.video_id for record in records}
    videos = session.scalars(
        select(Video).where(Video.id.in_(video_ids), Video.deleted.is_(False))
    ).all()
    video_by_id = {video.id: video for video in videos}

    course_ids = {
        video.course_id for video in videos if video.course_id is not None
    }
    courses = session.scalars(
        select(Course).where(Course.id.in_(course_ids), Course.deleted.is_(False))
    ).all()
    course_by_id = {course.id: course for course in courses}
    if not course_by_id:
        return []

    valid_records = [
        record
        for record in records
        if record.video_id in video_by_id
        and video_by_id[record.video_id].course_id in course_by_id
    ]

    all_videos = session.scalars(
        select(Video).where(
            Video.course_id.in_(list(course_by_id.keys())),
            Video.deleted.is_(False),
        )
    ).all()
    totals: dict[int, int] = {}
    for video in all_videos:
        totals[video.course_id] = totals.get(video.course_id, 0) + 1

    teacher_ids = {
        course.teacher_id for course in courses if course.teacher_id is not None
    }
    teachers = (
        session.scalars(select(User).where(User.id.in_(teacher_ids))).all()
        if teacher_ids
        else []
    )
    teacher_names = {teacher.id: teacher.name for teacher in teachers}

    grouped: dict[int, list[LearnRecord]] = {}
    for record in valid_records:
        course_id = video_by_id[record.video_id].course_id
        grouped.setdefault(course_id, []).append(record)

    items = []
    for course_id, course_records in grouped.items():
        total = totals.get(course_id, 0)
        if total == 0:
            continue
        course = course_by_id[course_id]
        finished_count = sum(1 for record in course_records if record.finished)
        last_record = max(course_records, key=lambda record: record.last_learn_date)
        last_video = video_by_id[last_record.video_id]
        items.append(
            (
                last_record.last_learn_date,
                {
                    "courseId": course.id,
                    "title": course.title,
                    "cover": get_storage().asset_url(course.cover),
                    "teacherName": teacher_names.get(course.teacher_id, ""),
                    "finishedCount": finished_count,
                    "total": total,
                    "percent": finished_count * 100 // total,
                    "lastVideoId": last_video.id,
                    "lastVideoTitle": last_video.title,
                    "lastLearnDate": to_millis(last_record.last_learn_date),
                },
            )
        )
    items.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in items]
