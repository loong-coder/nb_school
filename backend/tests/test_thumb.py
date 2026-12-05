import pytest
from sqlalchemy import func, select

from app.models import Course, ThumbUp, utcnow


@pytest.fixture()
def course(session, users):
    now = utcnow()
    course = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="点赞课程",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(course)
    session.commit()
    return course


def _add(client, headers, course_id, value):
    return client.post(
        "/api/thumbUp/add",
        json={"data": {"businessType": 1, "businessId": course_id, "thumbUp": value}},
        headers=headers,
    )


def test_thumb_query_requires_login(client, course):
    resp = client.post(
        "/api/thumbUp/queryThumbUp",
        json={"data": {"businessType": 1, "businessId": course.id}},
    )
    assert resp.status_code == 401


def test_thumb_query_counts_and_viewer_state(
    client, student_headers, admin_headers, course
):
    assert _add(client, student_headers, course.id, True).status_code == 200
    data = client.post(
        "/api/thumbUp/queryThumbUp",
        json={"data": {"businessType": 1, "businessId": course.id}},
        headers=student_headers,
    ).get_json()["data"]
    assert data == {"count": 1, "thumbUp": True}

    assert _add(client, admin_headers, course.id, True).status_code == 200
    data = client.post(
        "/api/thumbUp/queryThumbUp",
        json={"data": {"businessType": 1, "businessId": course.id}},
        headers=student_headers,
    ).get_json()["data"]
    assert data == {"count": 2, "thumbUp": True}


def test_thumb_toggle_keeps_single_row(client, student_headers, session, course):
    for value in (True, False, True):
        assert _add(client, student_headers, course.id, value).status_code == 200

    session.expire_all()
    assert session.scalar(select(func.count(ThumbUp.id))) == 1
    data = client.post(
        "/api/thumbUp/queryThumbUp",
        json={"data": {"businessType": 1, "businessId": course.id}},
        headers=student_headers,
    ).get_json()["data"]
    assert data == {"count": 1, "thumbUp": True}


def test_thumb_rejects_missing_course(client, student_headers):
    resp = client.post(
        "/api/thumbUp/add",
        json={"data": {"businessType": 1, "businessId": 999999, "thumbUp": True}},
        headers=student_headers,
    )
    assert resp.status_code == 404
    assert resp.get_json()["message"] == "课程不存在"


def test_thumb_cancel_keeps_record_with_false(
    client, student_headers, session, course
):
    assert _add(client, student_headers, course.id, True).status_code == 200
    assert _add(client, student_headers, course.id, False).status_code == 200

    session.expire_all()
    row = session.scalar(select(ThumbUp))
    assert row.thumb_up is False
    assert row.deleted is False
    data = client.post(
        "/api/thumbUp/queryThumbUp",
        json={"data": {"businessType": 1, "businessId": course.id}},
        headers=student_headers,
    ).get_json()["data"]
    assert data == {"count": 0, "thumbUp": False}
