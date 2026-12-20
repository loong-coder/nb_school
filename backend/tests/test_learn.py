from datetime import datetime

import pytest
from sqlalchemy import select

from app.models import Course, LearnRecord, Video, utcnow


@pytest.fixture()
def course(session, users):
    now = utcnow()
    course = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="学习课程",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(course)
    session.commit()
    return course


@pytest.fixture()
def video_with_duration(session, users, course):
    now = utcnow()
    video = Video(
        course_id=course.id,
        title="第一节",
        sort=1,
        duration=100,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(video)
    session.commit()
    return video


@pytest.fixture()
def video_without_duration(session, users, course):
    now = utcnow()
    video = Video(
        course_id=course.id,
        title="第二节",
        sort=2,
        duration=None,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(video)
    session.commit()
    return video


def _report(client, headers, video_id, progress, finished=None):
    data = {"videoId": video_id, "progress": progress}
    if finished is not None:
        data["finished"] = finished
    return client.post("/api/learn/report", json={"data": data}, headers=headers)


def test_report_requires_login(client, video_with_duration):
    resp = client.post(
        "/api/learn/report",
        json={"data": {"videoId": video_with_duration.id, "progress": 1}},
    )
    assert resp.status_code == 401


def test_report_validates_video_id(client, student_headers, session, users, course):
    resp = client.post(
        "/api/learn/report", json={"data": {"progress": 1}}, headers=student_headers
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "videoId 不能为空"

    resp = _report(client, student_headers, 999999, 1)
    assert resp.status_code == 404
    assert resp.get_json()["message"] == "章节不存在"

    deleted_video = Video(
        course_id=course.id,
        title="已删章节",
        sort=9,
        deleted=True,
        create_user_id=users["admin"].id,
        create_date=utcnow(),
    )
    session.add(deleted_video)
    session.commit()
    assert _report(client, student_headers, deleted_video.id, 1).status_code == 404


@pytest.mark.parametrize("bad", [None, -1, -0.5, "abc", True, "NaN", "Infinity", []])
def test_report_rejects_invalid_progress(
    client, student_headers, video_with_duration, bad
):
    payload = {"videoId": video_with_duration.id}
    if bad is not None:
        payload["progress"] = bad
    resp = client.post(
        "/api/learn/report", json={"data": payload}, headers=student_headers
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "学习进度不合法"


@pytest.mark.parametrize("bad", [10**400, -(10**400), 1e30, 100_000_001])
def test_report_rejects_out_of_range_progress(
    client, student_headers, video_without_duration, bad
):
    resp = _report(client, student_headers, video_without_duration.id, bad)
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "学习进度不合法"


@pytest.mark.parametrize("bad", [True, 1.9, 10**30, -5, "abc", [], None])
def test_report_rejects_invalid_video_id_values(client, student_headers, bad):
    resp = client.post(
        "/api/learn/report",
        json={"data": {"videoId": bad, "progress": 1}},
        headers=student_headers,
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "videoId 不能为空"


def test_report_creates_record_and_floors_progress(
    client, student_headers, session, users, video_with_duration
):
    resp = _report(client, student_headers, video_with_duration.id, 12.9)
    assert resp.status_code == 200
    assert resp.get_json()["data"] == {
        "videoId": video_with_duration.id,
        "progress": 12,
        "finished": False,
    }

    session.expire_all()
    record = session.scalar(select(LearnRecord))
    assert record.user_id == users["student"].id
    assert record.video_id == video_with_duration.id
    assert record.progress == 12
    assert record.finished is False
    assert record.last_learn_date is not None
    assert record.create_user_id == users["student"].id


def test_report_progress_is_monotonic_and_finished_is_sticky(
    client, student_headers, session, video_with_duration, video_without_duration
):
    assert (
        _report(client, student_headers, video_with_duration.id, 60).get_json()["data"][
            "progress"
        ]
        == 60
    )
    assert (
        _report(client, student_headers, video_with_duration.id, 20).get_json()["data"][
            "progress"
        ]
        == 60
    )

    assert (
        _report(
            client, student_headers, video_without_duration.id, 10, True
        ).get_json()["data"]["finished"]
        is True
    )
    assert (
        _report(
            client, student_headers, video_without_duration.id, 15, False
        ).get_json()["data"]["finished"]
        is True
    )

    session.expire_all()
    records = {r.video_id: r for r in session.scalars(select(LearnRecord)).all()}
    assert records[video_without_duration.id].finished is True
    assert records[video_without_duration.id].progress == 15


def test_report_finishes_at_ninety_percent_when_duration_known(
    client, student_headers, video_with_duration
):
    assert (
        _report(client, student_headers, video_with_duration.id, 89).get_json()["data"][
            "finished"
        ]
        is False
    )
    data = _report(client, student_headers, video_with_duration.id, 90).get_json()[
        "data"
    ]
    assert data == {"videoId": video_with_duration.id, "progress": 90, "finished": True}


def test_report_caps_progress_at_duration(client, student_headers, video_with_duration):
    data = _report(client, student_headers, video_with_duration.id, 500).get_json()[
        "data"
    ]
    assert data == {"videoId": video_with_duration.id, "progress": 100, "finished": True}


def test_report_finished_true_with_zero_progress(
    client, student_headers, video_without_duration
):
    data = _report(
        client, student_headers, video_without_duration.id, 0, True
    ).get_json()["data"]
    assert data == {
        "videoId": video_without_duration.id,
        "progress": 0,
        "finished": True,
    }


def test_report_zero_duration_does_not_auto_finish(
    client, student_headers, session, users, course
):
    video = Video(
        course_id=course.id,
        title="零时长",
        sort=5,
        duration=0,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=utcnow(),
    )
    session.add(video)
    session.commit()
    data = _report(client, student_headers, video.id, 0).get_json()["data"]
    assert data == {"videoId": video.id, "progress": 0, "finished": False}


def test_report_isolated_per_user(
    client, student_headers, admin_headers, session, video_with_duration
):
    _report(client, student_headers, video_with_duration.id, 30)
    _report(client, admin_headers, video_with_duration.id, 70)
    session.expire_all()
    assert len(session.scalars(select(LearnRecord)).all()) == 2


def _course_progress(client, headers, course_id):
    return client.get(f"/api/learn/courseProgress/{course_id}", headers=headers)


def test_course_progress_requires_login(client, course):
    assert client.get(f"/api/learn/courseProgress/{course.id}").status_code == 401


def test_course_progress_rejects_missing_or_deleted_course(
    client, student_headers, session, course
):
    missing = _course_progress(client, student_headers, 999999)
    assert missing.status_code == 404
    assert missing.get_json()["message"] == "课程不存在"
    course.deleted = True
    session.commit()
    assert _course_progress(client, student_headers, course.id).status_code == 404


def test_course_progress_aggregates_and_orders_records(
    client, student_headers, admin_headers, session, users, course, video_with_duration
):
    now = utcnow()
    video_second = Video(
        course_id=course.id,
        title="第二节",
        sort=2,
        duration=None,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    video_deleted = Video(
        course_id=course.id,
        title="已删章节",
        sort=0,
        duration=100,
        deleted=True,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add_all([video_second, video_deleted])
    session.flush()
    # 历史遗留：已删除章节上的记录不应计入
    session.add(
        LearnRecord(
            user_id=users["student"].id,
            video_id=video_deleted.id,
            progress=100,
            finished=True,
            last_learn_date=now,
            deleted=False,
            create_user_id=users["student"].id,
            create_date=now,
        )
    )
    session.commit()

    assert _course_progress(client, student_headers, course.id).get_json()["data"] == {
        "courseId": course.id,
        "finishedCount": 0,
        "total": 2,
        "percent": 0,
        "records": [],
    }

    _report(client, student_headers, video_second.id, 10, True)
    _report(client, student_headers, video_with_duration.id, 33)
    _report(client, admin_headers, video_with_duration.id, 100, True)

    data = _course_progress(client, student_headers, course.id).get_json()["data"]
    assert data["finishedCount"] == 1
    assert data["total"] == 2
    assert data["percent"] == 50
    assert [r["videoId"] for r in data["records"]] == [
        video_with_duration.id,
        video_second.id,
    ]
    first = data["records"][0]
    assert first["progress"] == 33
    assert first["finished"] is False
    assert first["lastLearnDate"] > 0
    assert data["records"][1]["finished"] is True


def test_course_progress_percent_floors(
    client, student_headers, session, users, course, video_with_duration
):
    now = utcnow()
    session.add_all(
        [
            Video(
                course_id=course.id,
                title=f"章节{i}",
                sort=i,
                deleted=False,
                create_user_id=users["admin"].id,
                create_date=now,
            )
            for i in (2, 3)
        ]
    )
    session.commit()
    _report(client, student_headers, video_with_duration.id, 100, True)
    data = _course_progress(client, student_headers, course.id).get_json()["data"]
    assert (data["finishedCount"], data["total"], data["percent"]) == (1, 3, 33)


def test_course_progress_course_without_videos(client, student_headers, course):
    data = _course_progress(client, student_headers, course.id).get_json()["data"]
    assert data == {
        "courseId": course.id,
        "finishedCount": 0,
        "total": 0,
        "percent": 0,
        "records": [],
    }


def test_course_progress_follows_video_course_id(
    client, student_headers, session, users, course, video_with_duration
):
    _report(client, student_headers, video_with_duration.id, 100, True)
    other = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="另一课程",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=utcnow(),
    )
    session.add(other)
    session.commit()
    session.expire_all()
    session.get(Video, video_with_duration.id).course_id = other.id
    session.commit()

    old = _course_progress(client, student_headers, course.id).get_json()["data"]
    assert (old["total"], old["finishedCount"], old["records"]) == (0, 0, [])
    new = _course_progress(client, student_headers, other.id).get_json()["data"]
    assert (new["total"], new["finishedCount"], new["percent"]) == (1, 1, 100)


def _my_courses(client, headers):
    return client.get("/api/learn/myCourses", headers=headers).get_json()["data"]


def test_my_courses_requires_login(client):
    assert client.get("/api/learn/myCourses").status_code == 401


def test_my_courses_empty_for_new_user(client, student_headers):
    assert _my_courses(client, student_headers) == []


def test_my_courses_aggregates_orders_and_resolves_cover(
    client, student_headers, session, users, course, video_with_duration
):
    now = utcnow()
    course.cover = "static/course-cover-placeholder.png"
    video_second = Video(
        course_id=course.id,
        title="第二节",
        sort=2,
        duration=None,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    other_course = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="另一门课",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add_all([video_second, other_course])
    session.flush()
    other_video = Video(
        course_id=other_course.id,
        title="另一章节",
        sort=1,
        duration=50,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(other_video)
    session.commit()

    _report(client, student_headers, video_with_duration.id, 33)
    _report(client, student_headers, video_second.id, 10, True)
    _report(client, student_headers, other_video.id, 50, True)

    session.expire_all()
    records = {
        r.video_id: r
        for r in session.scalars(
            select(LearnRecord).where(LearnRecord.user_id == users["student"].id)
        ).all()
    }
    records[video_with_duration.id].last_learn_date = datetime(2026, 1, 1, 8, 0, 0)
    records[video_second.id].last_learn_date = datetime(2026, 1, 1, 9, 0, 0)
    records[other_video.id].last_learn_date = datetime(2026, 1, 2, 8, 0, 0)
    session.commit()

    items = _my_courses(client, student_headers)
    assert [item["courseId"] for item in items] == [other_course.id, course.id]

    other, learned = items
    assert other == {
        "courseId": other_course.id,
        "title": "另一门课",
        "cover": None,
        "teacherName": users["teacher"].name,
        "finishedCount": 1,
        "total": 1,
        "percent": 100,
        "lastVideoId": other_video.id,
        "lastVideoTitle": "另一章节",
        "lastLearnDate": other["lastLearnDate"],
    }
    assert other["lastLearnDate"] > 0
    assert learned["title"] == "学习课程"
    assert (
        learned["cover"]
        == "http://minio.test/nb-school/static/course-cover-placeholder.png"
    )
    assert learned["teacherName"] == users["teacher"].name
    assert (learned["finishedCount"], learned["total"], learned["percent"]) == (1, 2, 50)
    assert learned["lastVideoId"] == video_second.id
    assert learned["lastVideoTitle"] == "第二节"


def test_my_courses_excludes_deleted_courses_and_videos(
    client, student_headers, session, users, course, video_with_duration
):
    now = utcnow()
    deleted_course = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="已删课程",
        view_count=0,
        status=1,
        deleted=True,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(deleted_course)
    session.flush()
    deleted_course_video = Video(
        course_id=deleted_course.id,
        title="视频",
        sort=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    video_second = Video(
        course_id=course.id,
        title="第二节",
        sort=2,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add_all([deleted_course_video, video_second])
    session.commit()

    _report(client, student_headers, video_with_duration.id, 10)
    _report(client, student_headers, deleted_course_video.id, 10)
    _report(client, student_headers, video_second.id, 10, True)

    session.expire_all()
    session.get(Video, video_second.id).deleted = True
    session.commit()

    items = _my_courses(client, student_headers)
    assert [item["courseId"] for item in items] == [course.id]
    item = items[0]
    assert (item["total"], item["finishedCount"], item["percent"]) == (1, 0, 0)
    assert item["lastVideoId"] == video_with_duration.id
    assert item["lastVideoTitle"] == "第一节"


def test_my_courses_skips_course_with_no_active_videos(
    client, student_headers, session, video_with_duration
):
    _report(client, student_headers, video_with_duration.id, 10)
    session.expire_all()
    session.get(Video, video_with_duration.id).deleted = True
    session.commit()
    assert _my_courses(client, student_headers) == []


def test_my_courses_follows_video_course_id(
    client, student_headers, session, users, video_with_duration
):
    _report(client, student_headers, video_with_duration.id, 100, True)
    other_course = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="新归属",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=utcnow(),
    )
    session.add(other_course)
    session.commit()
    session.expire_all()
    session.get(Video, video_with_duration.id).course_id = other_course.id
    session.commit()
    items = _my_courses(client, student_headers)
    assert [item["courseId"] for item in items] == [other_course.id]


def test_my_courses_missing_teacher_name_is_empty(
    client, student_headers, session, course, video_with_duration
):
    _report(client, student_headers, video_with_duration.id, 10)
    session.expire_all()
    session.get(Course, course.id).teacher_id = 999999
    session.commit()
    assert _my_courses(client, student_headers)[0]["teacherName"] == ""
