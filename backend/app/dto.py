from app.models import Comment, Course, LearnRecord, Subject, SysMenu, User, Video
from app.responses import to_millis
from app.storage import get_storage


def _asset_url(value: str | None) -> str | None:
    return get_storage().asset_url(value)


def user_dto(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "gender": user.gender,
        "role": user.role,
        "phoneNo": user.phone_no,
        "disable": user.disable,
        "avatar": _asset_url(user.avatar),
        "registerDate": to_millis(user.register_date),
        "lastLoginDate": to_millis(user.last_login_date),
        "updateDate": to_millis(user.update_date),
    }


def subject_dto(
    subject: Subject,
    create_user_name: str = "",
    update_user_name: str = "",
    has_children: bool = False,
) -> dict:
    return {
        "id": subject.id,
        "parentId": subject.parent_id,
        "title": subject.title,
        "sort": subject.sort,
        "createUserId": subject.create_user_id,
        "createUserName": create_user_name,
        "createDate": to_millis(subject.create_date),
        "updateUserId": subject.update_user_id,
        "updateUserName": update_user_name,
        "updateDate": to_millis(subject.update_date),
        "hasChildren": has_children,
    }


def subject_cascader_dto(subject: Subject, children: list[dict] | None = None) -> dict:
    return {
        "value": subject.id,
        "label": subject.title,
        "children": children or [],
    }


def course_dto(
    course: Course,
    teacher_name: str = "",
    subject_name: str = "",
    subject_parent_name: str = "",
    create_user_name: str = "",
    is_collect: bool = False,
) -> dict:
    return {
        "id": course.id,
        "teacherId": course.teacher_id,
        "subjectId": course.subject_id,
        "subjectParentId": course.subject_parent_id,
        "title": course.title,
        "price": course.price,
        "lessonNum": course.lesson_num,
        "cover": _asset_url(course.cover),
        "viewCount": course.view_count,
        "status": course.status,
        "deleted": course.deleted,
        "createUserId": course.create_user_id,
        "createDate": to_millis(course.create_date),
        "updateUserId": course.update_user_id,
        "updateDate": to_millis(course.update_date),
        "teacherName": teacher_name,
        "subjectName": subject_name,
        "subjectParentName": subject_parent_name,
        "createUserName": create_user_name,
        "isCollect": is_collect,
    }


def video_dto(video: Video) -> dict:
    return {
        "id": video.id,
        "courseId": video.course_id,
        "title": video.title,
        "videoSource": _asset_url(video.video_source),
        "videoOriginalName": video.video_original_name,
        "sort": video.sort,
        "praiseCount": video.praise_count,
        "playCount": video.play_count,
        "duration": float(video.duration) if video.duration is not None else None,
        "status": video.status,
        "size": video.size,
        "deleted": video.deleted,
        "createUserId": video.create_user_id,
        "createDate": to_millis(video.create_date),
        "updateUserId": video.update_user_id,
        "updateDate": to_millis(video.update_date),
    }


def comment_dto(comment: Comment, user_name: str) -> dict:
    return {
        "id": comment.id,
        "courseId": comment.course_id,
        "userId": comment.user_id,
        "userName": user_name,
        "comment": comment.comment,
        "deleted": comment.deleted,
        "createUserId": comment.create_user_id,
        "createDate": to_millis(comment.create_date),
        "updateUserId": comment.update_user_id,
        "updateDate": to_millis(comment.update_date),
    }


def learn_record_dto(record: LearnRecord) -> dict:
    return {
        "videoId": record.video_id,
        "progress": record.progress,
        "finished": record.finished,
        "lastLearnDate": to_millis(record.last_learn_date),
    }


def menu_dto(menu: SysMenu, children: list[dict] | None = None) -> dict:
    index = str(menu.id) if menu.layer == 1 else f"{menu.parent_id}-{menu.id}"
    return {
        "id": menu.id,
        "parentId": menu.parent_id,
        "index": index,
        "layer": menu.layer,
        "title": menu.title,
        "path": menu.path,
        "icon": menu.icon,
        "disable": menu.disable,
        "children": children or [],
    }
