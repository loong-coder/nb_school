from sqlalchemy import func, select

from app.models import Collect, Comment, Course, Subject, SysMenu, ThumbUp, User, Video
from app.seed import seed_all


def _counts(session):
    return {
        "users": session.scalar(select(func.count(User.id))),
        "menus": session.scalar(select(func.count(SysMenu.id))),
        "subjects": session.scalar(select(func.count(Subject.id))),
        "courses": session.scalar(select(func.count(Course.id))),
        "videos": session.scalar(select(func.count(Video.id))),
        "comments": session.scalar(select(func.count(Comment.id))),
        "thumbs": session.scalar(select(func.count(ThumbUp.id))),
        "collects": session.scalar(select(func.count(Collect.id))),
    }


def test_seed_populates_expected_counts(session, fake_storage):
    seed_all(session, fake_storage)
    assert _counts(session) == {
        "users": 36,
        "menus": 7,
        "subjects": 9,
        "courses": 23,
        "videos": 3,
        "comments": 9,
        "thumbs": 1,
        "collects": 1,
    }


def test_seed_is_idempotent(session, fake_storage):
    seed_all(session, fake_storage)
    first = _counts(session)
    seed_all(session, fake_storage)
    assert _counts(session) == first


def test_seeded_admin_can_login(client, redis_client, session, fake_storage, login_as):
    seed_all(session, fake_storage)
    token = login_as(client, redis_client, "admin@gmail.com", "admin123")["token"]
    assert token


def test_seeded_courses_use_placeholder_cover(session, fake_storage):
    seed_all(session, fake_storage)
    covers = session.scalars(select(Course.cover)).all()
    assert len(covers) == 23
    assert all(cover and cover.startswith("http://minio.test/nb-school/static/course-cover-placeholder.png") for cover in covers)
    assert ("static/course-cover-placeholder.png", "image/png") in fake_storage.bytes_calls


def test_seeded_teacher_course_visibility(
    client, redis_client, session, fake_storage, login_as
):
    seed_all(session, fake_storage)
    teacher = session.scalar(select(User).where(User.email == "teacher01@example.com"))
    expected = session.scalar(
        select(func.count(Course.id)).where(Course.teacher_id == teacher.id)
    )
    assert expected > 0

    token = login_as(client, redis_client, "teacher01@example.com", "admin123")["token"]
    resp = client.post(
        "/api/course/list",
        json={"data": {}},
        headers={"Authorization": token},
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == expected
    assert all(item["teacherName"] == "武欢" for item in data["list"])
