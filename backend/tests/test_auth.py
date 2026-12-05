from sqlalchemy import select

from app.models import User


def _captcha(client, redis_client):
    data = client.get("/api/captcha").get_json()["data"]
    code = redis_client.get(f"captcha:{data['randomCode']}")
    return data["randomCode"], code


def test_captcha_returns_image_and_caches_code(client, redis_client):
    data = client.get("/api/captcha").get_json()["data"]
    assert data["captchaImg"].startswith("data:image/jpeg;base64,")
    assert "code" not in data
    assert redis_client.get(f"captcha:{data['randomCode']}") is not None


def test_login_success_and_token_cached(client, redis_client, users, login_as):
    token = login_as(client, redis_client, "admin@test.com")["token"]
    assert redis_client.get("TOKEN_admin@test.com") == token
    # /user/unauthorized 在 Task 3 已实现且要求登录；/user/detail 要到 Task 5
    resp = client.get("/api/user/unauthorized", headers={"Authorization": token})
    assert resp.status_code == 200


def test_login_wrong_captcha_400(client, redis_client, users):
    random_code, _ = _captcha(client, redis_client)
    resp = client.post(
        "/api/user/login",
        json={
            "data": {
                "email": "admin@test.com",
                "passWord": "pass1234",
                "randomCode": random_code,
                "code": "wrong",
            }
        },
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "验证码错误"


def test_login_captcha_case_insensitive(client, redis_client, users):
    for _ in range(20):
        random_code, code = _captcha(client, redis_client)
        if any(ch.isalpha() for ch in code):
            break
    resp = client.post(
        "/api/user/login",
        json={
            "data": {
                "email": "admin@test.com",
                "passWord": "pass1234",
                "randomCode": random_code,
                "code": code.swapcase(),
            }
        },
    )
    assert resp.status_code == 200


def test_captcha_is_one_time(client, redis_client, users):
    random_code, code = _captcha(client, redis_client)
    payload = {
        "data": {
            "email": "admin@test.com",
            "passWord": "pass1234",
            "randomCode": random_code,
            "code": code,
        }
    }
    assert client.post("/api/user/login", json=payload).status_code == 200
    resp = client.post("/api/user/login", json=payload)
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "验证码错误"


def test_login_missing_captcha_fails(client, users):
    resp = client.post(
        "/api/user/login",
        json={"data": {"email": "admin@test.com", "passWord": "pass1234"}},
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "验证码错误"


def test_login_wrong_password_400(client, redis_client, users):
    random_code, code = _captcha(client, redis_client)
    resp = client.post(
        "/api/user/login",
        json={
            "data": {
                "email": "admin@test.com",
                "passWord": "wrong-pass",
                "randomCode": random_code,
                "code": code,
            }
        },
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "账号或密码错误"


def test_disabled_user_cannot_login(client, redis_client, session, users):
    users["student"].disable = True
    session.commit()
    random_code, code = _captcha(client, redis_client)
    resp = client.post(
        "/api/user/login",
        json={
            "data": {
                "email": "student@test.com",
                "passWord": "pass1234",
                "randomCode": random_code,
                "code": code,
            }
        },
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "账号已被禁用"


def test_sign_in_creates_student(client, redis_client, session):
    from app.security import verify_password

    random_code, code = _captcha(client, redis_client)
    resp = client.put(
        "/api/user/signIn",
        json={
            "data": {
                "email": "new@test.com",
                "name": "新同学",
                "gender": False,
                "phoneNo": "13800000000",
                "passWord": "newpass1",
                "randomCode": random_code,
                "code": code,
            }
        },
    )
    assert resp.status_code == 200
    user = session.scalar(select(User).where(User.email == "new@test.com"))
    assert user.role == 3
    assert user.deleted is False
    assert user.pass_word != "newpass1"
    assert verify_password("newpass1", user.pass_word)


def test_sign_in_duplicate_email_400(client, redis_client, users):
    random_code, code = _captcha(client, redis_client)
    resp = client.put(
        "/api/user/signIn",
        json={
            "data": {
                "email": "admin@test.com",
                "name": "重复",
                "gender": True,
                "phoneNo": "13800000001",
                "passWord": "newpass1",
                "randomCode": random_code,
                "code": code,
            }
        },
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "用户已经注册!"


def test_sign_in_without_captcha_400(client):
    resp = client.put(
        "/api/user/signIn",
        json={
            "data": {
                "email": "nocaptcha@test.com",
                "name": "无验证码",
                "gender": True,
                "phoneNo": "13800000002",
                "passWord": "newpass1",
            }
        },
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "验证码错误"


def test_logout_invalidates_token(client, redis_client, users, login_as):
    token = login_as(client, redis_client, "admin@test.com")["token"]
    headers = {"Authorization": token}
    assert client.post("/api/user/logout", headers=headers).status_code == 200
    assert client.get("/api/user/unauthorized", headers=headers).status_code == 401


def test_missing_token_401(client):
    resp = client.get("/api/user/unauthorized")
    assert resp.status_code == 401


def test_invalid_token_401(client):
    resp = client.get("/api/user/unauthorized", headers={"Authorization": "garbage"})
    assert resp.status_code == 401
