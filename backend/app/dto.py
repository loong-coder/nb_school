from app.models import Subject, User
from app.responses import to_millis


def user_dto(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "gender": user.gender,
        "role": user.role,
        "phoneNo": user.phone_no,
        "disable": user.disable,
        "avatar": user.avatar,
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
