import time

import auth
import config
import database as db
from conftest import OWNER_PW, STAFF_PW


# ----------------------------------------------------------------- login ----
def test_owner_login_ok(api):
    status, body, _ = api.login("owner", OWNER_PW)
    assert status == 200 and body["role"] == "owner" and body["canViewFinance"] is True
    assert len(body["token"]) > 30


def test_employee_login_ok(api):
    status, body, _ = api.login("employee", STAFF_PW)
    assert status == 200 and body["role"] == "employee" and body["canViewFinance"] is False


def test_passwords_are_per_role(api):
    assert api.login("owner", STAFF_PW)[0] == 401
    assert api.login("employee", OWNER_PW)[0] == 401


def test_wrong_password_rejected_with_generic_message(api):
    status, body, _ = api.login("owner", "nope-nope")
    assert status == 401 and body["error"] == "Incorrect password."


def test_bad_login_requests(api):
    assert api.login("admin", "x")[0] == 400
    assert api.login("owner", "")[0] == 400
    assert api.call("POST", "/api/auth/login", {"role": "owner"})[0] == 400
    assert api.call("POST", "/api/auth/login", {"role": "owner", "password": 123})[0] == 400


def test_brute_force_lockout(api):
    for _ in range(config.LOGIN_MAX_ATTEMPTS):
        assert api.login("owner", "wrong-password")[0] == 401
    status, body, headers = api.login("owner", OWNER_PW)       # even the right one is refused
    assert status == 429 and int(headers["Retry-After"]) > 0
    assert api.login("employee", STAFF_PW)[0] == 200            # other role unaffected


def test_passwords_stored_hashed_only():
    stored = db.get_password_hash("owner")
    assert stored.startswith("pbkdf2_sha256$") and OWNER_PW not in stored
    assert auth.verify_password(OWNER_PW, stored) and not auth.verify_password("x", stored)
    assert auth.hash_password(OWNER_PW) != auth.hash_password(OWNER_PW)   # salted
    import sqlite3
    dump = "\n".join(sqlite3.connect(config.DB_PATH).iterdump())
    assert OWNER_PW not in dump and STAFF_PW not in dump


def test_session_token_not_stored_in_plain(api):
    token = api.token("owner")
    import sqlite3
    dump = "\n".join(sqlite3.connect(config.DB_PATH).iterdump())
    assert token not in dump


def test_generated_password_when_unconfigured(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "x.db"))
    monkeypatch.setattr(config, "OWNER_PASSWORD", "")
    monkeypatch.setattr(config, "EMPLOYEE_PASSWORD", "")
    db.init_db()
    generated = dict(auth.ensure_credentials())
    assert set(generated) == {"owner", "employee"} and generated["owner"] != generated["employee"]
    assert auth.login("owner", generated["owner"]) is not None


def test_env_hash_is_accepted(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "y.db"))
    monkeypatch.setattr(config, "OWNER_PASSWORD", "")
    monkeypatch.setattr(config, "OWNER_PASSWORD_HASH", auth.hash_password("FromHash#99"))
    db.init_db()
    auth.ensure_credentials()
    assert auth.login("owner", "FromHash#99") is not None


def test_weak_seed_password_refused(tmp_path, monkeypatch):
    import pytest
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "z.db"))
    monkeypatch.setattr(config, "OWNER_PASSWORD", "abc")
    db.init_db()
    with pytest.raises(SystemExit):
        auth.ensure_credentials()


# --------------------------------------------------------------- sessions ----
def test_requests_without_token_are_401(api):
    for method, path in [("GET", "/api/bootstrap"), ("GET", "/api/members"), ("GET", "/api/payments"),
                         ("GET", "/api/backup"), ("GET", "/api/settings"), ("POST", "/api/members")]:
        status, body, _ = api.call(method, path, {} if method == "POST" else None)
        assert status == 401 and body["code"] == "unauthenticated", path


def test_garbage_token_is_401(api):
    assert api.call("GET", "/api/bootstrap", token="not-a-real-token")[0] == 401


def test_logout_invalidates_token(api, owner):
    assert api.call("GET", "/api/auth/me", token=owner)[0] == 200
    assert api.call("POST", "/api/auth/logout", {}, token=owner)[0] == 200
    assert api.call("GET", "/api/auth/me", token=owner)[0] == 401


def test_idle_session_expires(api, owner, monkeypatch):
    assert api.call("GET", "/api/auth/me", token=owner)[0] == 200
    import sqlite3
    conn = sqlite3.connect(config.DB_PATH)
    conn.execute("UPDATE sessions SET last_seen = ?", (time.time() - (config.SESSION_IDLE_MINUTES * 60 + 5),))
    conn.commit(); conn.close()
    status, body, _ = api.call("GET", "/api/auth/me", token=owner)
    assert status == 401 and body["code"] == "unauthenticated"


def test_absolute_session_lifetime(api, staff):
    import sqlite3
    conn = sqlite3.connect(config.DB_PATH)
    conn.execute("UPDATE sessions SET created_at = ?", (time.time() - (config.SESSION_MAX_HOURS * 3600 + 5),))
    conn.commit(); conn.close()
    assert api.call("GET", "/api/auth/me", token=staff)[0] == 401


def test_sessions_survive_server_restart_logic(api, owner):
    # sessions live in the database, not process memory
    assert auth.get_session(owner) is not None


# ------------------------------------------------------------ role checks ----
OWNER_ONLY_CALLS = [
    ("GET", "/api/payments", None),
    ("GET", "/api/backup", None),
    ("POST", "/api/payments/REC-2026-0001/refund", {}),
    ("PUT", "/api/plans", {"plans": []}),
    ("PUT", "/api/settings", {"gymName": "X"}),
    ("POST", "/api/auth/change-password", {}),
]


def test_employee_blocked_from_owner_routes(api, staff):
    for method, path, body in OWNER_ONLY_CALLS:
        status, resp, _ = api.call(method, path, body, token=staff)
        assert status == 403 and resp["code"] == "forbidden", (method, path)


def test_owner_allowed_on_owner_routes(api, owner):
    assert api.call("GET", "/api/payments", token=owner)[0] == 200
    assert api.call("GET", "/api/backup", token=owner)[0] == 200


def test_employee_keeps_operational_access(api, staff):
    for path in ("/api/bootstrap", "/api/members", "/api/plans", "/api/settings", "/api/notifications"):
        assert api.call("GET", path, token=staff)[0] == 200, path
    status, body, _ = api.call("POST", "/api/members", __import__("conftest").member_body(), token=staff)
    assert status == 201


def test_employee_never_receives_finance_data(api, owner, staff):
    from conftest import member_body
    assert api.call("POST", "/api/members", member_body(), token=owner)[0] == 201
    boot = api.call("GET", "/api/bootstrap", token=staff)[1]
    assert boot["payments"] == []
    assert all("ltv" not in mem for mem in boot["members"])
    assert all("ltv" not in mem for mem in api.call("GET", "/api/members", token=staff)[1]["members"])
    owner_boot = api.call("GET", "/api/bootstrap", token=owner)[1]
    assert len(owner_boot["payments"]) == 1 and owner_boot["members"][0]["ltv"] == 1500


def test_employee_can_record_payment_but_response_hides_ltv(api, owner, staff):
    from conftest import member_body
    mid = api.call("POST", "/api/members", member_body(), token=owner)[1]["member"]["id"]
    status, body, _ = api.call("POST", "/api/payments",
                               {"memberId": mid, "amount": 500, "method": "CASH", "planDescription": "Dues"}, token=staff)
    assert status == 201 and "ltv" not in body["member"] and body["payment"]["amount"] == 500


def test_unknown_route_and_method(api, owner):
    assert api.call("GET", "/api/nope", token=owner)[0] == 404
    assert api.call("DELETE", "/api/payments", token=owner)[0] == 405


def test_health_is_public_and_minimal(api):
    status, body, _ = api.call("GET", "/api/health")
    assert status == 200 and body == {"ok": True}


# -------------------------------------------------------- change password ----
def change(api, token, cur, new, confirm, target=None):
    body = {"currentPassword": cur, "newPassword": new, "confirmPassword": confirm}
    if target:
        body["target"] = target
    return api.call("POST", "/api/auth/change-password", body, token=token)


def test_change_password_success(api, owner):
    status, body, _ = change(api, owner, OWNER_PW, "BrandNew#77", "BrandNew#77")
    assert status == 200 and "changed successfully" in body["message"]
    assert api.login("owner", OWNER_PW)[0] == 401              # old one dead
    assert api.login("owner", "BrandNew#77")[0] == 200         # new one works
    assert api.call("GET", "/api/auth/me", token=owner)[0] == 200   # current session kept


def test_change_password_logs_out_other_owner_sessions(api, owner):
    other = api.token("owner")
    assert change(api, owner, OWNER_PW, "BrandNew#77", "BrandNew#77")[0] == 200
    assert api.call("GET", "/api/auth/me", token=other)[0] == 401


def test_change_password_wrong_current(api, owner):
    status, body, _ = change(api, owner, "wrong", "BrandNew#77", "BrandNew#77")
    assert status == 400 and "current password is incorrect" in body["error"]
    assert api.login("owner", OWNER_PW)[0] == 200              # unchanged


def test_change_password_mismatch_short_and_same(api, owner):
    assert "do not match" in change(api, owner, OWNER_PW, "BrandNew#77", "Different#77")[1]["error"]
    assert "at least" in change(api, owner, OWNER_PW, "short", "short")[1]["error"]
    assert "different" in change(api, owner, OWNER_PW, OWNER_PW, OWNER_PW)[1]["error"]
    assert "space" in change(api, owner, OWNER_PW, " padded#99 ", " padded#99 ")[1]["error"]
    assert change(api, owner, OWNER_PW, "", "")[0] == 400
    assert api.call("POST", "/api/auth/change-password", {"currentPassword": 5, "newPassword": [], "confirmPassword": {}}, token=owner)[0] == 400


def test_change_password_is_throttled(api, owner):
    for _ in range(config.LOGIN_MAX_ATTEMPTS):
        assert change(api, owner, "wrong", "BrandNew#77", "BrandNew#77")[0] == 400
    assert change(api, owner, OWNER_PW, "BrandNew#77", "BrandNew#77")[0] == 429


def test_owner_can_reset_employee_password(api, owner, staff):
    assert change(api, owner, OWNER_PW, "StaffNew#55", "StaffNew#55", target="employee")[0] == 200
    assert api.call("GET", "/api/auth/me", token=staff)[0] == 401      # employee kicked out
    assert api.login("employee", STAFF_PW)[0] == 401
    assert api.login("employee", "StaffNew#55")[0] == 200
    assert api.login("owner", OWNER_PW)[0] == 200                      # owner untouched


# --------------------------------------------------------------- hardening ----
def test_static_path_traversal_cannot_escape(api):
    for p in ("/../config.py", "/..%2f..%2fconfig.py", "/%2e%2e/%2e%2e/.env", "/assets/../../../database.py"):
        status, body, _ = api.call("GET", p)
        assert "OWNER_PASSWORD" not in str(body) and "BOT_TOKEN" not in str(body), p


def test_bad_request_bodies(api, owner):
    assert api.call("POST", "/api/members", raw=b"{not json", token=owner)[0] == 400
    assert api.call("POST", "/api/members", raw=b"[1,2]", token=owner)[0] == 400


def _raw_request(base, lines):
    import socket
    host, port = base.replace("http://", "").split(":")
    with socket.create_connection((host, int(port)), timeout=10) as sock:
        sock.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
        return sock.recv(4096).decode(errors="replace")


def test_invalid_and_oversized_content_length(base_url, owner):
    base = ["POST /api/members HTTP/1.1", "Host: x", f"Authorization: Bearer {owner}"]
    assert " 400 " in _raw_request(base_url, base + ["Content-Length: abc"]).split("\r\n")[0]
    assert " 413 " in _raw_request(base_url, base + ["Content-Length: 99999999"]).split("\r\n")[0]


def test_security_headers_and_no_cors_wildcard(api):
    _, _, headers = api.call("GET", "/api/health", headers={"Origin": "http://evil.example"})
    assert headers.get("Access-Control-Allow-Origin") is None
    assert headers["X-Content-Type-Options"] == "nosniff" and headers["Cache-Control"] == "no-store"
