import pytest
from sqlalchemy import select

from app.models import Course, Subject, User, Video, utcnow


@pytest.fixture()
def video_data(session, users):
    from app.security import hash_password

    now = utcnow()
    parent = Subject(
        parent_id=-1,
        title="后端",
        sort=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(parent)
    session.flush()
    child = Subject(
        parent_id=parent.id,
        title="Java",
        sort=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    other_teacher = User(
        name="另一老师",
        email="video-teacher@test.com",
        pass_word=hash_password("pass1234"),
        role=2,
        gender=True,
        phone_no="13800000019",
        disable=False,
        deleted=False,
        register_date=now,
        create_date=now,
    )
    session.add_all([child, other_teacher])
    session.flush()

    course_one = Course(
        teacher_id=users["teacher"].id,
        subject_id=child.id,
        subject_parent_id=parent.id,
        title="课程一",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    course_two = Course(
        teacher_id=other_teacher.id,
        subject_id=child.id,
        subject_parent_id=parent.id,
        title="课程二",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add_all([course_one, course_two])
    session.flush()

    video_second = Video(
        course_id=course_one.id,
        title="第二节",
        sort=2,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    video_first = Video(
        course_id=course_one.id,
        title="第一节",
        sort=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    video_same_sort = Video(
        course_id=course_one.id,
        title="同排序",
        sort=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    other_video = Video(
        course_id=course_two.id,
        title="别人章节",
        sort=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add_all([video_second, video_first, video_same_sort, other_video])
    session.commit()

    return {
        "parent": parent,
        "child": child,
        "other_teacher": other_teacher,
        "course_one": course_one,
        "course_two": course_two,
        "video_first": video_first,
        "other_video": other_video,
    }


def test_save_and_list_requires_teacher_or_admin(client, student_headers, video_data):
    course_id = video_data["course_one"].id
    assert (
        client.post("/api/video/list", json={"data": {"courseId": course_id}}, headers=student_headers).status_code
        == 403
    )
    assert (
        client.post(
            "/api/video/saveOrUpdate",
            json={"data": {"courseId": course_id, "title": "x"}},
            headers=student_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/video/{video_data['video_first'].id}", headers=student_headers).status_code
        == 403
    )


def test_teacher_can_manage_own_course_videos(client, teacher_headers, video_data):
    course_id = video_data["course_one"].id
    resp = client.post(
        "/api/video/saveOrUpdate",
        json={"data": {"courseId": course_id, "title": "新章节", "sort": 3}},
        headers=teacher_headers,
    )
    assert resp.status_code == 200

    listing = client.post(
        "/api/video/list",
        json={"data": {"courseId": course_id, "pageNum": 1, "size": 10}},
        headers=teacher_headers,
    )
    assert listing.status_code == 200
    assert listing.get_json()["data"]["total"] >= 4


def test_teacher_cannot_touch_other_video(client, teacher_headers, video_data):
    other_course_id = video_data["course_two"].id
    assert (
        client.post(
            "/api/video/list",
            json={"data": {"courseId": other_course_id}},
            headers=teacher_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/video/saveOrUpdate",
            json={"data": {"courseId": other_course_id, "title": "越权"}},
            headers=teacher_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(f"/api/video/{video_data['other_video'].id}", headers=teacher_headers).status_code
        == 403
    )


def test_delete_is_logical(client, teacher_headers, session, video_data):
    video_id = video_data["video_first"].id
    assert client.delete(f"/api/video/{video_id}", headers=teacher_headers).status_code == 200

    session.expire_all()
    video = session.get(Video, video_id)
    assert video.deleted is True

    public = client.get(
        f"/api/video/listVideoByCourseId/{video_data['course_one'].id}"
    ).get_json()["data"]
    assert all(item["id"] != video_id for item in public)

    assert client.delete(f"/api/video/{video_id}", headers=teacher_headers).status_code == 200


def test_public_list_sorted_by_sort_then_id(client, video_data):
    resp = client.get(f"/api/video/listVideoByCourseId/{video_data['course_one'].id}")
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert [item["title"] for item in data] == ["第一节", "同排序", "第二节"]


def test_list_filters_by_course_and_title_with_pagination(
    client, admin_headers, video_data
):
    resp = client.post(
        "/api/video/list",
        json={
            "data": {
                "courseId": video_data["course_one"].id,
                "title": "第",
                "pageNum": 1,
                "size": 1,
            }
        },
        headers=admin_headers,
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == 2
    assert data["pageSize"] == 1
    assert len(data["list"]) == 1


def test_save_update_audit_fields(client, admin_headers, session, users, video_data):
    course_id = video_data["course_one"].id
    resp = client.post(
        "/api/video/saveOrUpdate",
        json={
            "data": {
                "courseId": course_id,
                "title": "审计章节",
                "videoSource": "http://x/v.mp4",
                "videoOriginalName": "v.mp4",
                "sort": 5,
                "duration": 12.5,
                "size": 100,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    video = session.scalar(select(Video).where(Video.title == "审计章节"))
    assert video.create_user_id == users["admin"].id
    assert float(video.duration) == 12.5
    assert video.size == 100

    resp = client.post(
        "/api/video/saveOrUpdate",
        json={
            "data": {
                "id": video.id,
                "courseId": course_id,
                "title": "审计章节改",
                "sort": 6,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200
    session.expire_all()
    updated = session.get(Video, video.id)
    assert updated.title == "审计章节改"
    assert updated.update_user_id == users["admin"].id
    assert updated.update_date is not None


def test_save_rejects_invalid_course(client, admin_headers):
    resp = client.post(
        "/api/video/saveOrUpdate",
        json={"data": {"courseId": 999999, "title": "无效课程"}},
        headers=admin_headers,
    )
    assert resp.status_code == 404
    assert resp.get_json()["message"] == "课程不存在"


def test_video_source_normalized_to_object_key(
    client, admin_headers, session, video_data
):
    resp = client.post(
        "/api/video/saveOrUpdate",
        json={
            "data": {
                "courseId": video_data["course_one"].id,
                "title": "key章节",
                "videoSource": "http://minio.test/nb-school/videos/a.mp4",
                "sort": 1,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    video = session.scalar(select(Video).where(Video.title == "key章节"))
    assert video.video_source == "videos/a.mp4"


def test_public_list_resolves_video_source_url(client, session, video_data):
    video = video_data["video_first"]
    expectations = [
        ("videos/a.mp4", "http://minio.test/nb-school/videos/a.mp4"),
        (
            "http://old-host:9000/nb-school/videos/b.mp4",
            "http://minio.test/nb-school/videos/b.mp4",
        ),
        ("http://x/v.mp4", "http://x/v.mp4"),
        (None, None),
    ]
    for stored, expected in expectations:
        video.video_source = stored
        session.commit()
        data = client.get(
            f"/api/video/listVideoByCourseId/{video.course_id}"
        ).get_json()["data"]
        item = next(item for item in data if item["id"] == video.id)
        assert item["videoSource"] == expected
