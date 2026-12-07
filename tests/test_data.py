import shutil
import sqlite3
import threading
from datetime import date, timedelta
from pathlib import Path

import config
import database as db
from conftest import member_body



def test_receipt_ids_are_server_assigned_and_unique(api, owner):
    ids = set()
    for i in range(6):
        body = member_body(phone=f"98765432{i:02d}")
        body["payment"]["id"] = "REC-2026-001"             # client-chosen id must be ignored
        ids.add(api.call("POST", "/api/members", body, token=owner)[1]["payment"]["id"])
    assert len(ids) == 6 and "REC-2026-001" not in ids


def test_concurrent_payments_never_collide(api, owner):
    mid = api.call("POST", "/api/members", member_body(), token=owner)[1]["member"]["id"]
    results = []

    def pay():
        results.append(api.call("POST", "/api/payments",
                                {"memberId": mid, "amount": 100, "method": "CASH", "planDescription": "Dues"}, token=owner)[0])
    threads = [threading.Thread(target=pay) for _ in range(10)]
    [t.start() for t in threads]; [t.join() for t in threads]
    assert results == [201] * 10
    payments = api.call("GET", "/api/payments", token=owner)[1]["payments"]
    assert len({p["id"] for p in payments}) == len(payments) == 11


def test_client_cannot_forge_ltv_status_or_date(api, owner):
    body = member_body(ltv=999999, renewalsCount=50)
    body["payment"].update(status="REFUNDED", date="1999-01-01", id="X")
    res = api.call("POST", "/api/members", body, token=owner)[1]
    assert res["member"]["ltv"] == 1500 and res["member"]["renewalsCount"] == 0
    assert res["payment"]["status"] == "COMPLETED" and res["payment"]["date"] == date.today().isoformat()


def test_payment_validation(api, owner):
    mid = api.call("POST", "/api/members", member_body(), token=owner)[1]["member"]["id"]
    def pay(**kw):
        b = {"memberId": mid, "amount": 100, "method": "UPI", "planDescription": "Dues"}
        b.update(kw)
        return api.call("POST", "/api/payments", b, token=owner)
    assert pay(amount=-50)[0] == 400
    assert pay(amount=0)[0] == 400
    assert pay(amount="abc")[0] == 400
    assert pay(amount=12.5)[0] == 400
    assert pay(amount=10**9)[0] == 400
    assert pay(method="BITCOIN")[0] == 400
    assert pay(planDescription="")[0] == 400
    assert api.call("POST", "/api/payments", {"amount": 5, "method": "UPI", "planDescription": "x"}, token=owner)[0] == 400   # no memberId (was a 500)
    assert pay(memberId="99999")[0] == 404
    assert pay()[0] == 201


def test_refund_adjusts_ltv_keeps_notes_and_blocks_double_refund(api, owner):
    res = api.call("POST", "/api/members", member_body(payment={"amount": 2000, "method": "UPI",
                   "planDescription": "Monthly", "notes": "paid at desk"}), token=owner)[1]
    pid = res["payment"]["id"]
    assert api.call("POST", f"/api/payments/{pid}/refund", {}, token=owner)[0] == 200
    again = api.call("POST", f"/api/payments/{pid}/refund", {}, token=owner)
    assert again[0] == 409
    p = next(x for x in api.call("GET", "/api/payments", token=owner)[1]["payments"] if x["id"] == pid)
    assert p["status"] == "REFUNDED" and "paid at desk" in p["notes"] and "Refunded" in p["notes"]
    assert api.call("GET", "/api/members", token=owner)[1]["members"][0]["ltv"] == 0
    assert api.call("POST", "/api/payments/REC-NOPE/refund", {}, token=owner)[0] == 404


def test_deleting_member_keeps_payment_history(api, owner):
    res = api.call("POST", "/api/members", member_body(), token=owner)[1]
    assert api.call("DELETE", f"/api/members/{res['member']['id']}", token=owner)[0] == 200
    payments = api.call("GET", "/api/payments", token=owner)[1]["payments"]
    assert len(payments) == 1 and payments[0]["memberName"] == "Test Member"


def test_member_and_payment_are_atomic(api, owner):
    api.call("POST", "/api/members", member_body(phone="9000000001"), token=owner)
    status, body, _ = api.call("POST", "/api/members", member_body(phone="9000000001"), token=owner)   # duplicate phone
    assert status == 400 and "already exists" in body["error"]
    assert len(api.call("GET", "/api/payments", token=owner)[1]["payments"]) == 1      # no orphan payment


def test_renewal_rules(api, owner):
    res = api.call("POST", "/api/members", member_body(), token=owner)[1]["member"]
    mid, today = res["id"], date.today()
    pay = {"amount": 1500, "method": "CASH", "planDescription": "Renewal"}
    past = api.call("POST", f"/api/members/{mid}/renew", {"expiryDate": (today - timedelta(days=1)).isoformat(), "payment": pay}, token=owner)
    assert past[0] == 400
    assert api.call("POST", f"/api/members/{mid}/renew", {"payment": pay}, token=owner)[0] == 400    # no expiry given
    new_exp = (today + timedelta(days=60)).isoformat()
    ok = api.call("POST", f"/api/members/{mid}/renew", {"expiryDate": new_exp, "payment": pay}, token=owner)
    assert ok[0] == 200 and ok[1]["member"]["expiryDate"] == new_exp
    assert ok[1]["member"]["renewalsCount"] == 1 and ok[1]["member"]["ltv"] == 3000


def test_update_member_cannot_change_ltv(api, owner):
    mid = api.call("POST", "/api/members", member_body(), token=owner)[1]["member"]["id"]
    res = api.call("PUT", f"/api/members/{mid}", {"ltv": 777777, "renewalsCount": 99, "notes": "hi"}, token=owner)[1]["member"]
    assert res["ltv"] == 1500 and res["renewalsCount"] == 0 and res["notes"] == "hi"


def test_bad_member_ids(api, owner):
    assert api.call("PUT", "/api/members/abc", {}, token=owner)[0] == 400
    assert api.call("DELETE", "/api/members/abc", token=owner)[0] == 400
    assert api.call("DELETE", "/api/members/424242", token=owner)[0] == 404


def test_settings_whitelist_and_types(api, owner):
    assert api.call("PUT", "/api/settings", {"hackerKey": "x"}, token=owner)[0] == 400
    assert api.call("PUT", "/api/settings", {"telegramActive": "false"}, token=owner)[0] == 400
    assert api.call("PUT", "/api/settings", {"autoSyncInterval": "7"}, token=owner)[0] == 400
    assert api.call("PUT", "/api/settings", {"gymName": ""}, token=owner)[0] == 400
    ok = api.call("PUT", "/api/settings", {"gymName": "Iron Gym", "telegramActive": False}, token=owner)
    assert ok[0] == 200 and ok[1]["settings"]["gymName"] == "Iron Gym"


def test_plans_validation(api, owner):
    good = {"id": "p1", "name": "Monthly", "durationMonths": 1, "price": 1500, "features": ["Gym"]}
    assert api.call("PUT", "/api/plans", {"plans": [good]}, token=owner)[0] == 200
    assert api.call("PUT", "/api/plans", {"plans": [{**good, "price": -1}]}, token=owner)[0] == 400
    assert api.call("PUT", "/api/plans", {"plans": [{**good, "price": "abc"}]}, token=owner)[0] == 400
    assert api.call("PUT", "/api/plans", {"plans": [good, good]}, token=owner)[0] == 400       # duplicate id
    assert api.call("PUT", "/api/plans", {"plans": []}, token=owner)[0] == 400
    assert api.call("GET", "/api/plans", token=owner)[1]["plans"][0]["name"] == "Monthly"      # untouched by failures


def test_receipt_notification_cannot_use_forged_payment(api, owner, monkeypatch):
    import notifier
    sent = []
    monkeypatch.setattr(notifier, "send_telegram_message", lambda t: (sent.append(t) or (True, "ok")))
    r = api.call("POST", "/api/notifications/send",
                 {"type": "receipt", "payment": {"id": "FAKE", "amount": 99999, "memberName": "Forged"}}, token=owner)
    assert r[0] == 404 and not sent


def test_telegram_token_never_leaks_in_errors(monkeypatch):
    import requests
    import notifier
    monkeypatch.setattr(config, "BOT_TOKEN", "123456:SECRET-TOKEN")
    monkeypatch.setattr(config, "CHAT_ID", "1")
    def boom(*a, **k):
        raise requests.ConnectionError("failed for url https://api.telegram.org/bot123456:SECRET-TOKEN/sendMessage")
    monkeypatch.setattr(requests, "post", boom)
    ok, detail = notifier.send_telegram_message("hi")
    assert not ok and "SECRET-TOKEN" not in detail


def test_like_wildcards_are_literal():
    from models import Member
    for name, phone in (("Alice 100%", "9000000011"), ("Bob", "9000000012")):
        db.add_member(Member.from_raw(name=name, join="2026-01-01", expiry="2027-01-01", dob="1990-01-01",
                                      sex="Male", phone=phone, email=""))
    assert [m.name for m in db.search_members("%")] == ["Alice 100%"]
    assert db.search_members("_ob") == []


OLD_SCHEMA = """
CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, date_of_join TEXT NOT NULL,
  date_of_expiry TEXT NOT NULL, date_of_birth TEXT NOT NULL, sex TEXT NOT NULL, phone TEXT NOT NULL UNIQUE,
  email TEXT, plan TEXT DEFAULT 'Monthly Basic', address TEXT DEFAULT '', rfid_tag TEXT DEFAULT '',
  is_vip INTEGER DEFAULT 0, ltv INTEGER DEFAULT 0, renewals_count INTEGER DEFAULT 0, last_check_in TEXT DEFAULT '',
  check_in_streak TEXT DEFAULT 'Active', notes TEXT DEFAULT '', avatar_url TEXT DEFAULT '');
CREATE TABLE payments (id TEXT PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  member_name TEXT NOT NULL, member_phone TEXT NOT NULL, plan_description TEXT NOT NULL, amount INTEGER NOT NULL,
  date TEXT NOT NULL, time TEXT NOT NULL, method TEXT NOT NULL, sub_method_details TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'COMPLETED', notes TEXT DEFAULT '');
INSERT INTO members (name,date_of_join,date_of_expiry,date_of_birth,sex,phone,ltv) VALUES
  ('Old One','2026-01-01','2027-01-01','1990-01-01','Male','9111111111',1500);
INSERT INTO payments VALUES ('REC-2026-884',1,'Old One','9111111111','Monthly',1500,'2026-02-01','10:00 AM','UPI','','COMPLETED','n');
"""


def test_migrates_old_database_without_losing_data(tmp_path, monkeypatch):
    """Databases created by the original version have the ON DELETE CASCADE foreign key."""
    target = tmp_path / "old.db"
    conn = sqlite3.connect(target); conn.executescript(OLD_SCHEMA); conn.commit(); conn.close()
    monkeypatch.setattr(config, "DB_PATH", str(target))
    assert sqlite3.connect(target).execute("PRAGMA foreign_key_list(payments)").fetchall()
    db.init_db()
    after = sqlite3.connect(target)
    assert after.execute("PRAGMA foreign_key_list(payments)").fetchall() == []
    assert after.execute("SELECT id, amount FROM payments").fetchall() == [("REC-2026-884", 1500)]
    assert after.execute("SELECT COUNT(*) FROM members").fetchone()[0] == 1
    assert list(tmp_path.glob("old.db.pre-migration-*.bak")), "a safety backup must be written"
    # the old cascade is really gone: deleting the member keeps the payment
    db.delete_member(1)
    assert sqlite3.connect(target).execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 1
    db.init_db()                                               # idempotent
    assert after.execute("PRAGMA integrity_check").fetchone()[0] == "ok"


def test_fresh_install_contains_no_sample_data(api, owner):
    """A new database must be completely empty: no demo plans, members, payments or brand."""
    boot = api.call("GET", "/api/bootstrap", token=owner)[1]
    assert boot["members"] == [] and boot["payments"] == [] and boot["plans"] == []
    assert boot["notifications"] == []
    s = boot["settings"]
    assert s["gstin"] == "" and s["upiId"] == "" and s["turnstileIp"] == "" and s["branch"] == ""
    assert "ironcore" not in s["gymName"].lower()


def test_new_member_must_have_a_plan(api, owner):
    body = member_body()
    body.pop("plan")
    status, resp, _ = api.call("POST", "/api/members", body, token=owner)
    assert status == 400 and "plan" in resp["error"].lower()
