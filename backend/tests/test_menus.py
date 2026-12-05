import pytest

from app.models import SysMenu, utcnow


@pytest.fixture()
def menu_rows(session):
    now = utcnow()
    rows = [
        SysMenu(id=1, parent_id=-1, layer=1, title="系统管理", path=None, icon="setting",
                disable=False, deleted=False, create_date=now),
        SysMenu(id=2, parent_id=1, layer=2, title="用户管理", path="/admin/users", icon="user",
                disable=False, deleted=False, create_date=now),
        SysMenu(id=3, parent_id=-1, layer=1, title="内容管理", path=None, icon="appstore",
                disable=False, deleted=False, create_date=now),
        SysMenu(id=4, parent_id=3, layer=2, title="课程主题", path="/admin/subjects", icon="read",
                disable=False, deleted=False, create_date=now),
        SysMenu(id=5, parent_id=3, layer=2, title="课程列表", path="/admin/courses", icon="video-camera",
                disable=False, deleted=False, create_date=now),
        SysMenu(id=7, parent_id=-1, layer=1, title="报表统计", path=None, icon="bar-chart",
                disable=False, deleted=False, create_date=now),
        SysMenu(id=8, parent_id=7, layer=2, title="数据看板", path="/admin/dashboard", icon="dashboard",
                disable=False, deleted=False, create_date=now),
        SysMenu(id=9, parent_id=-1, layer=1, title="禁用菜单", path=None, icon="x",
                disable=True, deleted=False, create_date=now),
        SysMenu(id=10, parent_id=-1, layer=1, title="删除菜单", path=None, icon="x",
                disable=False, deleted=True, create_date=now),
        SysMenu(id=11, parent_id=1, layer=2, title="禁用子菜单", path="/x", icon="x",
                disable=True, deleted=False, create_date=now),
        SysMenu(id=12, parent_id=3, layer=2, title="删除子菜单", path="/y", icon="x",
                disable=False, deleted=True, create_date=now),
        SysMenu(id=13, parent_id=-1, layer=1, title="空菜单", path=None, icon="x",
                disable=False, deleted=False, create_date=now),
    ]
    session.add_all(rows)
    session.commit()
    return rows


def test_admin_gets_all_parent_menus_with_children_and_index(client, admin_headers, menu_rows):
    resp = client.get("/api/menu/listAllMenu", headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert [item["title"] for item in data] == ["系统管理", "内容管理", "报表统计", "空菜单"]
    system = data[0]
    assert system["index"] == "1"
    assert [child["title"] for child in system["children"]] == ["用户管理"]
    assert system["children"][0]["index"] == "1-2"
    assert data[3]["children"] == []
    all_ids = {item["id"] for item in data}
    assert 9 not in all_ids and 10 not in all_ids


def test_teacher_only_gets_content_management(client, teacher_headers, menu_rows):
    resp = client.get("/api/menu/listAllMenu", headers=teacher_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert [item["title"] for item in data] == ["内容管理"]
    assert [child["title"] for child in data[0]["children"]] == ["课程主题", "课程列表"]
    assert [child["index"] for child in data[0]["children"]] == ["3-4", "3-5"]
    assert all(child["id"] not in (11, 12) for child in data[0]["children"])


def test_student_forbidden(client, student_headers, menu_rows):
    assert client.get("/api/menu/listAllMenu", headers=student_headers).status_code == 403


def test_disabled_and_deleted_menus_excluded(client, admin_headers, menu_rows):
    data = client.get("/api/menu/listAllMenu", headers=admin_headers).get_json()["data"]
    titles = [item["title"] for item in data]
    assert "禁用菜单" not in titles
    assert "删除菜单" not in titles
    child_titles = [child["title"] for item in data for child in item["children"]]
    assert "禁用子菜单" not in child_titles
    assert "删除子菜单" not in child_titles


def test_children_null_or_list(client, admin_headers, menu_rows):
    data = client.get("/api/menu/listAllMenu", headers=admin_headers).get_json()["data"]
    for item in data:
        assert isinstance(item["children"], list)
