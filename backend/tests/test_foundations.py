import datetime as dt

from app.responses import page_payload, to_millis


def test_to_millis_none_and_utc():
    assert to_millis(None) is None
    naive = dt.datetime(2022, 3, 1, 12, 0, 0)
    assert to_millis(naive) == int(naive.replace(tzinfo=dt.timezone.utc).timestamp() * 1000)


def test_page_payload_fields():
    p = page_payload(total=25, items=[1, 2], page_num=2, page_size=10)
    assert (p["total"], p["pageNum"], p["pageSize"], p["size"], p["pages"]) == (25, 2, 10, 2, 3)
    assert p["hasNextPage"] is True and p["hasPreviousPage"] is True
    assert p["isFirstPage"] is False and p["isLastPage"] is False


def test_business_error_envelope(client):
    resp = client.get("/api/__test/boom")
    assert resp.status_code == 400
    assert resp.get_json() == {"code": 400, "message": "坏请求", "data": None}


def test_unknown_route_envelope(client):
    resp = client.get("/api/does-not-exist")
    assert resp.status_code == 404
    assert resp.get_json() == {"code": 404, "message": "接口不存在", "data": None}


def test_request_data_rejects_missing_wrapper(client):
    resp = client.post("/api/__test/echo", json={"notData": 1})
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "请求数据格式错误"
