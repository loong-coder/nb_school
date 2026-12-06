from pathlib import Path

from flask import Flask


def _install_static(app: Flask, tmp_path: Path) -> Path:
    static_dir = tmp_path / "static"
    static_dir.mkdir()
    (static_dir / "index.html").write_text("<html>spa-index</html>", encoding="utf-8")
    app.config["FRONTEND_STATIC_DIR"] = str(static_dir)
    return static_dir


def test_root_serves_index(client, app, tmp_path):
    _install_static(app, tmp_path)
    resp = client.get("/")
    assert resp.status_code == 200
    assert b"spa-index" in resp.data


def test_client_route_falls_back_to_index(client, app, tmp_path):
    _install_static(app, tmp_path)
    resp = client.get("/admin/courses")
    assert resp.status_code == 200
    assert b"spa-index" in resp.data


def test_static_asset_is_served(client, app, tmp_path):
    static_dir = _install_static(app, tmp_path)
    (static_dir / "main-abc.js").write_text("console.log('hi')", encoding="utf-8")
    resp = client.get("/main-abc.js")
    assert resp.status_code == 200
    assert "javascript" in resp.mimetype
    assert resp.data == b"console.log('hi')"


def test_unknown_api_route_keeps_json_404(client, app, tmp_path):
    _install_static(app, tmp_path)
    resp = client.get("/api/does-not-exist")
    assert resp.status_code == 404
    assert resp.get_json() == {"code": 404, "message": "接口不存在", "data": None}


def test_missing_build_returns_hint(client, app, tmp_path):
    app.config["FRONTEND_STATIC_DIR"] = str(tmp_path / "not-built")
    resp = client.get("/")
    assert resp.status_code == 404
    assert "make build" in resp.get_json()["message"]


def test_unknown_asset_returns_json_404(client, app, tmp_path):
    _install_static(app, tmp_path)
    resp = client.get("/main-oldhash.js")
    assert resp.status_code == 404
    assert resp.get_json()["code"] == 404


def test_unknown_api_route_returns_404_for_any_method(client, app, tmp_path):
    _install_static(app, tmp_path)
    for method in ("post", "put", "delete", "patch"):
        resp = getattr(client, method)("/api/does-not-exist")
        assert resp.status_code == 404
        assert resp.get_json() == {"code": 404, "message": "接口不存在", "data": None}


def test_known_api_route_with_wrong_method_keeps_405(client, app, tmp_path):
    _install_static(app, tmp_path)
    resp = client.get("/api/user/login")
    assert resp.status_code == 405
    assert resp.get_json()["code"] == 405


def test_options_on_known_api_route_only_allows_real_methods(client, app, tmp_path):
    _install_static(app, tmp_path)
    resp = client.options("/api/user/login")
    assert resp.status_code == 200
    assert "POST" in resp.headers["Allow"]
    assert "GET" not in resp.headers["Allow"]


def test_api_prefix_without_separator_serves_spa(client, app, tmp_path):
    _install_static(app, tmp_path)
    resp = client.get("/apix")
    assert resp.status_code == 200
    assert b"spa-index" in resp.data


def test_path_traversal_is_blocked(client, app, tmp_path):
    _install_static(app, tmp_path)
    (tmp_path / "secret.txt").write_text("top-secret", encoding="utf-8")
    resp = client.get("/../secret.txt")
    assert b"top-secret" not in resp.data
