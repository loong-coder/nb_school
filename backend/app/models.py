from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class AuditMixin:
    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    create_user_id: Mapped[int | None] = mapped_column(BigInteger)
    update_user_id: Mapped[int | None] = mapped_column(BigInteger)
    create_date: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    update_date: Mapped[datetime | None] = mapped_column(DateTime)


class User(AuditMixin, Base):
    __tablename__ = "sys_user"

    name: Mapped[str] = mapped_column(String(64), nullable=False)
    email: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    pass_word: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[int] = mapped_column(Integer, nullable=False)
    gender: Mapped[bool | None] = mapped_column(Boolean)
    phone_no: Mapped[str] = mapped_column(String(32), nullable=False)
    avatar: Mapped[str | None] = mapped_column(String(1024))
    register_date: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    last_login_date: Mapped[datetime | None] = mapped_column(DateTime)
    disable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class SysMenu(AuditMixin, Base):
    __tablename__ = "sys_menu"

    parent_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    layer: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(64), nullable=False)
    path: Mapped[str | None] = mapped_column(String(255))
    icon: Mapped[str | None] = mapped_column(String(255))
    disable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Subject(AuditMixin, Base):
    __tablename__ = "edu_subject"

    parent_id: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(64), nullable=False)
    sort: Mapped[int | None] = mapped_column(Integer)


class Course(AuditMixin, Base):
    __tablename__ = "edu_course"

    teacher_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    subject_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    subject_parent_id: Mapped[int | None] = mapped_column(BigInteger)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    price: Mapped[int | None] = mapped_column(BigInteger)
    lesson_num: Mapped[int | None] = mapped_column(Integer)
    cover: Mapped[str | None] = mapped_column(String(1024))
    view_count: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    status: Mapped[int] = mapped_column(Integer, nullable=False, default=2, index=True)


class Video(AuditMixin, Base):
    __tablename__ = "edu_video"

    course_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    title: Mapped[str | None] = mapped_column(String(128))
    video_source: Mapped[str | None] = mapped_column(String(1024))
    video_original_name: Mapped[str | None] = mapped_column(String(255))
    sort: Mapped[int | None] = mapped_column(Integer)
    praise_count: Mapped[int | None] = mapped_column(BigInteger)
    play_count: Mapped[int | None] = mapped_column(BigInteger)
    duration: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    status: Mapped[int | None] = mapped_column(Integer)
    size: Mapped[int | None] = mapped_column(BigInteger)


class Comment(AuditMixin, Base):
    __tablename__ = "edu_comment"

    course_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    user_id: Mapped[int | None] = mapped_column(BigInteger)
    comment: Mapped[str | None] = mapped_column(Text)


class ThumbUp(AuditMixin, Base):
    __tablename__ = "edu_thumb_up"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "business_type",
            "business_id",
            name="uq_thumb_user_business",
        ),
    )

    user_id: Mapped[int | None] = mapped_column(BigInteger)
    business_id: Mapped[int | None] = mapped_column(BigInteger)
    business_type: Mapped[int | None] = mapped_column(Integer)
    thumb_up: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Collect(AuditMixin, Base):
    __tablename__ = "edu_collect"
    __table_args__ = (
        UniqueConstraint("user_id", "course_id", name="uq_collect_user_course"),
    )

    course_id: Mapped[int | None] = mapped_column(BigInteger)
    user_id: Mapped[int | None] = mapped_column(BigInteger)
    is_collect: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class LearnRecord(AuditMixin, Base):
    __tablename__ = "edu_learn_record"
    __table_args__ = (
        UniqueConstraint("user_id", "video_id", name="uq_learn_user_video"),
    )

    user_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    video_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    progress: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    finished: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_learn_date: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow
    )
