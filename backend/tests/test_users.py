from datetime import datetime

from sqlalchemy import select

from app.models import User, utcnow


def test_detail_returns_current_user_without_password(client, admin_headers):
    resp = client.get("/api/user/detail", headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["email"] == "admin@test.com"
    assert "pass_word" not in data and "passWord" not in data
    assert isinstance(data["registerDate"], int)


def test_list_requires_admin(client, teacher_headers, student_headers):
    assert client.post("/api/user/list", json={"data": {}}, headers=teacher_headers).status_code == 403
    assert client.post("/api/user/list", json={"data": {}}, headers=student_headers).status_code == 403


def test_list_filters_and_paginates(client, admin_headers, session):
    from app.security import hash_password

    now = utcnow()
    for index in range(3):
        session.add(
            User(
                name=f"张老师{index}",
                email=f"zhang{index}@test.com",
                pass_word=hash_password("pass1234"),
                role=2,
                gender=True,
                phone_no=f"1390000000{index}",
                disable=False,
                deleted=False,
                register_date=now,
                create_date=now,
            )
        )
    session.commit()

    resp = client.post(
        "/api/user/list",
        json={"data": {"name": "张老师", "pageNum": 1, "size": 2}},
        headers=admin_headers,
    )
    body = resp.get_json()["data"]
    assert resp.status_code == 200
    assert body["total"] >= 3
    assert body["pageNum"] == 1
    assert body["pageSize"] == 2
    assert len(body["list"]) == 2


def test_add_user_and_login(client, redis_client, admin_headers, login_as):
    resp = client.post(
        "/api/user/add",
        json={
            "data": {
                "email": "added@test.com",
                "name": "新增老师",
                "gender": True,
                "phoneNo": "13700000000",
                "passWord": "newpass1",
                "role": 2,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200
    assert login_as(client, redis_client, "added@test.com", "newpass1")["token"]


def test_add_duplicate_email_400(client, admin_headers):
    resp = client.post(
        "/api/user/add",
        json={
            "data": {
                "email": "admin@test.com",
                "name": "重复",
                "gender": True,
                "phoneNo": "13700000001",
                "passWord": "newpass1",
                "role": 3,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "用户已经注册!"


def test_update_user_keeps_email_and_changes_role_disable(client, admin_headers, session, users):
    teacher_id = users["teacher"].id
    resp = client.post(
        "/api/user/update",
        json={
            "data": {
                "id": teacher_id,
                "email": "changed@test.com",
                "name": "改名老师",
                "gender": False,
                "phoneNo": "13700000002",
                "disable": True,
                "role": 3,
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    user = session.get(User, teacher_id)
    assert user.email == "teacher@test.com"
    assert user.name == "改名老师"
    assert user.gender is False
    assert user.disable is True
    assert user.role == 3


def test_change_password_wrong_old_400(client, student_headers):
    resp = client.post(
        "/api/user/updatePassWord",
        json={"data": {"currentPass": "wrong", "password": "newpass1"}},
        headers=student_headers,
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "旧密码错误"


def test_change_password_other_user_forbidden(client, student_headers, users):
    resp = client.post(
        "/api/user/updatePassWord",
        json={
            "data": {
                "userId": users["admin"].id,
                "currentPass": "pass1234",
                "password": "newpass1",
            }
        },
        headers=student_headers,
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "只能修改本人密码"


def test_change_password_success_and_old_token_still_valid(
    client, redis_client, student_headers, login_as
):
    resp = client.post(
        "/api/user/updatePassWord",
        json={"data": {"currentPass": "pass1234", "password": "newpass1"}},
        headers=student_headers,
    )
    assert resp.status_code == 200
    # 改密本身不吊销现有 token；先验证旧 token，再重新登录（新登录会轮换 Redis 中的 token）。
    assert client.get("/api/user/detail", headers=student_headers).status_code == 200
    assert login_as(client, redis_client, "student@test.com", "newpass1")["token"]


def test_list_all_teachers_admin_and_teacher_scope(client, admin_headers, teacher_headers, users):
    admin_resp = client.get("/api/user/listAllTeachers", headers=admin_headers)
    assert admin_resp.status_code == 200
    assert any(item["id"] == users["teacher"].id for item in admin_resp.get_json()["data"])

    teacher_resp = client.get("/api/user/listAllTeachers", headers=teacher_headers)
    assert teacher_resp.status_code == 200
    assert [item["id"] for item in teacher_resp.get_json()["data"]] == [users["teacher"].id]


def test_user_growth_groups_by_date(client, admin_headers, session):
    from app.security import hash_password

    same_day = datetime(2022, 3, 1, 9, 0, 0)
    for index in range(2):
        session.add(
            User(
                name=f"增长{index}",
                email=f"growth{index}@test.com",
                pass_word=hash_password("pass1234"),
                role=3,
                gender=True,
                phone_no=f"1360000000{index}",
                disable=False,
                deleted=False,
                register_date=same_day,
                create_date=same_day,
            )
        )
    session.commit()

    resp = client.get("/api/user/userGrowth", headers=admin_headers)
    data = resp.get_json()["data"]
    assert resp.status_code == 200
    assert data["times"] == sorted(data["times"])
    assert data["series"][data["times"].index("2022-03-01")] == 2


def test_avatar_normalized_to_object_key_on_add_and_update(
    client, admin_headers, session
):
    resp = client.post(
        "/api/user/add",
        json={
            "data": {
                "email": "avatar@test.com",
                "name": "头像老师",
                "gender": True,
                "phoneNo": "13700000011",
                "passWord": "newpass1",
                "role": 2,
                "avatar": "http://minio.test/nb-school/avatars/a.png",
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    user = session.scalar(select(User).where(User.email == "avatar@test.com"))
    assert user.avatar == "avatars/a.png"

    resp = client.post(
        "/api/user/update",
        json={
            "data": {
                "id": user.id,
                "avatar": "http://minio.test/nb-school/avatars/b.png",
            }
        },
        headers=admin_headers,
    )
    assert resp.status_code == 200

    session.expire_all()
    assert session.get(User, user.id).avatar == "avatars/b.png"


def test_detail_resolves_avatar_url(client, admin_headers, session, users):
    admin = users["admin"]
    expectations = [
        ("avatars/admin.png", "http://minio.test/nb-school/avatars/admin.png"),
        (
            "http://old-host:9000/nb-school/avatars/old.png",
            "http://minio.test/nb-school/avatars/old.png",
        ),
        (None, None),
    ]
    for stored, expected in expectations:
        admin.avatar = stored
        session.commit()
        data = client.get("/api/user/detail", headers=admin_headers).get_json()["data"]
        assert data["avatar"] == expected
