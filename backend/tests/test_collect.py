import pytest
from sqlalchemy import func, select

from app.models import Collect, Course, utcnow


@pytest.fixture()
def course(session, users):
    now = utcnow()
    course = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="收藏课程",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(course)
    session.commit()
    return course


def test_collect_requires_login(client, course):
    assert client.get(f"/api/collect/{course.id}").status_code == 401
    assert (
        client.post("/api/collect", json={"data": {"courseId": course.id, "isCollect": True}}).status_code
        == 401
    )


def test_collect_state_and_toggle(client, student_headers, course):
    assert client.get(f"/api/collect/{course.id}", headers=student_headers).get_json()["data"] is False

    assert (
        client.post(
            "/api/collect",
            json={"data": {"courseId": course.id, "isCollect": True}},
            headers=student_headers,
        ).status_code
        == 200
    )
    assert client.get(f"/api/collect/{course.id}", headers=student_headers).get_json()["data"] is True

    assert (
        client.post(
            "/api/collect",
            json={"data": {"courseId": course.id, "isCollect": False}},
            headers=student_headers,
        ).status_code
        == 200
    )
    assert client.get(f"/api/collect/{course.id}", headers=student_headers).get_json()["data"] is False


def test_collect_toggle_keeps_single_row(client, student_headers, session, course):
    for value in (True, False, True, False):
        client.post(
            "/api/collect",
            json={"data": {"courseId": course.id, "isCollect": value}},
            headers=student_headers,
        )
    session.expire_all()
    count = session.scalar(select(func.count(Collect.id)))
    assert count == 1


def test_collect_rejects_missing_course(client, student_headers):
    resp = client.post(
        "/api/collect",
        json={"data": {"courseId": 999999, "isCollect": True}},
        headers=student_headers,
    )
    assert resp.status_code == 404
    assert resp.get_json()["message"] == "课程不存在"


def test_admin_and_teacher_can_collect(client, admin_headers, teacher_headers, course):
    assert (
        client.post(
            "/api/collect",
            json={"data": {"courseId": course.id, "isCollect": True}},
            headers=admin_headers,
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/collect",
            json={"data": {"courseId": course.id, "isCollect": True}},
            headers=teacher_headers,
        ).status_code
        == 200
    )


def test_collected_course_ids_only_true_and_not_deleted(session, users, course):
    from app.services import collect_service

    now = utcnow()
    student_id = users["student"].id
    session.add_all(
        [
            Collect(
                user_id=student_id,
                course_id=course.id,
                is_collect=True,
                deleted=False,
                create_user_id=student_id,
                create_date=now,
            ),
            Collect(
                user_id=student_id,
                course_id=course.id + 1,
                is_collect=False,
                deleted=False,
                create_user_id=student_id,
                create_date=now,
            ),
            Collect(
                user_id=student_id,
                course_id=course.id + 2,
                is_collect=True,
                deleted=True,
                create_user_id=student_id,
                create_date=now,
            ),
        ]
    )
    session.commit()

    assert collect_service.collected_course_ids(student_id) == [course.id]
