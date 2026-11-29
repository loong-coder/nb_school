from app.api import api_bp


@api_bp.get("/hello")
def hello():
    return {"message": "Hello from Flask!"}
