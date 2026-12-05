from datetime import timedelta

import pytest
from sqlalchemy import select

from app.models import Comment, Course, utcnow


@pytest.fixture()
def course(session, users):
    now = utcnow()
    course = Course(
        teacher_id=users["teacher"].id,
        subject_id=1,
        subject_parent_id=-1,
        title="评论课程",
        view_count=0,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add(course)
    session.commit()
    return course


def _comment(session, course_id, user_id, text, offset_minutes=0):
    now = utcnow() + timedelta(minutes=offset_minutes)
    comment = Comment(
        course_id=course_id,
        user_id=user_id,
        comment=text,
        deleted=False,
        create_user_id=user_id,
        create_date=now,
    )
    session.add(comment)
    session.commit()
    return comment


def test_list_public_empty_returns_empty_page(client):
    resp = client.post(
        "/api/comment/listPageInfo",
        json={"data": {"courseId": 999999, "pageNum": 1, "size": 10}},
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == 0
    assert data["list"] == []


def test_list_fills_user_name_and_sorted_desc(client, session, users, course):
    _comment(session, course.id, users["student"].id, "第一条", offset_minutes=1)
    _comment(session, course.id, users["admin"].id, "第二条", offset_minutes=2)

    resp = client.post(
        "/api/comment/listPageInfo",
        json={"data": {"courseId": course.id, "pageNum": 1, "size": 10}},
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert [item["comment"] for item in data["list"]] == ["第二条", "第一条"]
    assert data["list"][0]["userName"] == "管理员"
    assert data["list"][1]["userName"] == "学生"


def test_add_requires_login(client, course):
    resp = client.post(
        "/api/comment/add",
        json={"data": {"courseId": course.id, "comment": "匿名"}},
    )
    assert resp.status_code == 401


def test_add_success_creates_comment(client, student_headers, session, users, course):
    resp = client.post(
        "/api/comment/add",
        json={"data": {"courseId": course.id, "comment": "讲得好"}},
        headers=student_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    comment = session.scalar(select(Comment).where(Comment.comment == "讲得好"))
    assert comment.user_id == users["student"].id
    assert comment.create_user_id == users["student"].id
    assert comment.deleted is False


def test_add_rejects_empty_and_over_500(client, student_headers, course):
    empty = client.post(
        "/api/comment/add",
        json={"data": {"courseId": course.id, "comment": "   "}},
        headers=student_headers,
    )
    assert empty.status_code == 400

    too_long = client.post(
        "/api/comment/add",
        json={"data": {"courseId": course.id, "comment": "x" * 501}},
        headers=student_headers,
    )
    assert too_long.status_code == 400


def test_add_rejects_missing_course(client, student_headers):
    resp = client.post(
        "/api/comment/add",
        json={"data": {"courseId": 999999, "comment": "课程不存在"}},
        headers=student_headers,
    )
    assert resp.status_code == 404
    assert resp.get_json()["message"] == "课程不存在"


def test_pagination_metadata(client, session, users, course):
    for index in range(3):
        _comment(session, course.id, users["student"].id, f"评论{index}", offset_minutes=index)

    resp = client.post(
        "/api/comment/listPageInfo",
        json={"data": {"courseId": course.id, "pageNum": 1, "size": 2}},
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == 3
    assert data["pageSize"] == 2
    assert data["pages"] == 2
    assert len(data["list"]) == 2
