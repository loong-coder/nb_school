from flask import current_app, g
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool


def init_engine(app) -> None:
    uri = app.config["SQLALCHEMY_DATABASE_URI"]
    options = dict(app.config.get("SQLALCHEMY_ENGINE_OPTIONS") or {})
    if uri.startswith("sqlite:"):
        options.setdefault("poolclass", StaticPool)
        options.setdefault("connect_args", {"check_same_thread": False})
    else:
        options.setdefault("pool_pre_ping", True)

    engine = create_engine(uri, **options)
    app.extensions["db_engine"] = engine
    app.extensions["db_session_factory"] = sessionmaker(bind=engine, expire_on_commit=False)


def get_session() -> Session:
    if "db_session" not in g:
        g.db_session = current_app.extensions["db_session_factory"]()
    return g.db_session


def close_session(exc=None) -> None:
    session = g.pop("db_session", None)
    if session is not None:
        session.close()


def paginate(session: Session, stmt, page_num: int | None, page_size: int | None):
    total = session.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    if page_num and page_size and page_num > 0 and page_size > 0:
        items = session.scalars(stmt.offset((page_num - 1) * page_size).limit(page_size)).all()
    else:
        items = session.scalars(stmt).all()
    return total, list(items)
