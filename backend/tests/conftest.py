import pytest
from sqlalchemy.pool import StaticPool

from app import create_app
from app.db import get_session
from app.models import Base
from app.responses import BusinessError, ok, request_data


@pytest.fixture()
def app():
    app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite://",
            "SQLALCHEMY_ENGINE_OPTIONS": {
                "poolclass": StaticPool,
                "connect_args": {"check_same_thread": False},
            },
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
