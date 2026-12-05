from app.api import api_bp
from app.captcha import create_captcha
from app.responses import ok, request_data
from app.security import current_user, login_required
from app.services import auth_service


@api_bp.get("/captcha")
def captcha():
    return ok(create_captcha())


@api_bp.post("/user/login")
def login():
    data = request_data()
    token = auth_service.login(
        data.get("email", ""),
        data.get("passWord", ""),
        data.get("randomCode", ""),
        data.get("code", ""),
    )
    return ok({"token": token})


@api_bp.post("/user/logout")
@login_required
def logout():
    user = current_user()
    auth_service.logout(user.email)
    return ok(True)


@api_bp.put("/user/signIn")
def sign_in():
    auth_service.sign_in(request_data())
    return ok(True)


@api_bp.get("/user/unauthorized")
@login_required
def unauthorized():
    return ok("unauthorized")
