from app.models import User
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
