import math
from datetime import datetime, timezone

from flask import jsonify, request


class BusinessError(Exception):
    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def ok(data=None, message: str = "success"):
    return jsonify({"code": 200, "message": message, "data": data}), 200


def fail(code: int, message: str):
    return jsonify({"code": code, "message": message, "data": None}), code


def to_millis(value: datetime | None) -> int | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return int(value.timestamp() * 1000)


def page_payload(
    total: int,
    items: list,
    page_num: int | None,
    page_size: int | None,
) -> dict:
    current_page = page_num if page_num and page_num > 0 else 1
    current_size = page_size if page_size and page_size > 0 else (total or 10)
    pages = math.ceil(total / current_size) if current_size else 0
    return {
        "total": total,
        "list": items,
        "pageNum": current_page,
        "pageSize": current_size,
        "size": len(items),
        "pages": pages,
        "hasNextPage": current_page < pages,
        "hasPreviousPage": current_page > 1,
        "isFirstPage": current_page == 1,
        "isLastPage": total > 0 and current_page >= pages,
    }


def request_data() -> dict:
    body = request.get_json(silent=True) or {}
    data = body.get("data") if isinstance(body, dict) else None
    if not isinstance(data, dict):
        raise BusinessError(400, "请求数据格式错误")
    return data
