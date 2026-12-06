import pytest
from sqlalchemy import select

from app.models import Course, Subject, User, utcnow


@pytest.fixture()
def course_factory(session, users):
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
    other_parent = Subject(
        parent_id=-1,
        title="前端",
        sort=2,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    other_teacher = User(
        name="另一老师",
        email="teacher2@test.com",
        pass_word=hash_password("pass1234"),
        role=2,
        gender=True,
        phone_no="13800000009",
        disable=False,
        deleted=False,
        register_date=now,
        create_date=now,
    )
    session.add_all([child, other_parent, other_teacher])
    session.flush()

    course_one = Course(
        teacher_id=users["teacher"].id,
        subject_id=child.id,
        subject_parent_id=parent.id,
        title="Java 入门",
        lesson_num=10,
        view_count=10,
        status=1,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    course_two = Course(
        teacher_id=other_teacher.id,
        subject_id=child.id,
        subject_parent_id=parent.id,
        title="Java 高级",
        lesson_num=20,
        view_count=5,
        status=2,
        deleted=False,
        create_user_id=users["admin"].id,
        create_date=now,
    )
    session.add_all([course_one, course_two])
    session.commit()

    return {
        "parent": parent,
        "child": child,
        "other_parent": other_parent,
        "other_teacher": other_teacher,
        "course_one": course_one,
        "course_two": course_two,
    }


def test_admin_list_returns_all_with_names_and_filters(
    client, admin_headers, course_factory
):
    resp = client.post(
        "/api/course/list",
        json={"data": {"title": "Java", "pageNum": 1, "size": 10}},
        headers=admin_headers,
    )
    body = resp.get_json()["data"]
    assert resp.status_code == 200
    assert body["total"] == 2
    item = body["list"][0]
    assert item["teacherName"]
    assert item["subjectName"] == "Java"
    assert item["subjectParentName"] == "后端"
    assert item["createUserName"] == "管理员"

    only_unpublished = client.post(
        "/api/course/list",
        json={"data": {"status": 2, "pageNum": 1, "size": 10}},
        headers=admin_headers,
    ).get_json()["data"]
    assert only_unpublished["total"] == 1

    by_parent = client.post(
        "/api/course/list",
        json={"data": {"subjectParentId": course_factory["parent"].id, "pageNum": 1, "size": 10}},
        headers=admin_headers,
    ).get_json()["data"]
    assert by_parent["total"] == 2


def test_teacher_list_only_own_courses(client, teacher_headers, course_factory):
    resp = client.post(
        "/api/course/list",
        json={
            "data": {
                "teacherId": course_factory["other_teacher"].id,
                "pageNum": 1,
                "size": 10,
            }
        },
        headers=teacher_headers,
    )
    body = resp.get_json()["data"]
    assert resp.status_code == 200
    assert body["total"] == 1
    assert body["list"][0]["title"] == "Java 入门"
    assert body["list"][0]["teacherName"] == "老师"


def test_create_course_admin(client, admin_headers, session, users, course_factory):
    resp = client.post(
        "/api/course/saveOrUpdate",
        json={
            "data": {
                "teacherId": users["teacher"].id,
                "subjectId": course_factory["child"].id,
                "subjectParentId": course_factory["parent"].id,
                "title": "新课程",
                "lessonNum": 12,
                "status": 1,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    course = session.scalar(select(Course).where(Course.title == "新课程"))
    assert course.deleted is False
    assert course.teacher_id == users["teacher"].id
    assert course.view_count == 0
    assert course.create_user_id == users["admin"].id


def test_teacher_create_forces_self_teacher_id(
    client, teacher_headers, session, users, course_factory
):
    resp = client.post(
        "/api/course/saveOrUpdate",
        json={
            "data": {
                "teacherId": course_factory["other_teacher"].id,
                "subjectId": course_factory["child"].id,
                "subjectParentId": course_factory["parent"].id,
                "title": "老师新课程",
                "status": 1,
            }
        },
        headers=teacher_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    course = session.scalar(select(Course).where(Course.title == "老师新课程"))
    assert course.teacher_id == users["teacher"].id


def test_teacher_cannot_edit_other_course(
    client, teacher_headers, course_factory, users
):
    resp = client.post(
        "/api/course/saveOrUpdate",
        json={
            "data": {
                "id": course_factory["course_two"].id,
                "teacherId": users["teacher"].id,
                "subjectId": course_factory["child"].id,
                "subjectParentId": course_factory["parent"].id,
                "title": "越权修改",
                "status": 1,
            }
        },
        headers=teacher_headers,
    )
    assert resp.status_code == 403


def test_save_rejects_invalid_teacher(client, admin_headers, users, course_factory):
    resp = client.post(
        "/api/course/saveOrUpdate",
        json={
            "data": {
                "teacherId": users["student"].id,
                "subjectId": course_factory["child"].id,
                "subjectParentId": course_factory["parent"].id,
                "title": "无效老师",
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 400


def test_save_rejects_subject_parent_mismatch(
    client, admin_headers, users, course_factory
):
    resp = client.post(
        "/api/course/saveOrUpdate",
        json={
            "data": {
                "teacherId": users["teacher"].id,
                "subjectId": course_factory["child"].id,
                "subjectParentId": course_factory["other_parent"].id,
                "title": "分类不匹配",
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 400


def test_student_cannot_list_or_save(client, student_headers, course_factory, users):
    assert (
        client.post("/api/course/list", json={"data": {}}, headers=student_headers).status_code
        == 403
    )
    assert (
        client.post(
            "/api/course/saveOrUpdate",
            json={"data": {"title": "x"}},
            headers=student_headers,
        ).status_code
        == 403
    )


def test_admin_can_edit_any_course(client, admin_headers, session, course_factory):
    course = course_factory["course_two"]
    resp = client.post(
        "/api/course/saveOrUpdate",
        json={
            "data": {
                "id": course.id,
                "teacherId": course_factory["other_teacher"].id,
                "subjectId": course_factory["child"].id,
                "subjectParentId": course_factory["parent"].id,
                "title": "管理员改过",
                "status": 1,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    updated = session.get(Course, course.id)
    assert updated.title == "管理员改过"
    assert updated.status == 1


def test_course_cover_normalized_to_object_key(
    client, admin_headers, session, users, course_factory
):
    base = {
        "teacherId": users["teacher"].id,
        "subjectId": course_factory["child"].id,
        "subjectParentId": course_factory["parent"].id,
        "lessonNum": 1,
        "status": 1,
    }
    cases = [
        ("MinIO封面课程", "http://minio.test/nb-school/covers/a.png", "covers/a.png"),
        (
            "外链封面课程",
            "https://cdn.example.com/covers/a.png",
            "https://cdn.example.com/covers/a.png",
        ),
    ]
    for title, cover, _ in cases:
        resp = client.post(
            "/api/course/saveOrUpdate",
            json={"data": {**base, "title": title, "cover": cover}},
            headers=admin_headers,
        )
        assert resp.status_code == 200

    session.expire_all()
    for title, _, expected in cases:
        course = session.scalar(select(Course).where(Course.title == title))
        assert course.cover == expected
