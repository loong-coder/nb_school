import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError

from app.models import Collect, ThumbUp, User, utcnow


def test_all_tables_created(app):
    names = set(inspect(app.extensions["db_engine"]).get_table_names())
    assert {
        "sys_user",
        "sys_menu",
        "edu_subject",
        "edu_course",
        "edu_video",
        "edu_comment",
        "edu_thumb_up",
        "edu_collect",
    } <= names


def test_user_email_unique(session):
    session.add(
        User(
            name="a",
            email="a@x.com",
            pass_word="h",
            role=3,
            gender=True,
            phone_no="1",
            disable=False,
            deleted=False,
            register_date=utcnow(),
            create_date=utcnow(),
        )
    )
    session.commit()
    session.add(
        User(
            name="b",
            email="a@x.com",
            pass_word="h",
            role=3,
            gender=True,
            phone_no="2",
            disable=False,
            deleted=False,
            register_date=utcnow(),
            create_date=utcnow(),
        )
    )
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()


def test_thumb_unique_tuple(session):
    row = dict(
        user_id=1,
        business_id=1,
        business_type=1,
        thumb_up=True,
        deleted=False,
        create_date=utcnow(),
    )
    session.add(ThumbUp(**row))
    session.commit()
    session.add(ThumbUp(**row))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()


def test_collect_unique_tuple(session):
    row = dict(
        user_id=1,
        course_id=1,
        is_collect=True,
        deleted=False,
        create_date=utcnow(),
    )
    session.add(Collect(**row))
    session.commit()
    session.add(Collect(**row))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()
