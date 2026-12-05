from sqlalchemy import select

from app.models import Subject


def _create(client, headers, *, level=1, first_name=None, first_level=None, second_name=None, sort=1):
    data = {"subjectLevel": level, "sort": sort}
    if first_name is not None:
        data["firstLevelName"] = first_name
    if first_level is not None:
        data["firstLevel"] = first_level
    if second_name is not None:
        data["secondLevelName"] = second_name
    return client.post("/api/subject/saveOrUpdate", json={"data": data}, headers=headers)


def _subject(session, title):
    session.expire_all()
    return session.scalar(select(Subject).where(Subject.title == title))


def test_create_first_and_second_level(client, admin_headers, session):
    assert _create(client, admin_headers, level=1, first_name="后端").status_code == 200
    parent = _subject(session, "后端")
    assert parent.parent_id == -1

    assert (
        _create(
            client,
            admin_headers,
            level=2,
            first_level=parent.id,
            second_name="Java",
        ).status_code
        == 200
    )
    child = _subject(session, "Java")
    assert child.parent_id == parent.id


def test_list_first_level_only_with_has_children_and_user_names(client, admin_headers, session):
    _create(client, admin_headers, level=1, first_name="后端", sort=1)
    parent = _subject(session, "后端")
    _create(client, admin_headers, level=2, first_level=parent.id, second_name="Java")
    _create(client, admin_headers, level=1, first_name="前端", sort=2)

    resp = client.post("/api/subject/list", json={"data": {"pageNum": 1, "size": 10}}, headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["total"] == 2
    titles = [item["title"] for item in data["list"]]
    assert titles == ["后端", "前端"]
    backend = next(item for item in data["list"] if item["title"] == "后端")
    assert backend["hasChildren"] is True
    assert backend["createUserName"] == "管理员"


def test_query_children_returns_parent_name(client, admin_headers, session):
    _create(client, admin_headers, level=1, first_name="后端")
    parent = _subject(session, "后端")
    _create(client, admin_headers, level=2, first_level=parent.id, second_name="Java", sort=2)
    _create(client, admin_headers, level=2, first_level=parent.id, second_name="Golang", sort=1)

    resp = client.get(f"/api/subject/querySubject/{parent.id}", headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert [item["title"] for item in data] == ["Golang", "Java"]
    assert all(item["parentName"] == "后端" for item in data)


def test_query_all_first_level_public(client, admin_headers):
    _create(client, admin_headers, level=1, first_name="B", sort=2)
    _create(client, admin_headers, level=1, first_name="A", sort=1)

    resp = client.get("/api/subject/queryAllFirstLevel")
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert [item["title"] for item in data] == ["A", "B"]


def test_duplicate_title_under_same_parent_400(client, admin_headers):
    assert _create(client, admin_headers, level=1, first_name="后端").status_code == 200
    resp = _create(client, admin_headers, level=1, first_name="后端")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "分类名称已存在"


def test_edit_does_not_change_parent(client, admin_headers, session):
    _create(client, admin_headers, level=1, first_name="后端")
    _create(client, admin_headers, level=1, first_name="前端")
    backend = _subject(session, "后端")
    frontend = _subject(session, "前端")
    _create(client, admin_headers, level=2, first_level=backend.id, second_name="Java")

    child = _subject(session, "Java")
    resp = client.post(
        "/api/subject/saveOrUpdate",
        json={
            "data": {
                "id": child.id,
                "subjectLevel": 2,
                "firstLevel": frontend.id,
                "firstLevelName": "前端",
                "secondLevelName": "Java改",
                "sort": 9,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    updated = session.get(Subject, child.id)
    assert updated.title == "Java改"
    assert updated.parent_id == backend.id
    assert updated.sort == 9


def test_cascader_two_level_structure(client, admin_headers, session):
    _create(client, admin_headers, level=1, first_name="后端", sort=1)
    _create(client, admin_headers, level=1, first_name="前端", sort=2)
    backend = _subject(session, "后端")
    _create(client, admin_headers, level=2, first_level=backend.id, second_name="Java")

    resp = client.get("/api/subject/cascader", headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert [item["label"] for item in data] == ["后端", "前端"]
    backend_node = data[0]
    assert backend_node["value"] == backend.id
    assert [child["label"] for child in backend_node["children"]] == ["Java"]
    assert data[1]["children"] == []


def test_student_cannot_access_admin_subject_endpoints(client, student_headers):
    assert (
        client.post("/api/subject/list", json={"data": {}}, headers=student_headers).status_code
        == 403
    )
    assert client.get("/api/subject/cascader", headers=student_headers).status_code == 403
    assert (
        _create(client, student_headers, level=1, first_name="越权").status_code == 403
    )


def test_teacher_can_manage_subjects(client, teacher_headers):
    assert _create(client, teacher_headers, level=1, first_name="老师分类").status_code == 200
    resp = client.post("/api/subject/list", json={"data": {}}, headers=teacher_headers)
    assert resp.status_code == 200
