import fakeredis
import pytest
from sqlalchemy.pool import StaticPool

from app import create_app
from app.db import get_session
from app.models import Base, User, utcnow
from app.responses import BusinessError, ok, request_data
from tests.fakes import FakeStorage


@pytest.fixture()
def redis_client():
    return fakeredis.FakeRedis(decode_responses=True)


@pytest.fixture()
def fake_storage():
    return FakeStorage()


@pytest.fixture()
def app(redis_client, fake_storage):
    app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite://",
            "SQLALCHEMY_ENGINE_OPTIONS": {
                "poolclass": StaticPool,
                "connect_args": {"check_same_thread": False},
            },
            "REDIS_CLIENT": redis_client,
            "STORAGE_OVERRIDE": fake_storage,
        }
    )

    @app.get("/api/__test/boom")
    def __test_boom():
        raise BusinessError(400, "坏请求")

    @app.post("/api/__test/echo")
    def __test_echo():
        return ok(request_data())

    with app.app_context():
        Base.metadata.create_all(app.extensions["db_engine"])

    yield app


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def session(app):
    with app.app_context():
        session = get_session()
        yield session
        session.rollback()
        session.close()


@pytest.fixture()
def users(session):
    from app.security import hash_password

    now = utcnow()
    password = hash_password("pass1234")
    admin = User(
        name="管理员",
        email="admin@test.com",
        pass_word=password,
        role=1,
        gender=True,
        phone_no="13800000001",
        disable=False,
        deleted=False,
        register_date=now,
        create_date=now,
    )
    teacher = User(
        name="老师",
        email="teacher@test.com",
        pass_word=password,
        role=2,
        gender=True,
        phone_no="13800000002",
        disable=False,
        deleted=False,
        register_date=now,
        create_date=now,
    )
    student = User(
        name="学生",
        email="student@test.com",
        pass_word=password,
        role=3,
        gender=False,
        phone_no="13800000003",
        disable=False,
        deleted=False,
        register_date=now,
        create_date=now,
    )
    session.add_all([admin, teacher, student])
    session.commit()
    return {"admin": admin, "teacher": teacher, "student": student}


@pytest.fixture()
def login_as():
    def _login(client, redis_client, email, password="pass1234"):
        data = client.get("/api/captcha").get_json()["data"]
        code = redis_client.get(f"captcha:{data['randomCode']}")
        resp = client.post(
            "/api/user/login",
            json={
                "data": {
                    "email": email,
                    "passWord": password,
                    "randomCode": data["randomCode"],
                    "code": code,
                }
            },
        )
        assert resp.status_code == 200, resp.get_json()
        return resp.get_json()["data"]

    return _login


@pytest.fixture()
def admin_headers(client, redis_client, users, login_as):
    token = login_as(client, redis_client, "admin@test.com")["token"]
    return {"Authorization": token}


@pytest.fixture()
def teacher_headers(client, redis_client, users, login_as):
    token = login_as(client, redis_client, "teacher@test.com")["token"]
    return {"Authorization": token}


@pytest.fixture()
def student_headers(client, redis_client, users, login_as):
    token = login_as(client, redis_client, "student@test.com")["token"]
    return {"Authorization": token}
