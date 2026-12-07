"""SQLite access layer: schema creation, CRUD, search, payments, plans, settings, notification log."""
import json
import logging
import re
import shutil
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

import config
from models import Member, ValidationError, validate_text

log = logging.getLogger(__name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS members (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    date_of_join    TEXT NOT NULL,
    date_of_expiry  TEXT NOT NULL,
    date_of_birth   TEXT NOT NULL,
    sex             TEXT NOT NULL CHECK (sex IN ('Male','Female','Other')),
    phone           TEXT NOT NULL UNIQUE,
    email           TEXT,
    plan            TEXT DEFAULT '',
    address         TEXT DEFAULT '',
    rfid_tag        TEXT DEFAULT '',
    is_vip          INTEGER DEFAULT 0,
    ltv             INTEGER DEFAULT 0,
    renewals_count  INTEGER DEFAULT 0,
    last_check_in   TEXT DEFAULT '',
    check_in_streak TEXT DEFAULT 'Active',
    notes           TEXT DEFAULT '',
    avatar_url      TEXT DEFAULT '',
    CHECK (date_of_expiry > date_of_join)
);
-- One row per (member, threshold, expiry date) => no duplicate reminders.
-- Including expiry_date means a renewed membership gets fresh reminders.
CREATE TABLE IF NOT EXISTS notification_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    days_before INTEGER NOT NULL,
    expiry_date TEXT NOT NULL,
    sent_at     TEXT NOT NULL,
    UNIQUE (member_id, days_before, expiry_date)
);

CREATE TABLE IF NOT EXISTS membership_plans (
    id                 TEXT PRIMARY KEY,
    name               TEXT NOT NULL,
    duration_months    INTEGER NOT NULL,
    price              INTEGER NOT NULL,
    popular_badge      TEXT,
    features           TEXT NOT NULL DEFAULT '[]',
    active_subscribers INTEGER NOT NULL DEFAULT 0
);

-- member_id is deliberately NOT a foreign key: the ledger must survive the
-- deletion of a member (the name/phone are snapshotted on every row).
CREATE TABLE IF NOT EXISTS payments (
    id                 TEXT PRIMARY KEY,
    member_id          INTEGER NOT NULL,
    member_name        TEXT NOT NULL,
    member_phone       TEXT NOT NULL,
    plan_description   TEXT NOT NULL,
    amount             INTEGER NOT NULL,
    date               TEXT NOT NULL,
    time               TEXT NOT NULL,
    method             TEXT NOT NULL,
    sub_method_details TEXT DEFAULT '',
    status             TEXT NOT NULL DEFAULT 'COMPLETED',
    notes              TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- Login credentials live in their OWN table (never in app_settings, which the
-- UI can read and write). Only salted password hashes are stored.
CREATE TABLE IF NOT EXISTS auth_credentials (
    role          TEXT PRIMARY KEY CHECK (role IN ('owner','employee')),
    password_hash TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

-- Only a SHA-256 of the session token is stored, so a copy of the database
-- cannot be used to impersonate a logged-in user.
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    role       TEXT NOT NULL CHECK (role IN ('owner','employee')),
    created_at REAL NOT NULL,
    last_seen  REAL NOT NULL
);
"""

INDEXES = """
CREATE INDEX IF NOT EXISTS idx_members_expiry   ON members(date_of_expiry);
CREATE INDEX IF NOT EXISTS idx_payments_member  ON payments(member_id);
CREATE INDEX IF NOT EXISTS idx_payments_date    ON payments(date);
CREATE INDEX IF NOT EXISTS idx_sessions_seen    ON sessions(last_seen);
"""

EXTRA_MEMBER_COLUMNS = (
    ("plan", "TEXT DEFAULT ''"),
    ("address", "TEXT DEFAULT ''"),
    ("rfid_tag", "TEXT DEFAULT ''"),
    ("is_vip", "INTEGER DEFAULT 0"),
    ("ltv", "INTEGER DEFAULT 0"),
    ("renewals_count", "INTEGER DEFAULT 0"),
    ("last_check_in", "TEXT DEFAULT ''"),
    ("check_in_streak", "TEXT DEFAULT 'Active'"),
    ("notes", "TEXT DEFAULT ''"),
    ("avatar_url", "TEXT DEFAULT ''"),
)

DEFAULT_SETTINGS = {
    "gymName": "My Gym",
    "branch": "",
    "gstin": "",          # leave empty unless the gym is GST-registered: receipts print GST only when set
    "upiId": "",
    "turnstileIp": "",
    "autoSyncInterval": "15",
    "telegramActive": True,
    "turnstileStrictLock": True,
}


class DatabaseError(Exception):
    """Friendly error for the UI layer."""


@contextmanager
def get_conn(immediate: bool = False):
    """One connection per call. The web server is multi-threaded and a
    background scheduler also writes, so wait for locks instead of failing
    with 'database is locked'.

    immediate=True takes the write lock up front (BEGIN IMMEDIATE). Use it for
    read-then-write sequences such as allocating the next receipt number."""
    conn = sqlite3.connect(config.DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 15000")
    try:
        if immediate:
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create tables and apply safe column migrations (safe to call every time)."""
    with get_conn() as conn:
        conn.execute("PRAGMA journal_mode = WAL")        # readers don't block the writer
        conn.executescript(SCHEMA)
        _migrate_payments_drop_fk(conn)
        conn.executescript(INDEXES)
        existing_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(members)").fetchall()
        }
        for col_name, col_def in EXTRA_MEMBER_COLUMNS:
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE members ADD COLUMN {col_name} {col_def}")

        settings_count = conn.execute("SELECT COUNT(*) FROM app_settings").fetchone()[0]
        if settings_count == 0:
            for k, v in DEFAULT_SETTINGS.items():
                conn.execute(
                    "INSERT INTO app_settings (key, value) VALUES (?, ?)",
                    (k, json.dumps(v)),
                )


def _migrate_payments_drop_fk(conn: sqlite3.Connection) -> None:
    """Older databases have payments.member_id REFERENCES members ON DELETE
    CASCADE, which silently erased a member's whole payment history when the
    member was deleted. Rebuild the table without the foreign key."""
    if not conn.execute("PRAGMA foreign_key_list(payments)").fetchall():
        return
    log.warning("Migrating payments table: removing ON DELETE CASCADE foreign key.")
    try:                                   # safety copy before touching money data
        conn.commit()
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        shutil.copy2(config.DB_PATH, f"{config.DB_PATH}.pre-migration-{stamp}.bak")
    except OSError as exc:
        log.warning("Could not write pre-migration backup: %s", exc)
    conn.execute("PRAGMA foreign_keys = OFF")
    conn.executescript(
        """
        BEGIN;
        CREATE TABLE payments_new (
            id TEXT PRIMARY KEY, member_id INTEGER NOT NULL,
            member_name TEXT NOT NULL, member_phone TEXT NOT NULL,
            plan_description TEXT NOT NULL, amount INTEGER NOT NULL,
            date TEXT NOT NULL, time TEXT NOT NULL, method TEXT NOT NULL,
            sub_method_details TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'COMPLETED',
            notes TEXT DEFAULT ''
        );
        INSERT INTO payments_new SELECT id, member_id, member_name, member_phone,
            plan_description, amount, date, time, method, sub_method_details, status, notes
            FROM payments;
        DROP TABLE payments;
        ALTER TABLE payments_new RENAME TO payments;
        COMMIT;
        """
    )
    conn.execute("PRAGMA foreign_keys = ON")


def _values(m: Member):
    return (
        m.name,
        m.date_of_join.isoformat(),
        m.date_of_expiry.isoformat(),
        m.date_of_birth.isoformat(),
        m.sex,
        m.phone,
        m.email,
        m.plan,
        m.address,
        m.rfid_tag,
        1 if m.is_vip else 0,
        int(m.ltv or 0),
        int(m.renewals_count or 0),
        m.last_check_in,
        m.check_in_streak,
        m.notes,
        m.avatar_url,
    )


def add_member(m: Member) -> int:
    try:
        with get_conn() as conn:
            cur = conn.execute(
                "INSERT INTO members (name, date_of_join, date_of_expiry, "
                "date_of_birth, sex, phone, email, plan, address, rfid_tag, "
                "is_vip, ltv, renewals_count, last_check_in, check_in_streak, "
                "notes, avatar_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                _values(m),
            )
            return cur.lastrowid
    except sqlite3.IntegrityError:
        raise DatabaseError("A member with this phone number already exists.")


def get_member(member_id: int) -> Optional[Member]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM members WHERE id=?", (member_id,)).fetchone()
    return Member.from_row(row) if row else None


def get_all_members() -> List[Member]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM members ORDER BY id DESC").fetchall()
    return [Member.from_row(r) for r in rows]


def search_members(term: str) -> List[Member]:
    # Escape LIKE wildcards so searching for "%" or "_" matches literally.
    escaped = term.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    like = f"%{escaped}%"
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM members WHERE name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' ORDER BY name",
            (like, like),
        ).fetchall()
    return [Member.from_row(r) for r in rows]


def update_member(m: Member) -> None:
    try:
        with get_conn() as conn:
            cur = conn.execute(
                "UPDATE members SET name=?, date_of_join=?, date_of_expiry=?, "
                "date_of_birth=?, sex=?, phone=?, email=?, plan=?, address=?, "
                "rfid_tag=?, is_vip=?, ltv=?, renewals_count=?, last_check_in=?, "
                "check_in_streak=?, notes=?, avatar_url=? WHERE id=?",
                _values(m) + (m.id,),
            )
            if cur.rowcount == 0:
                raise DatabaseError(f"No member with ID {m.id}.")
    except sqlite3.IntegrityError:
        raise DatabaseError("Another member already uses this phone number.")


def delete_member(member_id: int) -> bool:
    with get_conn() as conn:
        return conn.execute("DELETE FROM members WHERE id=?", (member_id,)).rowcount > 0


# ---------- notification helpers ----------
def members_expiring_on(target: date) -> List[Member]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM members WHERE date_of_expiry=?",
            (target.isoformat(),),
        ).fetchall()
    return [Member.from_row(r) for r in rows]


def was_notified(member: Member, days_before: int) -> bool:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT 1 FROM notification_log WHERE member_id=? AND days_before=? "
            "AND expiry_date=?",
            (member.id, days_before, member.date_of_expiry.isoformat()),
        ).fetchone()
    return row is not None


def log_notification(member: Member, days_before: int) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO notification_log "
            "(member_id, days_before, expiry_date, sent_at) VALUES (?,?,?,?)",
            (
                member.id,
                days_before,
                member.date_of_expiry.isoformat(),
                datetime.now().isoformat(timespec="seconds"),
            ),
        )


def get_recent_notifications(limit: int = 20) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT nl.id, nl.member_id, nl.days_before, nl.expiry_date, nl.sent_at, "
            "m.name AS member_name, m.phone AS member_phone "
            "FROM notification_log nl "
            "JOIN members m ON m.id = nl.member_id "
            "ORDER BY nl.id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


# ---------- plans ----------
def get_plans() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM membership_plans ORDER BY duration_months DESC").fetchall()
    result = []
    for r in rows:
        item = {
            "id": r["id"],
            "name": r["name"],
            "durationMonths": r["duration_months"],
            "price": r["price"],
            "features": json.loads(r["features"] or "[]"),
            "activeSubscribers": r["active_subscribers"],
        }
        if r["popular_badge"]:
            item["popularBadge"] = r["popular_badge"]
        result.append(item)
    return result


def save_plans(plans: List[Dict[str, Any]]) -> None:
    """Replace all plans. `plans` must already be validated (models.validate_plans)."""
    with get_conn() as conn:
        conn.execute("DELETE FROM membership_plans")
        for p in plans:
            conn.execute(
                "INSERT INTO membership_plans "
                "(id, name, duration_months, price, popular_badge, features, active_subscribers) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (p["id"], p["name"], p["durationMonths"], p["price"],
                 p.get("popularBadge"), json.dumps(p.get("features") or []),
                 p.get("activeSubscribers") or 0),
            )


# ---------- payments & atomic money flows ----------
def _next_receipt_id(conn: sqlite3.Connection) -> str:
    """REC-<year>-<n>. Allocated server-side inside a write transaction, so two
    desks can never produce the same number (the old client-side random
    3-digit ids collided and crashed with a 500)."""
    prefix = f"REC-{date.today().year}-"
    top = 0
    for (rid,) in conn.execute("SELECT id FROM payments WHERE id LIKE ?", (prefix + "%",)):
        tail = rid[len(prefix):]
        if tail.isdigit():
            top = max(top, int(tail))
    return f"{prefix}{top + 1:04d}"


def _insert_payment(conn: sqlite3.Connection, member: Member, clean: Dict[str, Any]) -> Dict[str, Any]:
    """Insert a COMPLETED payment and add it to the member's lifetime value.
    Runs inside the caller's transaction."""
    now = datetime.now()
    payment = {
        "id": _next_receipt_id(conn),
        "memberId": str(member.id),
        "memberName": member.name,
        "memberPhone": member.phone,
        "planDescription": clean["plan_description"],
        "amount": clean["amount"],
        "date": now.date().isoformat(),
        "time": now.strftime("%I:%M %p"),
        "method": clean["method"],
        "subMethodDetails": clean["sub_method_details"],
        "status": "COMPLETED",
        "notes": clean["notes"],
    }
    conn.execute(
        "INSERT INTO payments (id, member_id, member_name, member_phone, plan_description, "
        "amount, date, time, method, sub_method_details, status, notes) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        (payment["id"], member.id, payment["memberName"], payment["memberPhone"],
         payment["planDescription"], payment["amount"], payment["date"], payment["time"],
         payment["method"], payment["subMethodDetails"], payment["status"], payment["notes"]),
    )
    conn.execute("UPDATE members SET ltv = COALESCE(ltv, 0) + ? WHERE id = ?",
                 (payment["amount"], member.id))
    return payment


def create_member_with_payment(
    member: Member, clean_payment: Optional[Dict[str, Any]]
) -> Tuple[Member, Optional[Dict[str, Any]]]:
    """Enrol a member and (optionally) their first payment in ONE transaction:
    either both are saved or neither is."""
    try:
        with get_conn(immediate=True) as conn:
            cur = conn.execute(
                "INSERT INTO members (name, date_of_join, date_of_expiry, "
                "date_of_birth, sex, phone, email, plan, address, rfid_tag, "
                "is_vip, ltv, renewals_count, last_check_in, check_in_streak, "
                "notes, avatar_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                _values(member),
            )
            member.id = cur.lastrowid
            payment = None
            if clean_payment and clean_payment["amount"] > 0:
                payment = _insert_payment(conn, member, clean_payment)
            row = conn.execute("SELECT * FROM members WHERE id=?", (member.id,)).fetchone()
            return Member.from_row(row), payment
    except sqlite3.IntegrityError:
        raise DatabaseError("A member with this phone number already exists.")


def renew_member_with_payment(
    member_id: int, plan: str, new_expiry: date, clean_payment: Optional[Dict[str, Any]]
) -> Tuple[Member, Optional[Dict[str, Any]]]:
    """Extend a membership and record its payment atomically."""
    with get_conn(immediate=True) as conn:
        row = conn.execute("SELECT * FROM members WHERE id=?", (member_id,)).fetchone()
        if not row:
            raise DatabaseError(f"No member with ID {member_id}.")
        member = Member.from_row(row)
        if new_expiry <= date.today():
            raise DatabaseError("The new expiry date must be in the future.")
        if new_expiry <= member.date_of_join:
            raise DatabaseError("The new expiry date must be after the join date.")
        conn.execute(
            "UPDATE members SET date_of_expiry=?, plan=?, renewals_count=COALESCE(renewals_count,0)+1, "
            "last_check_in='Renewal Processed', check_in_streak='Active' WHERE id=?",
            (new_expiry.isoformat(), plan, member_id),
        )
        payment = None
        if clean_payment and clean_payment["amount"] > 0:
            payment = _insert_payment(conn, member, clean_payment)
        updated = Member.from_row(conn.execute("SELECT * FROM members WHERE id=?", (member_id,)).fetchone())
        return updated, payment


def record_payment(member_id: int, clean_payment: Dict[str, Any]) -> Tuple[Member, Dict[str, Any]]:
    """Record a stand-alone payment against an existing member."""
    if clean_payment["amount"] <= 0:
        raise DatabaseError("Amount must be greater than 0.")
    with get_conn(immediate=True) as conn:
        row = conn.execute("SELECT * FROM members WHERE id=?", (member_id,)).fetchone()
        if not row:
            raise DatabaseError(f"No member with ID {member_id}.")
        payment = _insert_payment(conn, Member.from_row(row), clean_payment)
        updated = Member.from_row(conn.execute("SELECT * FROM members WHERE id=?", (member_id,)).fetchone())
        return updated, payment


def get_payments() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM payments ORDER BY date DESC, rowid DESC").fetchall()
    return [
        {
            "id": r["id"],
            "memberId": str(r["member_id"]),
            "memberName": r["member_name"],
            "memberPhone": r["member_phone"],
            "planDescription": r["plan_description"],
            "amount": r["amount"],
            "date": r["date"],
            "time": r["time"],
            "method": r["method"],
            "subMethodDetails": r["sub_method_details"],
            "status": r["status"],
            "notes": r["notes"],
        }
        for r in rows
    ]


def get_payment(payment_id: str) -> Optional[Dict[str, Any]]:
    return next((p for p in get_payments() if p["id"] == payment_id), None)


def refund_payment(payment_id: str) -> str:
    """Refund a COMPLETED payment and take it back out of the member's lifetime
    value. Returns 'ok', 'not_found' or 'not_refundable' (already refunded).
    The original note is kept; the refund is appended to it."""
    with get_conn(immediate=True) as conn:
        row = conn.execute("SELECT * FROM payments WHERE id=?", (payment_id,)).fetchone()
        if not row:
            return "not_found"
        if row["status"] != "COMPLETED":
            return "not_refundable"
        stamp = f"Refunded {date.today().isoformat()}"
        notes = f"{row['notes']} | {stamp}" if row["notes"] else stamp
        conn.execute("UPDATE payments SET status='REFUNDED', notes=? WHERE id=?", (notes, payment_id))
        conn.execute("UPDATE members SET ltv = MAX(COALESCE(ltv,0) - ?, 0) WHERE id=?",
                     (row["amount"], row["member_id"]))
        return "ok"


# ---------- settings ----------
# Whitelist + types. Anything else sent by a client is rejected, so the
# settings table can't be used as a general-purpose key/value dumping ground.
SETTING_TEXT_LIMITS = {
    "gymName": 100, "branch": 100, "gstin": 20, "upiId": 100, "turnstileIp": 100,
}
SETTING_BOOLS = ("telegramActive", "turnstileStrictLock")
SYNC_INTERVALS = ("5", "15", "30", "60")


def get_settings() -> Dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
    settings = dict(DEFAULT_SETTINGS)
    for r in rows:
        if r["key"] not in DEFAULT_SETTINGS:
            continue
        try:
            settings[r["key"]] = json.loads(r["value"])
        except Exception:
            settings[r["key"]] = r["value"]
    return settings


def save_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(updates, dict):
        raise DatabaseError("Settings must be a JSON object.")
    clean: Dict[str, Any] = {}
    try:
        for key, value in updates.items():
            if key in SETTING_TEXT_LIMITS:
                clean[key] = validate_text(value, key, SETTING_TEXT_LIMITS[key])
            elif key in SETTING_BOOLS:
                if not isinstance(value, bool):
                    raise ValidationError(f"{key} must be true or false.")
                clean[key] = value
            elif key == "autoSyncInterval":
                if str(value) not in SYNC_INTERVALS:
                    raise ValidationError(f"autoSyncInterval must be one of {', '.join(SYNC_INTERVALS)}.")
                clean[key] = str(value)
            else:
                raise ValidationError(f"Unknown setting: {key}.")
    except ValidationError as exc:
        raise DatabaseError(str(exc))
    if clean.get("gymName") == "":
        raise DatabaseError("Club name cannot be empty.")
    with get_conn() as conn:
        for k, v in clean.items():
            conn.execute(
                "INSERT INTO app_settings (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (k, json.dumps(v)),
            )
    return get_settings()


# ---------- auth storage (logic lives in auth.py) ----------
def get_password_hash(role: str) -> Optional[str]:
    with get_conn() as conn:
        row = conn.execute("SELECT password_hash FROM auth_credentials WHERE role=?", (role,)).fetchone()
    return row["password_hash"] if row else None


def set_password_hash(role: str, password_hash: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO auth_credentials (role, password_hash, updated_at) VALUES (?,?,?) "
            "ON CONFLICT(role) DO UPDATE SET password_hash=excluded.password_hash, updated_at=excluded.updated_at",
            (role, password_hash, datetime.now().isoformat(timespec="seconds")),
        )


def insert_session(token_hash: str, role: str, now: float) -> None:
    with get_conn() as conn:
        conn.execute("INSERT INTO sessions (token_hash, role, created_at, last_seen) VALUES (?,?,?,?)",
                     (token_hash, role, now, now))


def get_session_row(token_hash: str):
    with get_conn() as conn:
        return conn.execute("SELECT * FROM sessions WHERE token_hash=?", (token_hash,)).fetchone()


def touch_session(token_hash: str, now: float) -> None:
    with get_conn() as conn:
        conn.execute("UPDATE sessions SET last_seen=? WHERE token_hash=?", (now, token_hash))


def delete_session(token_hash: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE token_hash=?", (token_hash,))


def delete_role_sessions(role: str, except_token_hash: Optional[str] = None) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE role=? AND token_hash IS NOT ?", (role, except_token_hash))


def purge_expired_sessions(idle_cutoff: float, absolute_cutoff: float) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE last_seen < ? OR created_at < ?",
                     (idle_cutoff, absolute_cutoff))
