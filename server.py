"""Unified HTTP API + background Telegram scheduler + built UI server.

Run:
    python server.py

Access control
--------------
Every /api route is listed once in ROUTES together with the roles allowed to
call it. A route not in the table does not exist (404); a route with roles but
no valid session is rejected with 401; a valid session with the wrong role is
rejected with 403. Only /api/health and /api/auth/login are public.
"""
import json
import logging
import mimetypes
import re
import time
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import unquote, urlparse

from apscheduler.schedulers.background import BackgroundScheduler

import auth
import config
import database as db
import models as m
import notifier
from scheduler import run_expiry_check

log = logging.getLogger("gym_server")

UI_DIST_DIR = Path(__file__).resolve().parent / "ui" / "GYM-MANAGER-CODE-1-main" / "dist"

ANY = frozenset({auth.OWNER, auth.EMPLOYEE})
OWNER_ONLY = frozenset({auth.OWNER})
PUBLIC = None


class HttpError(Exception):
    def __init__(self, status: int, message: str, code: str = "", headers: Optional[Dict[str, str]] = None):
        super().__init__(message)
        self.status, self.message, self.code, self.headers = status, message, code, headers or {}


# ------------------------------------------------------------- helpers ----
def _parse_member_id(raw_id: Any) -> int:
    cleaned = str(raw_id).strip()
    if cleaned.upper().startswith("IC-"):
        cleaned = cleaned[3:]
    if not cleaned.isdigit():
        raise m.ValidationError("Invalid member ID.")
    return int(cleaned)


def _dob_from_age(age_val: Any) -> str:
    try:
        age = max(10, min(100, int(age_val)))
    except (TypeError, ValueError):
        age = 25
    today = date.today()
    try:
        return today.replace(year=today.year - age).isoformat()
    except ValueError:                       # Feb 29
        return today.replace(year=today.year - age, day=28).isoformat()


def _telegram_configured() -> bool:
    return bool(notifier.get_notifiers())


def _is_telegram_enabled() -> bool:
    return bool(db.get_settings().get("telegramActive", True))


def _obj(value: Any, name: str) -> Dict[str, Any]:
    if not isinstance(value, dict):
        raise m.ValidationError(f"{name} must be an object.")
    return value


# --------------------------------------------------------------- handler ----
class GymRequestHandler(BaseHTTPRequestHandler):
    server_version = "GymManagerServer/2.0"
    timeout = 30                              # drop stalled connections (slow-loris)
    session: Optional[auth.Session] = None

    def log_message(self, fmt: str, *args: Any) -> None:
        log.info("%s - %s", self.address_string(), fmt % args)

    # ---- response plumbing ----
    def _security_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        origin = self.headers.get("Origin")
        if origin and origin in config.CORS_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Vary", "Origin")

    def _send_json(self, status: int, payload: Any, extra: Optional[Dict[str, str]] = None) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self._security_headers()
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> Dict[str, Any]:
        raw_len = self.headers.get("Content-Length")
        if raw_len is None:
            return {}
        try:
            length = int(raw_len)
        except ValueError:
            raise HttpError(400, "Invalid Content-Length header.")
        if length < 0:
            raise HttpError(400, "Invalid Content-Length header.")
        if length > config.MAX_BODY_BYTES:
            raise HttpError(413, "Request body is too large.")
        if length == 0:
            return {}
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise HttpError(400, "Invalid JSON body.")
        if not isinstance(data, dict):
            raise HttpError(400, "The request body must be a JSON object.")
        return data

    def _bearer_token(self) -> Optional[str]:
        header = self.headers.get("Authorization", "")
        if header.lower().startswith("bearer "):
            return header[7:].strip()
        return None

    @property
    def _is_owner(self) -> bool:
        return bool(self.session and self.session.is_owner)

    def _member(self, member: m.Member) -> Dict[str, Any]:
        """Serialise a member; money fields only for the Owner."""
        return member.to_ui_dict(include_finance=self._is_owner)

    # ---- dispatch ----
    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._security_headers()
        self.end_headers()

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PUT(self) -> None:
        self._dispatch("PUT")

    def do_DELETE(self) -> None:
        self._dispatch("DELETE")

    def _dispatch(self, method: str) -> None:
        path = urlparse(self.path).path
        try:
            if not path.startswith("/api/"):
                if method != "GET":
                    raise HttpError(405, "Method not allowed.")
                return self._serve_static(path)

            handler, roles, args = self._route(method, path)

            self.session = None
            if roles is not PUBLIC:
                session = auth.get_session(self._bearer_token())
                if session is None:
                    raise HttpError(401, "Your session has expired. Please sign in again.", "unauthenticated")
                if session.role not in roles:
                    log.warning("Forbidden: role=%s %s %s", session.role, method, path)
                    raise HttpError(403, "You do not have permission to access this.", "forbidden")
                self.session = session

            data = self._read_json() if method in ("POST", "PUT") else {}
            status, payload = handler(self, args, data)
            self._send_json(status, payload)
        except HttpError as err:
            body = {"error": err.message}
            if err.code:
                body["code"] = err.code
            self._send_json(err.status, body, err.headers)
        except (m.ValidationError, db.DatabaseError, auth.AuthError) as err:
            self._send_json(400, {"error": str(err)})
        except ValueError:
            self._send_json(400, {"error": "One of the submitted values is invalid."})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            log.exception("Unhandled error on %s %s", method, path)
            self._send_json(500, {"error": "Internal server error."})

    @staticmethod
    def _route(method: str, path: str) -> Tuple[Callable, Optional[frozenset], tuple]:
        path_matched = False
        for r_method, pattern, roles, handler in ROUTES:
            found = pattern.fullmatch(path)
            if not found:
                continue
            path_matched = True
            if r_method == method:
                return handler, roles, tuple(unquote(g) for g in found.groups())
        if path_matched:
            raise HttpError(405, "Method not allowed.")
        raise HttpError(404, f"Unknown API route: {path}")

    # ================================================================ auth ====
    def h_health(self, args, data):
        return 200, {"ok": True}

    def h_login(self, args, data):
        role = str(data.get("role") or "").strip().lower()
        password = data.get("password")
        if role not in auth.ROLES or not isinstance(password, str) or not password:
            raise HttpError(400, "Select a role and enter the password.")
        client = self.client_address[0]
        wait = auth.throttle_remaining(client, role)
        if wait:
            minutes = max(1, (wait + 59) // 60)
            raise HttpError(429, f"Too many wrong attempts. Try again in {minutes} minute(s).",
                            "throttled", {"Retry-After": str(wait)})
        result = auth.login(role, password)
        if result is None:
            auth.record_failure(client, role)
            log.warning("Failed %s login from %s", role, client)
            raise HttpError(401, "Incorrect password.", "bad_credentials")
        auth.clear_failures(client, role)
        token, session = result
        log.info("%s signed in from %s", role, client)
        return 200, self._session_payload(session, token)

    def _session_payload(self, session: auth.Session, token: Optional[str] = None) -> Dict[str, Any]:
        payload = {
            "role": session.role,
            "canViewFinance": session.is_owner,
            "expiresAt": int(session.expires_at * 1000),
            "idleMinutes": config.SESSION_IDLE_MINUTES,
        }
        if token:
            payload["token"] = token
        return payload

    def h_me(self, args, data):
        return 200, self._session_payload(self.session)

    def h_logout(self, args, data):
        auth.logout(self.session)
        return 200, {"ok": True}

    def h_change_password(self, args, data):
        client = self.client_address[0]
        wait = auth.throttle_remaining(client, "change-password")
        if wait:
            minutes = max(1, (wait + 59) // 60)
            raise HttpError(429, f"Too many wrong attempts. Try again in {minutes} minute(s).",
                            "throttled", {"Retry-After": str(wait)})
        target = str(data.get("target") or auth.OWNER).strip().lower()
        try:
            auth.change_password(self.session, target, data.get("currentPassword"),
                                 data.get("newPassword"), data.get("confirmPassword"))
        except auth.WrongPassword:
            auth.record_failure(client, "change-password")
            raise
        auth.clear_failures(client, "change-password")
        who = "Owner" if target == auth.OWNER else "Employee"
        log.info("%s password changed by owner from %s", who, client)
        return 200, {"ok": True, "message": f"The {who} password was changed successfully."}

    # ============================================================== reads ====
    def h_bootstrap(self, args, data):
        owner = self._is_owner
        return 200, {
            "members": [self._member(x) for x in db.get_all_members()],
            "payments": db.get_payments() if owner else [],
            "plans": db.get_plans(),
            "settings": db.get_settings(),
            "notifications": db.get_recent_notifications(),
            "telegramConfigured": _telegram_configured(),
        }

    def h_members(self, args, data):
        return 200, {"members": [self._member(x) for x in db.get_all_members()]}

    def h_payments(self, args, data):
        return 200, {"payments": db.get_payments()}

    def h_plans(self, args, data):
        return 200, {"plans": db.get_plans()}

    def h_settings(self, args, data):
        return 200, {"settings": db.get_settings(), "telegramConfigured": _telegram_configured()}

    def h_notifications(self, args, data):
        return 200, {"notifications": db.get_recent_notifications(),
                     "telegramConfigured": _telegram_configured()}

    def h_backup(self, args, data):
        return 200, {
            "timestamp": date.today().isoformat(),
            "settings": db.get_settings(),
            "plans": db.get_plans(),
            "members": [self._member(x) for x in db.get_all_members()],
            "payments": db.get_payments(),
        }

    # ============================================================= members ====
    def h_create_member(self, args, data):
        dob = data.get("dateOfBirth") or _dob_from_age(data.get("age", 25))
        # ltv / renewals are derived server-side; never trusted from the client.
        member = m.Member.from_raw(
            name=data.get("name"),
            join=data.get("startDate") or date.today().isoformat(),
            expiry=data.get("expiryDate"),
            dob=dob,
            sex=data.get("gender") or data.get("sex") or "Male",
            phone=data.get("phone"),
            email=data.get("email"),
            plan=data.get("plan"),
            address=data.get("address") or "",
            rfid_tag=data.get("rfidTag") or "",
            is_vip=data.get("isVIP", False),
            ltv=0,
            renewals_count=0,
            last_check_in="Just Enrolled",
            check_in_streak="Active",
            notes=data.get("notes") or "",
            avatar_url=data.get("avatarUrl") or "",
        )
        if not member.plan:
            raise m.ValidationError("Choose a membership plan. The Owner can create plans under Membership Plans.")
        clean_payment = None
        if isinstance(data.get("payment"), dict) and data["payment"]:
            clean_payment = m.normalize_payment(data["payment"], f"{member.plan} - enrolment")

        saved_member, saved_payment = db.create_member_with_payment(member, clean_payment)

        telegram = {"sent": False, "detail": "Skipped"}
        if data.get("sendTelegram") and _is_telegram_enabled():
            receipt = saved_payment["id"] if saved_payment else f"REC-{saved_member.id}"
            amount = saved_payment["amount"] if saved_payment else 0
            ok, detail = notifier.send_telegram_message(
                notifier.format_welcome_message(saved_member, receipt, amount))
            telegram = {"sent": ok, "detail": detail}
        return 201, {"member": self._member(saved_member), "payment": saved_payment, "telegram": telegram}

    def h_update_member(self, args, data):
        mid = _parse_member_id(args[0])
        existing = db.get_member(mid)
        if not existing:
            raise HttpError(404, "Member not found.")
        # ltv / renewals_count / last check-in are system-managed: always kept.
        updated = m.Member.from_raw(
            name=data.get("name", existing.name),
            join=data.get("startDate", existing.date_of_join.isoformat()),
            expiry=data.get("expiryDate", existing.date_of_expiry.isoformat()),
            dob=data.get("dateOfBirth") or existing.date_of_birth.isoformat(),
            sex=data.get("gender") or data.get("sex") or existing.sex,
            phone=data.get("phone", existing.phone),
            email=data.get("email", existing.email),
            id=mid,
            plan=data.get("plan", existing.plan),
            address=data.get("address", existing.address),
            rfid_tag=data.get("rfidTag", existing.rfid_tag),
            is_vip=data.get("isVIP", existing.is_vip),
            ltv=existing.ltv,
            renewals_count=existing.renewals_count,
            last_check_in=data.get("lastCheckIn", existing.last_check_in),
            check_in_streak=data.get("checkInStreak", existing.check_in_streak),
            notes=data.get("notes", existing.notes),
            avatar_url=data.get("avatarUrl", existing.avatar_url),
        )
        db.update_member(updated)
        return 200, {"member": self._member(db.get_member(mid) or updated)}

    def h_delete_member(self, args, data):
        if not db.delete_member(_parse_member_id(args[0])):
            raise HttpError(404, "Member not found.")
        return 200, {"deleted": True}

    def h_renew_member(self, args, data):
        mid = _parse_member_id(args[0])
        existing = db.get_member(mid)
        if not existing:
            raise HttpError(404, "Member not found.")
        expiry = m.validate_date(data.get("expiryDate"), "Expiry Date")
        plan = m.validate_text(data.get("plan") or existing.plan, "Plan", 100)
        clean_payment = None
        if isinstance(data.get("payment"), dict) and data["payment"]:
            clean_payment = m.normalize_payment(data["payment"], f"{plan} - renewal")

        fresh, saved_payment = db.renew_member_with_payment(mid, plan, expiry, clean_payment)

        telegram = {"sent": False, "detail": "Skipped"}
        if data.get("sendTelegram") and _is_telegram_enabled():
            receipt = saved_payment["id"] if saved_payment else f"REN-{mid}"
            amount = saved_payment["amount"] if saved_payment else 0
            ok, detail = notifier.send_telegram_message(notifier.format_renewal_message(fresh, receipt, amount))
            telegram = {"sent": ok, "detail": detail}
        return 200, {"member": self._member(fresh), "payment": saved_payment, "telegram": telegram}

    # ============================================================ payments ====
    def h_create_payment(self, args, data):
        pdata = data.get("payment") if isinstance(data.get("payment"), dict) else data
        if pdata.get("memberId") in (None, ""):
            raise m.ValidationError("Choose a member for this payment.")
        mid = _parse_member_id(pdata["memberId"])
        if not db.get_member(mid):
            raise HttpError(404, f"Member #{mid} not found.")
        clean = m.normalize_payment(pdata)
        member, payment = db.record_payment(mid, clean)

        telegram = {"sent": False, "detail": "Skipped"}
        if data.get("sendTelegram") and _is_telegram_enabled():
            ok, detail = notifier.send_telegram_message(notifier.format_receipt_message(payment))
            telegram = {"sent": ok, "detail": detail}
        return 201, {"payment": payment, "member": self._member(member), "telegram": telegram}

    def h_refund_payment(self, args, data):
        result = db.refund_payment(args[0])
        if result == "not_found":
            raise HttpError(404, f"Payment #{args[0]} not found.")
        if result == "not_refundable":
            raise HttpError(409, "This payment has already been refunded.")
        log.info("Payment %s refunded by owner", args[0])
        return 200, {"ok": True, "payments": db.get_payments()}

    # ======================================================= plans/settings ====
    def h_save_plans(self, args, data):
        db.save_plans(m.validate_plans(data.get("plans")))
        return 200, {"plans": db.get_plans()}

    def h_save_settings(self, args, data):
        return 200, {"settings": db.save_settings(data)}

    # ======================================================== notifications ====
    def h_send_telegram(self, args, data):
        if not _is_telegram_enabled():
            raise HttpError(400, "Telegram Bot notifications are disabled in System Settings.")
        msg_type = data.get("type", "custom")
        custom_text = m.validate_text(data.get("message"), "Message", 2000)

        if msg_type == "receipt":
            supplied = data.get("payment") if isinstance(data.get("payment"), dict) else {}
            payment = db.get_payment(str(data.get("paymentId") or supplied.get("id") or ""))
            if not payment:                      # never format a client-supplied payment
                raise HttpError(404, "Payment not found.")
            text = notifier.format_receipt_message(payment)
        elif custom_text:
            member_info = ""
            if data.get("memberId"):
                member = db.get_member(_parse_member_id(data["memberId"]))
                if member:
                    member_info = (f"Member: {member.name} (#{member.id}, {member.phone})\n"
                                   f"Plan: {member.plan} | Expires: {member.date_of_expiry}\n\n")
            text = f"{member_info}{custom_text}"
        elif data.get("memberId"):
            member = db.get_member(_parse_member_id(data["memberId"]))
            if not member:
                raise HttpError(404, "Member not found.")
            text = notifier.format_member_message(member, member.days_left)
        else:
            raise HttpError(400, "Message text or memberId is required.")

        ok, detail = notifier.send_telegram_message(text)
        if not ok:
            return 502, {"ok": False, "error": detail, "detail": detail}
        return 200, {"ok": True, "detail": detail}

    def h_expiry_check(self, args, data):
        if not _is_telegram_enabled():
            raise HttpError(400, "Telegram Bot notifications are disabled in System Settings.")
        if not _telegram_configured():
            raise HttpError(400, "Telegram BOT_TOKEN or CHAT_ID is not configured in .env")

        if data.get("mode") == "expiring_pool":
            members = [x for x in db.get_all_members() if x.days_left <= 30]
            if not members:
                return 200, {"ok": True, "sentCount": 0, "detail": "No expiring or expired members to notify."}
            sent = failed = 0
            last_error = ""
            for member in members:
                ok, detail = notifier.send_telegram_message(notifier.format_member_message(member, member.days_left))
                if ok:
                    sent += 1
                else:
                    failed, last_error = failed + 1, detail
                time.sleep(0.4)                  # stay under Telegram's per-chat rate limit
            if sent == 0:
                return 502, {"ok": False, "error": last_error, "sentCount": 0}
            note = f" {failed} failed ({last_error})." if failed else ""
            return 200, {"ok": True, "sentCount": sent, "failedCount": failed,
                         "detail": f"Sent {sent} Telegram reminder(s) for expiring/expired members.{note}"}

        force = data.get("force", False) is True          # default: respect the duplicate log
        sent = run_expiry_check(force=force)
        return 200, {"ok": True, "sentCount": sent,
                     "detail": f"Expiry check complete. {sent} Telegram reminder(s) sent (30/7/5/1 day thresholds)."}

    # ======================================================== static files ====
    def _serve_static(self, raw_path: str) -> None:
        if not UI_DIST_DIR.exists():
            body = ("UI build directory not found. Run 'npm install && npm run build' in "
                    "ui/GYM-MANAGER-CODE-1-main, or use the Vite dev server.").encode("utf-8")
            self.send_response(503)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        root = UI_DIST_DIR.resolve()
        rel = unquote(raw_path.lstrip("/")) or "index.html"
        try:
            target = (root / rel).resolve()
            inside = target.is_relative_to(root)   # a prefix check (startswith) is bypassable
        except (ValueError, OSError):
            inside = False
        if not inside or not target.is_file():
            target = root / "index.html"           # single-page-app fallback

        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        body = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        # Hashed build assets can be cached forever; index.html must always be re-fetched.
        self.send_header("Cache-Control", "public, max-age=31536000, immutable"
                         if "/assets/" in target.as_posix() else "no-cache")
        self._security_headers()
        self.end_headers()
        self.wfile.write(body)


# ------------------------------------------------------------ route table ----
_H = GymRequestHandler
ROUTES: List[Tuple[str, "re.Pattern[str]", Optional[frozenset], Callable]] = [
    (method, re.compile(pattern), roles, handler)
    for method, pattern, roles, handler in [
        # public
        ("GET",    r"/api/health",                       PUBLIC,     _H.h_health),
        ("POST",   r"/api/auth/login",                   PUBLIC,     _H.h_login),
        # any signed-in user
        ("GET",    r"/api/auth/me",                      ANY,        _H.h_me),
        ("POST",   r"/api/auth/logout",                  ANY,        _H.h_logout),
        ("GET",    r"/api/bootstrap",                    ANY,        _H.h_bootstrap),
        ("GET",    r"/api/members",                      ANY,        _H.h_members),
        ("POST",   r"/api/members",                      ANY,        _H.h_create_member),
        ("PUT",    r"/api/members/([^/]+)",              ANY,        _H.h_update_member),
        ("DELETE", r"/api/members/([^/]+)",              ANY,        _H.h_delete_member),
        ("POST",   r"/api/members/([^/]+)/renew",        ANY,        _H.h_renew_member),
        ("POST",   r"/api/payments",                     ANY,        _H.h_create_payment),   # front-desk: record a payment
        ("GET",    r"/api/plans",                        ANY,        _H.h_plans),
        ("GET",    r"/api/settings",                     ANY,        _H.h_settings),
        ("GET",    r"/api/notifications",                ANY,        _H.h_notifications),
        ("POST",   r"/api/notifications/send",           ANY,        _H.h_send_telegram),
        ("POST",   r"/api/notifications/expiry-check",   ANY,        _H.h_expiry_check),
        # OWNER ONLY: Finance area + configuration + credentials
        ("GET",    r"/api/payments",                     OWNER_ONLY, _H.h_payments),
        ("POST",   r"/api/payments/([^/]+)/refund",      OWNER_ONLY, _H.h_refund_payment),
        ("GET",    r"/api/backup",                       OWNER_ONLY, _H.h_backup),
        ("PUT",    r"/api/plans",                        OWNER_ONLY, _H.h_save_plans),
        ("PUT",    r"/api/settings",                     OWNER_ONLY, _H.h_save_settings),
        ("POST",   r"/api/auth/change-password",         OWNER_ONLY, _H.h_change_password),
    ]
]


def _print_first_run_passwords(generated: List[Tuple[str, str]]) -> None:
    if not generated:
        return
    bar = "=" * 66
    print(f"\n{bar}\n  FIRST RUN: no password was configured, so one was generated.")
    print("  Write these down NOW. They are shown only once.\n")
    for role, password in generated:
        print(f"    {role.upper():<9} password:  {password}")
    print("\n  Sign in as Owner and change them under Settings > Change Password.")
    print(f"{bar}\n", flush=True)


def start_server() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    db.init_db()
    _print_first_run_passwords(auth.ensure_credentials())

    sched = BackgroundScheduler()
    sched.add_job(run_expiry_check, "cron", hour=config.NOTIFY_HOUR, minute=config.NOTIFY_MINUTE,
                  misfire_grace_time=3600, coalesce=True)
    sched.start()
    log.info("Background Telegram expiry scheduler active (daily at %02d:%02d).",
             config.NOTIFY_HOUR, config.NOTIFY_MINUTE)

    httpd = ThreadingHTTPServer((config.API_HOST, config.API_PORT), GymRequestHandler)
    log.info("Gym Manager listening at http://%s:%s", config.API_HOST, config.API_PORT)
    if config.API_HOST not in ("127.0.0.1", "localhost", "::1"):
        log.warning("API_HOST=%s exposes the app to your network over plain HTTP: passwords and "
                    "sessions travel unencrypted. Put it behind HTTPS (reverse proxy) or a VPN.",
                    config.API_HOST)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        log.info("Shutting down server...")
    finally:
        sched.shutdown(wait=False)
        httpd.server_close()


if __name__ == "__main__":
    start_server()
