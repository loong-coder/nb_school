from datetime import datetime, timedelta
from io import BytesIO

from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import func, select

from app.models import (
    Collect,
    Comment,
    Course,
    LearnRecord,
    Subject,
    SysMenu,
    ThumbUp,
    User,
    Video,
)
from app.security import hash_password

BASE_DATE = datetime(2022, 3, 1, 9, 0, 0)
COURSE_DATE = datetime(2022, 3, 9, 14, 0, 0)

TEACHER_NAMES = ["武欢", "刘雷", "周琳", "陈磊", "孔涛"]

MENUS = [
    (1, -1, 1, "系统管理", None, "setting"),
    (2, 1, 2, "用户管理", "/admin/users", "user"),
    (3, -1, 1, "内容管理", None, "appstore"),
    (4, 3, 2, "课程主题", "/admin/subjects", "read"),
    (5, 3, 2, "课程列表", "/admin/courses", "video-camera"),
    (7, -1, 1, "报表统计", None, "bar-chart"),
    (8, 7, 2, "数据看板", "/admin/dashboard", "dashboard"),
]

SUBJECTS = [
    (1, -1, "后端", 1),
    (2, 1, "Java", 1),
    (3, 1, "Golang", 3),
    (4, -1, "前端", 3),
    (5, 4, "Css", 2),
    (6, 4, "Vue", 2),
    (8, -1, "数据库", 2),
    (11, 8, "Mysql", 5),
    (12, 8, "Sqlserver", 2),
]

# (id, 原教师 id, subject_id, subject_parent_id, title, view_count, status, lesson_num)
COURSES = [
    (1, 4, 2, 1, "Spring 进阶课程", 80, 1, 20),
    (2, 4, 2, 1, "Spring Boot", 43, 1, 20),
    (3, 4, 2, 1, "Spring Cloud", 20, 1, 20),
    (4, 5, 2, 1, "Shiro", 60, 1, 20),
    (5, 4, 2, 1, "Java web servlet", 114, 1, 20),
    (6, 5, 11, 8, "mysql 基础", 41, 1, 20),
    (7, 5, 11, 8, "mysql 调优", 40, 1, 20),
    (8, 5, 11, 8, "mysql 高级", 22, 1, 20),
    (9, 5, 11, 8, "mysql 主从复制", 33, 1, 20),
    (10, 4, 3, 1, "Golang 快速入门课程", 66, 1, 20),
    (11, 4, 3, 1, "Golang micro", 40, 1, 20),
    (12, 4, 2, 1, "Spring MVC", 30, 1, 20),
    (13, 4, 2, 1, "Spring Security", 25, 1, 20),
    (14, 9, 12, 8, "sqlserver 快速入门", 0, 2, 15),
    (15, 9, 2, 1, "10天快速入门java", 10, 1, 10),
    (16, 11, 2, 1, "Java基础", 0, 2, 10),
    (17, 9, 2, 1, "Java Test", 1, 1, 10),
    (18, 17, 11, 8, "Mysql 快速入门", 0, 1, 10),
    (19, 10, 5, 4, "Css选择器", 1, 1, 10),
    (20, 9, 12, 8, "sqlserver 基础课", 1, 1, 10),
    (21, 9, 2, 1, "java基础", 0, 1, 3),
    (22, 10, 2, 1, "Java SE", 1, 1, 10),
    (23, 19, 2, 1, "Java Tomcat", 52, 1, 4),
]

COMMENTS = [
    "老师讲的很详细 nice！",
    "喜欢这个老师的授课方式！",
    "老师讲的很仔细",
    "+1",
    "+2",
    "+3",
    "+4",
    "+5",
    "+6",
]


def _font(size: int = 56):
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def create_placeholder_cover(storage) -> str:
    image = Image.new("RGB", (640, 360), (23, 179, 163))
    draw = ImageDraw.Draw(image)
    font = _font()
    text = "智慧教育"
    box = draw.textbbox((0, 0), text, font=font)
    x = (640 - (box[2] - box[0])) // 2
    y = (360 - (box[3] - box[1])) // 2
    draw.text((x, y), text, font=font, fill="white")

    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return storage.store_bytes(
        buffer.getvalue(),
        "static/course-cover-placeholder.png",
        "image/png",
    )


def _make_user(name: str, email: str, role: int, index: int, password_hash: str) -> User:
    moment = BASE_DATE + timedelta(days=index % 30)
    return User(
        name=name,
        email=email,
        pass_word=password_hash,
        role=role,
        gender=True,
        phone_no=f"1300000{index:04d}",
        register_date=moment,
        create_date=moment,
        disable=False,
        deleted=False,
    )


def seed_all(session, storage) -> None:
    if (session.scalar(select(func.count(User.id))) or 0) > 0:
        return

    password_hash = hash_password("admin123")
    admin = _make_user("管理员", "admin@gmail.com", 1, 0, password_hash)
    teachers = [
        _make_user(name, f"teacher{index:02d}@example.com", 2, index, password_hash)
        for index, name in enumerate(TEACHER_NAMES, start=1)
    ]
    students = [
        _make_user(f"学生{index:02d}", f"student{index:02d}@example.com", 3, index + 5, password_hash)
        for index in range(1, 31)
    ]
    session.add_all([admin, *teachers, *students])
    session.flush()

    for menu_id, parent_id, layer, title, path, icon in MENUS:
        session.add(
            SysMenu(
                id=menu_id,
                parent_id=parent_id,
                layer=layer,
                title=title,
                path=path,
                icon=icon,
                disable=False,
                deleted=False,
                create_user_id=admin.id,
                create_date=BASE_DATE,
            )
        )

    for subject_id, parent_id, title, sort in SUBJECTS:
        session.add(
            Subject(
                id=subject_id,
                parent_id=parent_id,
                title=title,
                sort=sort,
                deleted=False,
                create_user_id=admin.id,
                create_date=BASE_DATE,
            )
        )

    cover_url = create_placeholder_cover(storage)

    original_teacher_ids = sorted({row[1] for row in COURSES})
    teacher_mapping = {
        original_id: teachers[index % len(teachers)]
        for index, original_id in enumerate(original_teacher_ids)
    }

    for course_id, original_teacher_id, subject_id, parent_id, title, view_count, status, lesson_num in COURSES:
        session.add(
            Course(
                id=course_id,
                teacher_id=teacher_mapping[original_teacher_id].id,
                subject_id=subject_id,
                subject_parent_id=parent_id,
                title=title,
                lesson_num=lesson_num,
                cover=cover_url,
                view_count=view_count,
                status=status,
                deleted=False,
                create_user_id=admin.id,
                create_date=COURSE_DATE + timedelta(minutes=course_id),
            )
        )

    seeded_videos = []
    for title, sort in [
        ("第一节 Java基础", 3),
        ("第二节 Java泛型", 2),
        ("第三节 Java 网络通信", 4),
    ]:
        video = Video(
            course_id=23,
            title=title,
            sort=sort,
            video_source=None,
            video_original_name=None,
            duration=None,
            size=None,
            play_count=0,
            praise_count=0,
            deleted=False,
            create_user_id=admin.id,
            create_date=BASE_DATE,
        )
        session.add(video)
        seeded_videos.append(video)
    session.flush()
    ordered_videos = sorted(seeded_videos, key=lambda video: (video.sort or 0, video.id))

    for index, text in enumerate(COMMENTS):
        session.add(
            Comment(
                course_id=23,
                user_id=admin.id,
                comment=text,
                deleted=False,
                create_user_id=admin.id,
                create_date=BASE_DATE + timedelta(minutes=index),
            )
        )

    student_one = students[0]
    session.add_all(
        [
            LearnRecord(
                user_id=student_one.id,
                video_id=ordered_videos[0].id,
                progress=100,
                finished=True,
                last_learn_date=BASE_DATE,
                deleted=False,
                create_user_id=student_one.id,
                create_date=BASE_DATE,
            ),
            LearnRecord(
                user_id=student_one.id,
                video_id=ordered_videos[1].id,
                progress=30,
                finished=False,
                last_learn_date=BASE_DATE + timedelta(hours=1),
                deleted=False,
                create_user_id=student_one.id,
                create_date=BASE_DATE,
            ),
        ]
    )
    session.add(
        ThumbUp(
            user_id=student_one.id,
            business_id=23,
            business_type=1,
            thumb_up=True,
            deleted=False,
            create_user_id=student_one.id,
            create_date=BASE_DATE,
        )
    )
    session.add(
        Collect(
            user_id=student_one.id,
            course_id=23,
            is_collect=True,
            deleted=False,
            create_user_id=student_one.id,
            create_date=BASE_DATE,
        )
    )
    session.commit()
