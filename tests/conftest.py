import json
import os
import sys
import threading
import urllib.error
import urllib.request
from datetime import date, timedelta
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import config  # noqa: E402
import database as db  # noqa: E402
import server  # noqa: E402

OWNER_PW = "OwnerPass#1"
STAFF_PW = "StaffPass#1"


@pytest.fixture(autouse=True)
def fresh_db(tmp_path, monkeypatch):
    """Every test gets its own empty database and freshly seeded passwords."""
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setattr(config, "OWNER_PASSWORD", OWNER_PW)
    monkeypatch.setattr(config, "EMPLOYEE_PASSWORD", STAFF_PW)
    monkeypatch.setattr(config, "OWNER_PASSWORD_HASH", "")
    monkeypatch.setattr(config, "EMPLOYEE_PASSWORD_HASH", "")
    db.init_db()
    auth.ensure_credentials()
    auth.reset_throttle()
    yield


@pytest.fixture(scope="module")
def base_url():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.GymRequestHandler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


class Client:
    def __init__(self, base):
        self.base = base

    def call(self, method, path, body=None, token=None, raw=None, headers=None):
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(self.base + path, data=data, method=method)
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        for k, v in (headers or {}).items():
            req.add_header(k, v)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                text = resp.read().decode()
                return resp.status, (json.loads(text) if text and resp.headers.get_content_type() == "application/json" else text), resp.headers
        except urllib.error.HTTPError as err:
            text = err.read().decode()
            try:
                return err.code, json.loads(text), err.headers
            except json.JSONDecodeError:
                return err.code, text, err.headers

    def login(self, role, password):
        return self.call("POST", "/api/auth/login", {"role": role, "password": password})

    def token(self, role):
        status, body, _ = self.login(role, OWNER_PW if role == "owner" else STAFF_PW)
        assert status == 200, body
        return body["token"]


@pytest.fixture
def api(base_url):
    return Client(base_url)


@pytest.fixture
def owner(api):
    return api.token("owner")


@pytest.fixture
def staff(api):
    return api.token("employee")


def member_body(phone="9876543210", amount=1500, **extra):
    today = date.today()
    body = {
        "name": "Test Member", "phone": phone, "gender": "Male",
        "startDate": today.isoformat(), "expiryDate": (today + timedelta(days=30)).isoformat(),
        "plan": "Monthly Basic",
        "payment": {"amount": amount, "method": "UPI", "planDescription": "Monthly Basic"},
    }
    body.update(extra)
    return body
