import io

from sqlalchemy import select

from app.models import Course, Subject, SysMenu, User, Video, utcnow


def _ok(resp):
    assert resp.status_code == 200, resp.get_json()
    body = resp.get_json()
    assert body["code"] == 200, body
    return body["data"]


def _flatten(groups):
    return [item for group in groups for item in group]


def test_full_platform_flow(
    client,
    redis_client,
    admin_headers,
    teacher_headers,
    session,
    users,
    fake_storage,
    login_as,
):
    now = utcnow()
    session.add_all(
        [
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
        ]
    )
    session.commit()

    _ok(
        client.post(
            "/api/subject/saveOrUpdate",
            json={"data": {"subjectLevel": 1, "firstLevelName": "E2E后端", "sort": 1}},
            headers=admin_headers,
        )
    )
    session.expire_all()
    parent = session.scalar(select(Subject).where(Subject.title == "E2E后端"))
    _ok(
        client.post(
            "/api/subject/saveOrUpdate",
            json={
                "data": {
                    "subjectLevel": 2,
                    "firstLevel": parent.id,
                    "secondLevelName": "E2E-Java",
                    "sort": 1,
                }
            },
            headers=admin_headers,
        )
    )
    session.expire_all()
    child = session.scalar(select(Subject).where(Subject.title == "E2E-Java"))

    cover_url = _ok(
        client.post(
            "/api/file",
            data={"file": (io.BytesIO(b"cover"), "cover.png")},
            content_type="multipart/form-data",
            headers=teacher_headers,
        )
    )
    _ok(
        client.post(
            "/api/course/saveOrUpdate",
            json={
                "data": {
                    "teacherId": users["teacher"].id,
                    "subjectId": child.id,
                    "subjectParentId": parent.id,
                    "title": "E2E课程",
                    "lessonNum": 10,
                    "cover": cover_url,
                    "status": 1,
                }
            },
            headers=admin_headers,
        )
    )
    session.expire_all()
    course = session.scalar(select(Course).where(Course.title == "E2E课程"))
    assert course.cover and not course.cover.startswith("http://")

    video_url = _ok(
        client.post(
            "/api/file",
            data={"file": (io.BytesIO(b"video"), "chapter.mp4")},
            content_type="multipart/form-data",
            headers=teacher_headers,
        )
    )
    _ok(
        client.post(
            "/api/video/saveOrUpdate",
            json={
                "data": {
                    "courseId": course.id,
                    "title": "E2E章节",
                    "videoSource": video_url,
                    "videoOriginalName": "chapter.mp4",
                    "sort": 1,
                    "duration": 12.5,
                    "size": 5,
                }
            },
            headers=teacher_headers,
        )
    )

    captcha = client.get("/api/captcha").get_json()["data"]
    code = redis_client.get(f"captcha:{captcha['randomCode']}")
    _ok(
        client.put(
            "/api/user/signIn",
            json={
                "data": {
                    "email": "e2e-student@test.com",
                    "name": "E2E学生",
                    "gender": True,
                    "phoneNo": "13500000000",
                    "passWord": "e2e-pass1",
                    "randomCode": captcha["randomCode"],
                    "code": code,
                }
            },
        )
    )
    student_token = login_as(client, redis_client, "e2e-student@test.com", "e2e-pass1")["token"]
    student_headers = {"Authorization": student_token}

    index = _ok(client.get("/api/course/pageIndexQuery"))
    index_titles = [item["title"] for item in _flatten(index["popularEduCourseDtos"])]
    assert "E2E课程" in index_titles

    page = _ok(
        client.post(
            "/api/course/pageCourseList",
            json={"data": {"status": 1, "pageNum": 1, "size": 12}},
        )
    )
    assert "E2E课程" in [item["title"] for item in _flatten(page["list"])]

    detail = _ok(client.get(f"/api/course/queryCourseById/{course.id}"))
    assert detail["title"] == "E2E课程"
    assert detail["subjectName"] == "E2E-Java"
    assert detail["cover"] == cover_url

    chapters = _ok(client.get(f"/api/video/listVideoByCourseId/{course.id}"))
    assert [item["title"] for item in chapters] == ["E2E章节"]
    session.expire_all()
    video = session.scalar(select(Video).where(Video.title == "E2E章节"))
    assert video.video_source and not video.video_source.startswith("http://")
    assert chapters[0]["videoSource"] == video_url

    progress = _ok(
        client.get(f"/api/learn/courseProgress/{course.id}", headers=student_headers)
    )
    assert progress == {
        "courseId": course.id,
        "finishedCount": 0,
        "total": 1,
        "percent": 0,
        "records": [],
    }
    reported = _ok(
        client.post(
            "/api/learn/report",
            json={"data": {"videoId": video.id, "progress": 12, "finished": False}},
            headers=student_headers,
        )
    )
    assert reported == {"videoId": video.id, "progress": 12, "finished": True}

    progress = _ok(
        client.get(f"/api/learn/courseProgress/{course.id}", headers=student_headers)
    )
    assert progress["finishedCount"] == 1
    assert progress["percent"] == 100
    assert progress["records"][0]["videoId"] == video.id

    learning = _ok(client.get("/api/learn/myCourses", headers=student_headers))
    assert len(learning) == 1
    assert learning[0]["courseId"] == course.id
    assert learning[0]["cover"] == cover_url
    assert learning[0]["teacherName"] == users["teacher"].name
    assert learning[0]["finishedCount"] == 1
    assert learning[0]["total"] == 1
    assert learning[0]["lastVideoId"] == video.id
    assert learning[0]["lastVideoTitle"] == "E2E章节"
    assert learning[0]["lastLearnDate"] > 0

    _ok(
        client.post(
            "/api/comment/add",
            json={"data": {"courseId": course.id, "comment": "E2E评论"}},
            headers=student_headers,
        )
    )
    _ok(
        client.post(
            "/api/thumbUp/add",
            json={"data": {"businessType": 1, "businessId": course.id, "thumbUp": True}},
            headers=student_headers,
        )
    )
    thumb = _ok(
        client.post(
            "/api/thumbUp/queryThumbUp",
            json={"data": {"businessType": 1, "businessId": course.id}},
            headers=student_headers,
        )
    )
    assert thumb == {"count": 1, "thumbUp": True}

    assert _ok(client.get(f"/api/collect/{course.id}", headers=student_headers)) is False
    _ok(
        client.post(
            "/api/collect",
            json={"data": {"courseId": course.id, "isCollect": True}},
            headers=student_headers,
        )
    )
    assert _ok(client.get(f"/api/collect/{course.id}", headers=student_headers)) is True
    collected = _ok(
        client.post(
            "/api/course/pageCourseList",
            json={"data": {"queryCollect": True, "pageNum": 1, "size": 10}},
            headers=student_headers,
        )
    )
    assert "E2E课程" in [item["title"] for item in _flatten(collected["list"])]

    growth = _ok(client.get("/api/user/userGrowth", headers=admin_headers))
    assert set(growth) == {"times", "series"}
    pie = _ok(client.get("/api/course/subjectPip", headers=admin_headers))
    assert isinstance(pie, list) and any(item["name"] == "E2E-Java" for item in pie)
    top = _ok(client.get("/api/course/courseViewCount", headers=admin_headers))
    assert set(top) == {"titles", "counts"}

    menus = _ok(client.get("/api/menu/listAllMenu", headers=teacher_headers))
    assert [item["title"] for item in menus] == ["内容管理"]

    teacher_courses = _ok(
        client.post("/api/course/list", json={"data": {}}, headers=teacher_headers)
    )
    assert teacher_courses["total"] == 1
    assert teacher_courses["list"][0]["title"] == "E2E课程"

    from app.security import hash_password

    other_teacher = User(
        name="其他老师",
        email="e2e-teacher2@test.com",
        pass_word=hash_password("pass1234"),
        role=2,
        gender=True,
        phone_no="13500000001",
        disable=False,
        deleted=False,
        register_date=now,
        create_date=now,
    )
    session.add(other_teacher)
    session.commit()

    _ok(
        client.post(
            "/api/course/saveOrUpdate",
            json={
                "data": {
                    "teacherId": other_teacher.id,
                    "subjectId": child.id,
                    "subjectParentId": parent.id,
                    "title": "他人课程",
                    "status": 1,
                }
            },
            headers=admin_headers,
        )
    )
    session.expire_all()
    other_course = session.scalar(select(Course).where(Course.title == "他人课程"))

    forbidden = client.post(
        "/api/course/saveOrUpdate",
        json={
            "data": {
                "id": other_course.id,
                "teacherId": users["teacher"].id,
                "subjectId": child.id,
                "subjectParentId": parent.id,
                "title": "越权修改",
                "status": 1,
            }
        },
        headers=teacher_headers,
    )
    assert forbidden.status_code == 403

    _ok(client.post("/api/user/logout", headers=student_headers))
    assert client.get("/api/user/detail", headers=student_headers).status_code == 401
