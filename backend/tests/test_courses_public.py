from datetime import timedelta

import pytest

from app.models import Course, Subject, utcnow


@pytest.fixture()
def public_data(session, users):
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
    session.add(child)
    session.flush()

    courses = []
    for index in range(9):
        courses.append(
            Course(
                teacher_id=users["teacher"].id,
                subject_id=child.id,
                subject_parent_id=parent.id,
                title=f"公开课程{index}",
                view_count=100 - index,
                status=1,
                deleted=False,
                create_user_id=users["admin"].id,
                create_date=now + timedelta(minutes=index),
            )
        )
    for index in range(2):
        courses.append(
            Course(
                teacher_id=users["teacher"].id,
                subject_id=child.id,
                subject_parent_id=parent.id,
                title=f"未发布{index}",
                view_count=1000 + index,
                status=2,
                deleted=False,
                create_user_id=users["admin"].id,
                create_date=now + timedelta(minutes=20 + index),
            )
        )
    session.add_all(courses)
    session.commit()
    return {"parent": parent, "child": child, "courses": courses}


def _flatten(groups):
    return [course for group in groups for course in group]


def test_detail_public_fills_names_and_is_collect(client, student_headers, public_data):
    course = public_data["courses"][0]
    resp = client.get(f"/api/course/queryCourseById/{course.id}")
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["teacherName"] == "老师"
    assert data["subjectName"] == "Java"
    assert data["subjectParentName"] == "后端"
    assert data["isCollect"] is False

    assert (
        client.post(
            "/api/collect",
            json={"data": {"courseId": course.id, "isCollect": True}},
            headers=student_headers,
        ).status_code
        == 200
    )
    again = client.get(
        f"/api/course/queryCourseById/{course.id}",
        headers=student_headers,
    ).get_json()["data"]
    assert again["isCollect"] is True


def test_detail_not_found_404(client):
    resp = client.get("/api/course/queryCourseById/999999")
    assert resp.status_code == 404
    assert resp.get_json()["message"] == "课程不存在"


def test_index_query_groups_by_four_and_only_published(client, public_data):
    resp = client.get("/api/course/pageIndexQuery")
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    popular = data["popularEduCourseDtos"]
    newest = data["newestEduCourseDtos"]
    assert all(len(group) <= 4 for group in popular)
    assert all(len(group) <= 4 for group in newest)
    popular_titles = [course["title"] for course in _flatten(popular)]
    newest_titles = [course["title"] for course in _flatten(newest)]
    assert not any(title.startswith("未发布") for title in popular_titles)
    assert not any(title.startswith("未发布") for title in newest_titles)
    assert popular_titles[0] == "公开课程0"
    assert len(popular_titles) == 8


def test_page_course_list_nested_groups_and_status_filter(client, public_data):
    resp = client.post(
        "/api/course/pageCourseList",
        json={"data": {"status": 1, "pageNum": 1, "size": 12}},
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == 9
    assert isinstance(data["list"], list) and isinstance(data["list"][0], list)
    assert all(len(group) <= 4 for group in data["list"])
    assert len(_flatten(data["list"])) == 9


def test_query_collect_anonymous_returns_empty_page(client, public_data):
    resp = client.post(
        "/api/course/pageCourseList",
        json={"data": {"queryCollect": True, "pageNum": 1, "size": 10}},
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == 0
    assert data["list"] == []


def test_query_collect_returns_only_my_collected(client, student_headers, public_data):
    course = public_data["courses"][0]
    client.post(
        "/api/collect",
        json={"data": {"courseId": course.id, "isCollect": True}},
        headers=student_headers,
    )
    resp = client.post(
        "/api/course/pageCourseList",
        json={"data": {"queryCollect": True, "pageNum": 1, "size": 10}},
        headers=student_headers,
    )
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == 1
    assert [item["title"] for item in _flatten(data["list"])] == ["公开课程0"]
    assert _flatten(data["list"])[0]["isCollect"] is True


def test_public_course_endpoints_ignore_bad_token(client, public_data):
    headers = {"Authorization": "garbage"}
    assert client.get(f"/api/course/queryCourseById/{public_data['courses'][0].id}", headers=headers).status_code == 200
    assert (
        client.post(
            "/api/course/pageCourseList",
            json={"data": {"status": 1, "pageNum": 1, "size": 10}},
            headers=headers,
        ).status_code
        == 200
    )
    resp = client.post(
        "/api/course/pageCourseList",
        json={"data": {"queryCollect": True, "pageNum": 1, "size": 10}},
        headers=headers,
    )
    assert resp.status_code == 200
    assert resp.get_json()["data"]["total"] == 0


def test_view_count_increment_atomic(client, session, public_data):
    course = public_data["courses"][0]
    start = course.view_count
    assert client.get(f"/api/course/viewCountIncr/{course.id}").status_code == 200
    assert client.get(f"/api/course/viewCountIncr/{course.id}").status_code == 200

    session.expire_all()
    updated = session.get(Course, course.id)
    assert updated.view_count == start + 2


def test_subject_pie_admin_only_and_status_published(
    client, admin_headers, teacher_headers, public_data
):
    resp = client.get("/api/course/subjectPip", headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data == [{"value": 9, "name": "Java"}]
    assert client.get("/api/course/subjectPip", headers=teacher_headers).status_code == 403


def test_course_view_count_top_ten_reversed(client, admin_headers, session, public_data):
    for index in range(2):
        session.add(
            Course(
                teacher_id=public_data["child"].create_user_id,
                subject_id=public_data["child"].id,
                subject_parent_id=public_data["parent"].id,
                title=f"额外课程{index}",
                view_count=90 - index,
                status=1,
                deleted=False,
                create_user_id=public_data["child"].create_user_id,
                create_date=utcnow(),
            )
        )
    session.commit()

    resp = client.get("/api/course/courseViewCount", headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert len(data["titles"]) == 10
    assert len(data["counts"]) == 10
    assert data["counts"] == sorted(data["counts"])
    assert data["counts"][-1] == 100
    assert data["titles"][-1] == "公开课程0"


def test_detail_resolves_cover_from_key_and_legacy_url(client, session, public_data):
    course = public_data["courses"][0]
    expectations = [
        ("covers/a.png", "http://minio.test/nb-school/covers/a.png"),
        (
            "http://old-host:9000/nb-school/covers/b.png",
            "http://minio.test/nb-school/covers/b.png",
        ),
        (
            "https://cdn.example.com/covers/c.png",
            "https://cdn.example.com/covers/c.png",
        ),
        (None, None),
    ]
    for stored, expected in expectations:
        course.cover = stored
        session.commit()
        data = client.get(f"/api/course/queryCourseById/{course.id}").get_json()["data"]
        assert data["cover"] == expected
