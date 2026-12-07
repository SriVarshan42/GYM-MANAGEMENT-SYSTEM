# Gym Membership Manager: Project Handoff Report

**Purpose of this document:** a complete, self-contained description of a working Python project (requirements, design, current state, operating procedure, known weaknesses, and full source code) so another AI assistant or developer can review it, find bugs, and suggest or implement improvements without needing anything else.

**Date:** 16 Oct 2026 | **Platform in use:** Windows, Python 3.14.7, venv | **Status:** working end to end (CLI, SQLite, Telegram reminders, Windows scheduled task)

---

## 1. Original requirements (from the owner)

1. **Member model:** Name (required), Date of Join (required), Date of Expiry (required, must be after join), Date of Birth (required), Sex (Male/Female/Other), Age (auto-calculated from DOB), Phone (validated, required), Email (validated, optional).
2. **Database:** SQLite, schema auto-created on first run; CRUD plus search by name or phone.
3. **Interface:** simple CLI menu with clean tabular output.
4. **Expiry notifications:** check for memberships expiring in exactly **30, 7, 5 and 1 days**; send a message with the member's full details (name, phone, email, join date, expiry date, age, sex) via the **Telegram Bot API** (BOT_TOKEN and CHAT_ID from `.env`); messaging must be **pluggable** (WhatsApp/email later); scheduled daily; **no duplicate notifications** per member and threshold (logged in DB).
5. **Deliverables:** folder structure, requirements.txt, .env.example, commented modular code (database, models, notifier, scheduler, main), setup/run instructions, Telegram bot instructions.
6. **Quality:** input validation, error handling, beginner-readable but production-minded, no paid services.

## 2. Architecture

```
gym_manager/
├── main.py          CLI menu and table rendering; prompts with re-ask on invalid input
├── models.py        Member dataclass, field validators, age calculation (no DB code)
├── database.py      sqlite3 access layer: schema, CRUD, search, notification log
├── notifier.py      BaseNotifier (ABC), TelegramNotifier, message formatting, get_notifiers()
├── scheduler.py     run_expiry_check() + APScheduler daemon + --once mode for cron/Task Scheduler
├── config.py        loads .env (python-dotenv); REMINDER_DAYS = (30, 7, 5, 1)
├── requirements.txt python-dotenv, requests, APScheduler>=3.10,<4
├── .env.example     BOT_TOKEN, CHAT_ID, DB_PATH, NOTIFY_HOUR, NOTIFY_MINUTE
└── gym.db           created automatically at first run (not shipped)
```

**Dependency direction:** `main` → `database`, `models`, `scheduler`, `notifier`; `scheduler` → `database`, `notifier`, `config`; `database` → `models`, `config`; `notifier` → `config`, `models`. No circular imports.

## 3. Data model and schema

- Dates are stored as ISO `YYYY-MM-DD` TEXT. **Age is never stored**; it is a computed property (`calculate_age(dob)`), so it cannot go stale.
- `members`: `id` PK autoincrement; `name`, `date_of_join`, `date_of_expiry`, `date_of_birth`, `sex` (CHECK in Male/Female/Other), `phone` **UNIQUE**, `email` nullable; table CHECK `date_of_expiry > date_of_join`.
- `notification_log`: `member_id` FK → members (ON DELETE CASCADE, `PRAGMA foreign_keys=ON` per connection), `days_before`, `expiry_date`, `sent_at`; **UNIQUE(member_id, days_before, expiry_date)**. Including `expiry_date` means that when a membership is renewed (new expiry date), reminders fire again for the new term.

**Validation rules:** name ≥ 2 chars; dates strictly `YYYY-MM-DD`; DOB must be in the past; expiry > join; sex matched case-insensitively and normalised; phone has spaces, dashes and brackets stripped and must match `^\+?\d{7,15}$`; email optional, must match `^[^@\s]+@[^@\s]+\.[^@\s]+$`, stored lowercase. Validation is enforced in Python and again by DB constraints.

## 4. Notification logic

1. `run_expiry_check(today=None, force=False)` loops over `REMINDER_DAYS`; for each, finds members whose `date_of_expiry == today + N days`.
2. Unless `force=True`, skips a member if `was_notified(member, N)` is true.
3. Formats a plain-text message (name, phone, email, joined, expires, age, sex, days remaining) and calls `send()` on every configured notifier.
4. If **at least one** channel succeeds, `log_notification()` records it (INSERT OR IGNORE). Failed sends are not logged, so they can retry on a later run the same day.
5. `force=True` is used **only by menu option 7** ("Run expiry check now") so the owner can resend on demand. Automatic runs use `force=False`.
6. `notifier.py`: `BaseNotifier` (abstract `is_configured()` and `send(text) -> bool`, which must never raise). `TelegramNotifier` POSTs JSON to `https://api.telegram.org/bot<TOKEN>/sendMessage` with a 10 s timeout and catches `requests.RequestException`. `get_notifiers()` returns only configured channels. To add WhatsApp (Twilio/CallMeBot) or SMTP email: subclass and add to that list.

## 5. How it is actually deployed and run (current state)

- Virtualenv at `D:\PROJECTS\gym_manager\venv`; packages installed: APScheduler 3.11.3, python-dotenv 1.2.4, requests 2.34.2 (+ certifi, urllib3, tzlocal, etc.).
- Interactive use: `python main.py`.
- Automatic daily check: **Windows Task Scheduler** task `GymReminders`, daily 09:00, command `cmd /c cd /d D:\PROJECTS\gym_manager && venv\Scripts\python.exe scheduler.py --once`. Verified: `Last Result: 0`.
- Alternative (not in use): `python scheduler.py` runs an APScheduler BlockingScheduler daemon (checks at startup, then daily at NOTIFY_HOUR:NOTIFY_MINUTE).
- Telegram bot created via @BotFather; the owner's chat ID was obtained via `getUpdates`. A token was accidentally exposed during setup and was **revoked and replaced**. Secrets live only in `.env`.

## 6. Test evidence

- Automated smoke test (fake notifier): members at 30/7/5/1/10 days → exactly 4 reminders sent, a second run sent 0, bad date order rejected, age computed correctly (36 for DOB 1990-05-20 in the test year).
- Manual end-to-end on Windows: added a member (Rahul Kumar, expiry exactly 7 days out), viewed and searched them, received the Telegram message, confirmed menu option 7 resends every time after the `force` change, ran the scheduled task manually with exit code 0.

## 7. Change history during the session

1. Initial build and delivery of all modules.
2. **Change request:** "it has to send the message every time we click the report." → added `force` parameter to `run_expiry_check`; menu option 7 passes `force=True`; scheduler/daemon keep dedup behaviour.
3. Troubleshooting notes: one pasted edit produced an `IndentationError`, and a later `TypeError: unexpected keyword argument 'force'` came from the edited file not being saved. Both were user-environment issues, not logic bugs.

## 8. Known limitations and review targets (please look at these)

| # | Area | Issue / question |
|---|------|------------------|
| 1 | Missed runs | Thresholds are **exact-day**. If the PC is off at 09:00 the reminder for that day is lost. Suggest: catch-up logic (e.g. "send the latest not-yet-sent threshold ≤ N days") or "run missed task ASAP" setting. |
| 2 | Dedup vs manual | `force=True` still writes to `notification_log` (ignored if present). Confirm the semantics are acceptable. |
| 3 | Concurrency | If both the daemon and Task Scheduler run, two processes could race between `was_notified` and `log_notification`. UNIQUE prevents duplicate log rows but not a duplicate send. Consider insert-first-then-send. |
| 4 | Time zones | Uses local `date.today()`; no TZ handling. |
| 5 | Message channel | Plain text only; single recipient (the owner), not the member. No retries/backoff beyond "retry on next run". |
| 6 | Data | Phone must be unique (design choice); no soft delete, no audit trail, no backups, no CSV import/export. |
| 7 | Renewals | Done by editing the expiry date manually (menu 5); no dedicated "renew" action or payment history. |
| 8 | Security | Token in plaintext `.env`; no DB encryption; no CLI authentication. |
| 9 | Testing | No unit-test suite (only an ad-hoc smoke script). Suggest pytest for models, DB, and scheduler with a fake notifier. |
| 10 | UX | CLI only, no pagination for large member lists; "already expired" members are not flagged. |
| 11 | Packaging | `requirements.txt` is unpinned apart from `APScheduler<4`; consider a lockfile. |
| 12 | Logging | Console logging only; Task Scheduler runs are invisible (no log file). Suggest a rotating file handler. |

## 9. Suggested prompts for the reviewing assistant

1. "Review the code below for bugs, race conditions and edge cases (leap-year birthdays, month-end dates, DST) and propose fixes as diffs."
2. "Implement catch-up reminders so a missed day does not skip a threshold, without sending duplicates."
3. "Add a pytest suite covering models, database and run_expiry_check (use a temp DB and a fake notifier)."
4. "Add file logging, a CSV export, an 'expiring soon' / 'expired' menu option, and a Renew action."
5. "Add an EmailNotifier (smtplib, Gmail app password) behind the existing BaseNotifier interface."

**Constraints to keep:** free services only, SQLite, beginner-readable code, Windows-friendly, existing module boundaries.

---

## 10. Full source code (current, as deployed)

### `config.py`

```python
"""Central configuration: loads values from the .env file once."""
import os
from dotenv import load_dotenv

load_dotenv()

DB_PATH = os.getenv("DB_PATH", "gym.db")
BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
CHAT_ID = os.getenv("CHAT_ID", "").strip()
NOTIFY_HOUR = int(os.getenv("NOTIFY_HOUR", "9"))
NOTIFY_MINUTE = int(os.getenv("NOTIFY_MINUTE", "0"))

# Days before expiry at which a reminder is sent.
REMINDER_DAYS = (30, 7, 5, 1)

```

### `models.py`

```python
"""Member model + all input validation (no database code here)."""
import re
from dataclasses import dataclass
from datetime import date, datetime
from typing import Optional

SEX_OPTIONS = ("Male", "Female", "Other")
PHONE_RE = re.compile(r"^\+?\d{7,15}$")           # 7-15 digits, optional leading +
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class ValidationError(ValueError):
    """Raised when user input is invalid."""


# ---------- field validators: each returns the cleaned value ----------
def validate_name(value) -> str:
    value = (value or "").strip()
    if len(value) < 2:
        raise ValidationError("Name is required (at least 2 characters).")
    return value


def validate_date(value, field="Date") -> date:
    if isinstance(value, date):
        return value
    try:
        return datetime.strptime(str(value).strip(), "%Y-%m-%d").date()
    except ValueError:
        raise ValidationError(f"{field} must be a valid date in YYYY-MM-DD format.")


def validate_dob(value) -> date:
    dob = validate_date(value, "Date of Birth")
    if dob >= date.today():
        raise ValidationError("Date of Birth must be in the past.")
    return dob


def validate_sex(value) -> str:
    for option in SEX_OPTIONS:
        if str(value).strip().lower() == option.lower():
            return option
    raise ValidationError(f"Sex must be one of: {', '.join(SEX_OPTIONS)}.")


def validate_phone(value) -> str:
    cleaned = re.sub(r"[\s\-()]", "", str(value or ""))
    if not PHONE_RE.match(cleaned):
        raise ValidationError("Phone must be 7-15 digits, optional leading '+'.")
    return cleaned


def validate_email(value) -> Optional[str]:
    value = (value or "").strip()
    if not value:
        return None                                # email is optional
    if not EMAIL_RE.match(value):
        raise ValidationError("Email format is invalid.")
    return value.lower()


def check_date_order(join: date, expiry: date) -> None:
    if expiry <= join:
        raise ValidationError("Date of Expiry must be after Date of Join.")


def calculate_age(dob: date, today: Optional[date] = None) -> int:
    today = today or date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


@dataclass
class Member:
    name: str
    date_of_join: date
    date_of_expiry: date
    date_of_birth: date
    sex: str
    phone: str
    email: Optional[str] = None
    id: Optional[int] = None

    @property
    def age(self) -> int:
        """Age is never stored; it is always derived from Date of Birth."""
        return calculate_age(self.date_of_birth)

    @classmethod
    def from_raw(cls, name, join, expiry, dob, sex, phone, email=None, id=None):
        """Validate raw (string) input and build a Member."""
        join_d = validate_date(join, "Date of Join")
        expiry_d = validate_date(expiry, "Date of Expiry")
        check_date_order(join_d, expiry_d)
        return cls(validate_name(name), join_d, expiry_d, validate_dob(dob),
                   validate_sex(sex), validate_phone(phone),
                   validate_email(email), id)

    @classmethod
    def from_row(cls, row):
        return cls(row["name"], date.fromisoformat(row["date_of_join"]),
                   date.fromisoformat(row["date_of_expiry"]),
                   date.fromisoformat(row["date_of_birth"]), row["sex"],
                   row["phone"], row["email"], row["id"])

```

### `database.py`

```python
"""SQLite access layer: schema creation, CRUD, search, notification log."""
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime
from typing import List, Optional

from config import DB_PATH
from models import Member

SCHEMA = """
CREATE TABLE IF NOT EXISTS members (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT NOT NULL,
    date_of_join   TEXT NOT NULL,
    date_of_expiry TEXT NOT NULL,
    date_of_birth  TEXT NOT NULL,
    sex            TEXT NOT NULL CHECK (sex IN ('Male','Female','Other')),
    phone          TEXT NOT NULL UNIQUE,
    email          TEXT,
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
"""


class DatabaseError(Exception):
    """Friendly error for the UI layer."""


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create tables on first run (safe to call every time)."""
    with get_conn() as conn:
        conn.executescript(SCHEMA)


def _values(m: Member):
    return (m.name, m.date_of_join.isoformat(), m.date_of_expiry.isoformat(),
            m.date_of_birth.isoformat(), m.sex, m.phone, m.email)


def add_member(m: Member) -> int:
    try:
        with get_conn() as conn:
            cur = conn.execute(
                "INSERT INTO members (name, date_of_join, date_of_expiry, "
                "date_of_birth, sex, phone, email) VALUES (?,?,?,?,?,?,?)", _values(m))
            return cur.lastrowid
    except sqlite3.IntegrityError:
        raise DatabaseError("A member with this phone number already exists.")


def get_member(member_id: int) -> Optional[Member]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM members WHERE id=?", (member_id,)).fetchone()
    return Member.from_row(row) if row else None


def get_all_members() -> List[Member]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM members ORDER BY name").fetchall()
    return [Member.from_row(r) for r in rows]


def search_members(term: str) -> List[Member]:
    like = f"%{term.strip()}%"
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM members WHERE name LIKE ? OR phone LIKE ? "
                            "ORDER BY name", (like, like)).fetchall()
    return [Member.from_row(r) for r in rows]


def update_member(m: Member) -> None:
    try:
        with get_conn() as conn:
            cur = conn.execute(
                "UPDATE members SET name=?, date_of_join=?, date_of_expiry=?, "
                "date_of_birth=?, sex=?, phone=?, email=? WHERE id=?", _values(m) + (m.id,))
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
        rows = conn.execute("SELECT * FROM members WHERE date_of_expiry=?",
                            (target.isoformat(),)).fetchall()
    return [Member.from_row(r) for r in rows]


def was_notified(member: Member, days_before: int) -> bool:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT 1 FROM notification_log WHERE member_id=? AND days_before=? "
            "AND expiry_date=?", (member.id, days_before, member.date_of_expiry.isoformat())
        ).fetchone()
    return row is not None


def log_notification(member: Member, days_before: int) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO notification_log "
            "(member_id, days_before, expiry_date, sent_at) VALUES (?,?,?,?)",
            (member.id, days_before, member.date_of_expiry.isoformat(),
             datetime.now().isoformat(timespec="seconds")))

```

### `notifier.py`

```python
"""Pluggable messaging. To add a channel (WhatsApp/Twilio, email, ...):
   1. subclass BaseNotifier and implement is_configured() and send()
   2. add an instance to get_notifiers() below. Nothing else changes."""
import logging
from abc import ABC, abstractmethod
from typing import List

import requests

import config
from models import Member

log = logging.getLogger(__name__)


def format_member_message(member: Member, days_before: int) -> str:
    """Plain-text message with the member's full details."""
    return (
        f"Gym Membership Expiry Reminder\n"
        f"Expires in {days_before} day(s)\n"
        f"------------------------------\n"
        f"Name:    {member.name}\n"
        f"Phone:   {member.phone}\n"
        f"Email:   {member.email or '-'}\n"
        f"Joined:  {member.date_of_join}\n"
        f"Expires: {member.date_of_expiry}\n"
        f"Age:     {member.age}\n"
        f"Sex:     {member.sex}"
    )


class BaseNotifier(ABC):
    name = "base"

    @abstractmethod
    def is_configured(self) -> bool: ...

    @abstractmethod
    def send(self, text: str) -> bool:
        """Return True on success, False on failure (never raise)."""


class TelegramNotifier(BaseNotifier):
    name = "telegram"

    def is_configured(self) -> bool:
        return bool(config.BOT_TOKEN and config.CHAT_ID)

    def send(self, text: str) -> bool:
        url = f"https://api.telegram.org/bot{config.BOT_TOKEN}/sendMessage"
        try:
            resp = requests.post(url, json={"chat_id": config.CHAT_ID, "text": text},
                                 timeout=10)
            if resp.ok:
                return True
            log.error("Telegram error %s: %s", resp.status_code, resp.text)
        except requests.RequestException as exc:
            log.error("Telegram request failed: %s", exc)
        return False


# class EmailNotifier(BaseNotifier): ...   # future: smtplib
# class TwilioWhatsAppNotifier(BaseNotifier): ...


def get_notifiers() -> List[BaseNotifier]:
    """All channels that are configured and ready."""
    return [n for n in (TelegramNotifier(),) if n.is_configured()]

```

### `scheduler.py`

```python
"""Daily expiry check. Run as a daemon:  python scheduler.py
   Or from cron (no daemon):            python scheduler.py --once"""
import logging
import sys
from datetime import date, timedelta

from apscheduler.schedulers.blocking import BlockingScheduler

import config
import database as db
from notifier import format_member_message, get_notifiers

log = logging.getLogger(__name__)


def run_expiry_check(today: date = None, force: bool = False) -> int:
    """Send reminders for members expiring in exactly 30/7/5/1 days.
    force=True resends even if a reminder was already sent (manual runs).
    Returns the number of reminders sent."""
    today = today or date.today()
    notifiers = get_notifiers()
    if not notifiers:
        log.warning("No notifier configured (set BOT_TOKEN and CHAT_ID in .env).")
        return 0

    sent = 0
    for days in config.REMINDER_DAYS:
        for member in db.members_expiring_on(today + timedelta(days=days)):
            if not force and db.was_notified(member, days):
                continue                                   # already sent
            text = format_member_message(member, days)
            # Log only if at least one channel succeeded, so failures retry tomorrow
            # (only if the threshold is still "exact" - see README note).
            if any([n.send(text) for n in notifiers]):
                db.log_notification(member, days)
                sent += 1
                log.info("Reminder sent: %s (%d days)", member.name, days)
    log.info("Expiry check done. %d reminder(s) sent.", sent)
    return sent


def start_daemon() -> None:
    sched = BlockingScheduler()
    sched.add_job(run_expiry_check, "cron",
                  hour=config.NOTIFY_HOUR, minute=config.NOTIFY_MINUTE,
                  misfire_grace_time=3600, coalesce=True)
    log.info("Scheduler running; daily at %02d:%02d. Ctrl+C to stop.",
             config.NOTIFY_HOUR, config.NOTIFY_MINUTE)
    run_expiry_check()                    # also check once at startup
    try:
        sched.start()
    except (KeyboardInterrupt, SystemExit):
        log.info("Scheduler stopped.")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    db.init_db()
    run_expiry_check() if "--once" in sys.argv else start_daemon()

```

### `main.py`

```python
"""Gym Membership Manager - CLI.  Run: python main.py"""
import logging
from datetime import date

import database as db
import models as m
from notifier import get_notifiers
from scheduler import run_expiry_check

COLS = [("ID", 4), ("Name", 20), ("Joined", 10), ("Expires", 10), ("DOB", 10),
        ("Age", 3), ("Sex", 6), ("Phone", 15), ("Email", 24)]


def print_table(members):
    if not members:
        print("\n  (no members found)")
        return
    line = " | ".join(f"{h:<{w}}" for h, w in COLS)
    print("\n" + line + "\n" + "-" * len(line))
    for x in members:
        cells = [x.id, x.name, x.date_of_join, x.date_of_expiry, x.date_of_birth,
                 x.age, x.sex, x.phone, x.email or "-"]
        print(" | ".join(f"{str(c)[:w]:<{w}}" for c, (_, w) in zip(cells, COLS)))
    print(f"\n{len(members)} member(s).")


def ask(label, validator, current=None):
    """Prompt until valid. If `current` is given, Enter keeps it (update mode)."""
    hint = f" [{current}]" if current not in (None, "") else ""
    while True:
        raw = input(f"{label}{hint}: ").strip()
        if not raw and current is not None:
            raw = str(current)
        try:
            return validator(raw)
        except m.ValidationError as err:
            print(f"  ! {err}")


def collect(existing=None):
    """Prompt for all fields; returns a validated Member."""
    e = existing
    name = ask("Name", m.validate_name, e and e.name)
    join = ask("Date of Join (YYYY-MM-DD)", lambda v: m.validate_date(v, "Date of Join"),
               e and e.date_of_join)

    def expiry_check(v):
        d = m.validate_date(v, "Date of Expiry")
        m.check_date_order(join, d)
        return d
    expiry = ask("Date of Expiry (YYYY-MM-DD)", expiry_check, e and e.date_of_expiry)
    dob = ask("Date of Birth (YYYY-MM-DD)", m.validate_dob, e and e.date_of_birth)
    sex = ask("Sex (Male/Female/Other)", m.validate_sex, e and e.sex)
    phone = ask("Phone", m.validate_phone, e and e.phone)
    email = ask("Email (optional)", m.validate_email, e and (e.email or ""))
    return m.Member(name, join, expiry, dob, sex, phone, email, e.id if e else None)


def ask_id():
    try:
        return int(input("Member ID: ").strip())
    except ValueError:
        print("  ! ID must be a number.")
        return None


def action(choice):
    if choice == "1":
        new_id = db.add_member(collect())
        print(f"  Added member with ID {new_id}.")
    elif choice == "2":
        print_table(db.search_members(input("Search name or phone: ")))
    elif choice == "3":
        mid = ask_id()
        member = mid and db.get_member(mid)
        print_table([member] if member else [])
    elif choice == "4":
        print_table(db.get_all_members())
    elif choice == "5":
        mid = ask_id()
        existing = mid and db.get_member(mid)
        if not existing:
            return print("  ! Member not found.")
        print("Press Enter to keep the current value.")
        db.update_member(collect(existing))
        print("  Updated.")
    elif choice == "6":
        mid = ask_id()
        if mid and input("Type YES to confirm delete: ").strip() == "YES":
            print("  Deleted." if db.delete_member(mid) else "  ! Member not found.")
    elif choice == "7":
        n = run_expiry_check(force=True)
        print(f"  {n} reminder(s) sent." if get_notifiers()
              else "  ! Telegram not configured (see .env.example).")
    else:
        print("  ! Invalid choice.")


MENU = """
=== Gym Membership Manager ===
1. Add member        5. Update member
2. Search (name/phone) 6. Delete member
3. View one (by ID)  7. Run expiry check now
4. View all          0. Exit"""

def main():
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    db.init_db()
    while True:
        print(MENU)
        choice = input("Choose: ").strip()
        if choice == "0":
            break
        try:
            action(choice)
        except db.DatabaseError as err:
            print(f"  ! {err}")
        except (KeyboardInterrupt, EOFError):
            print("\n  Cancelled.")
        except Exception as err:                       # keep the menu alive
            logging.exception("Unexpected error: %s", err)


if __name__ == "__main__":
    main()

```

### `requirements.txt`

```python
python-dotenv>=1.0
requests>=2.31
APScheduler>=3.10,<4

```

### `.env.example`

```python
# Copy to .env and fill in. Never commit .env.
BOT_TOKEN=123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ
CHAT_ID=123456789

# Optional
DB_PATH=gym.db
NOTIFY_HOUR=9        # daily check time (24h clock, local time)
NOTIFY_MINUTE=0

```

_End of report._
