"""Authentication: password hashing, first-run seeding, sessions, throttling.

Roles
-----
  owner     full access, including the Finance area and password management
  employee  all day-to-day operations, but no Finance access

Passwords are NEVER stored in plain text. Each is stored as a salted
PBKDF2-HMAC-SHA256 hash (600,000 iterations, OWASP 2023 guidance) in the
`auth_credentials` table. Session tokens are random, sent as a Bearer header,
and only their SHA-256 is stored in the `sessions` table.
"""
import base64
import hashlib
import hmac
import logging
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import config
import database as db

log = logging.getLogger(__name__)

OWNER = "owner"
EMPLOYEE = "employee"
ROLES = (OWNER, EMPLOYEE)

_ALGO = "pbkdf2_sha256"
_ITERATIONS = 600_000


class AuthError(Exception):
    """Raised with a message that is safe to show to the user."""


class WrongPassword(AuthError):
    """The supplied current password was incorrect (counted by the throttle)."""


# ------------------------------------------------------------- hashing ----
def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _ITERATIONS)
    return f"{_ALGO}${_ITERATIONS}${_b64(salt)}${_b64(digest)}"


def is_valid_hash(stored: str) -> bool:
    try:
        algo, iters, salt, digest = stored.split("$")
        base64.b64decode(salt, validate=True)
        base64.b64decode(digest, validate=True)
        return algo == _ALGO and int(iters) > 0
    except Exception:
        return False


def verify_password(password: str, stored: Optional[str]) -> bool:
    """Constant-time check. Any malformed stored value simply fails."""
    if not stored or not is_valid_hash(stored):
        return False
    _, iters, salt, digest = stored.split("$")
    candidate = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), base64.b64decode(salt), int(iters)
    )
    return hmac.compare_digest(candidate, base64.b64decode(digest))


def validate_new_password(password: str) -> None:
    """Rules for a NEW password. Raises AuthError with a clear message."""
    if not isinstance(password, str) or not password:
        raise AuthError("Please enter a new password.")
    if password != password.strip():
        raise AuthError("The password cannot start or end with a space.")
    if len(password) < config.MIN_PASSWORD_LENGTH:
        raise AuthError(f"The new password must be at least {config.MIN_PASSWORD_LENGTH} characters long.")
    if len(password) > config.MAX_PASSWORD_LENGTH:
        raise AuthError(f"The new password must be at most {config.MAX_PASSWORD_LENGTH} characters long.")


# ------------------------------------------------------------- seeding ----
def ensure_credentials() -> List[Tuple[str, str]]:
    """Make sure both roles have a stored password hash.

    Only fills in roles that have none yet (first run). Order of preference:
      1. <ROLE>_PASSWORD_HASH from .env  (already hashed)
      2. <ROLE>_PASSWORD from .env       (hashed here, plain text never stored)
      3. a random one-time password      (returned so the caller can show it once)
    Returns [(role, generated_password), ...] for roles that got a random one.
    """
    generated: List[Tuple[str, str]] = []
    sources = {
        OWNER: (config.OWNER_PASSWORD_HASH, config.OWNER_PASSWORD),
        EMPLOYEE: (config.EMPLOYEE_PASSWORD_HASH, config.EMPLOYEE_PASSWORD),
    }
    for role in ROLES:
        if db.get_password_hash(role):
            continue
        preset_hash, plain = sources[role]
        if preset_hash:
            if not is_valid_hash(preset_hash):
                raise SystemExit(f"Config error: {role.upper()}_PASSWORD_HASH is not a valid hash. "
                                 f"Create one with:  python manage_auth.py hash")
            db.set_password_hash(role, preset_hash)
        elif plain:
            try:
                validate_new_password(plain)
            except AuthError as exc:
                raise SystemExit(f"Config error: {role.upper()}_PASSWORD in .env is not acceptable: {exc}")
            db.set_password_hash(role, hash_password(plain))
        else:
            password = secrets.token_urlsafe(9)          # 12 chars
            db.set_password_hash(role, hash_password(password))
            generated.append((role, password))
    return generated


def set_password(role: str, new_password: str) -> None:
    if role not in ROLES:
        raise AuthError("Unknown role.")
    validate_new_password(new_password)
    db.set_password_hash(role, hash_password(new_password))


# ----------------------------------------------------------- throttling ----
_fail_lock = threading.Lock()
_failures: Dict[Tuple[str, str], List[float]] = {}


def throttle_remaining(client: str, bucket: str) -> int:
    """Seconds the client must still wait (0 = allowed to try)."""
    now = time.time()
    with _fail_lock:
        recent = [t for t in _failures.get((client, bucket), []) if now - t < config.LOGIN_WINDOW_SECONDS]
        _failures[(client, bucket)] = recent
        if len(recent) >= config.LOGIN_MAX_ATTEMPTS:
            return max(1, int(config.LOGIN_WINDOW_SECONDS - (now - recent[0])))
    return 0


def record_failure(client: str, bucket: str) -> None:
    with _fail_lock:
        _failures.setdefault((client, bucket), []).append(time.time())


def clear_failures(client: str, bucket: str) -> None:
    with _fail_lock:
        _failures.pop((client, bucket), None)


def reset_throttle() -> None:  # used by tests
    with _fail_lock:
        _failures.clear()


# ------------------------------------------------------------- sessions ----
@dataclass
class Session:
    role: str
    token_hash: str
    expires_at: float          # epoch seconds: the sooner of idle / absolute expiry

    @property
    def is_owner(self) -> bool:
        return self.role == OWNER


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _expiry(created: float, last_seen: float) -> float:
    return min(last_seen + config.SESSION_IDLE_MINUTES * 60, created + config.SESSION_MAX_HOURS * 3600)


def login(role: str, password: str) -> Optional[Tuple[str, Session]]:
    """Return (token, session) for a correct password, else None."""
    if role not in ROLES:
        return None
    if not verify_password(password, db.get_password_hash(role)):
        return None
    now = time.time()
    db.purge_expired_sessions(now - config.SESSION_IDLE_MINUTES * 60, now - config.SESSION_MAX_HOURS * 3600)
    token = secrets.token_urlsafe(32)
    token_hash = _hash_token(token)
    db.insert_session(token_hash, role, now)
    return token, Session(role, token_hash, _expiry(now, now))


def get_session(token: Optional[str]) -> Optional[Session]:
    """Validate a token. Expired sessions are deleted. Valid ones are refreshed
    (sliding idle timeout), up to the absolute maximum lifetime."""
    if not token or len(token) > 200:
        return None
    token_hash = _hash_token(token)
    row = db.get_session_row(token_hash)
    if not row:
        return None
    now = time.time()
    if now >= _expiry(row["created_at"], row["last_seen"]):
        db.delete_session(token_hash)
        return None
    db.touch_session(token_hash, now)
    return Session(row["role"], token_hash, _expiry(row["created_at"], now))


def logout(session: Session) -> None:
    db.delete_session(session.token_hash)


def revoke_other_sessions(role: str, keep: Optional[Session] = None) -> None:
    db.delete_role_sessions(role, keep.token_hash if keep else None)


def change_password(session: Session, target_role: str, current: str, new: str, confirm: str) -> None:
    """Owner-only password change. The Owner's CURRENT password is always
    required (re-authentication), even though they are already logged in."""
    if not session.is_owner:
        raise AuthError("Only the Owner can change passwords.")
    if target_role not in ROLES:
        raise AuthError("Unknown account.")
    if not isinstance(current, str) or not current:
        raise AuthError("Please enter your current password.")
    if not verify_password(current, db.get_password_hash(OWNER)):
        raise WrongPassword("Your current password is incorrect.")
    if new != confirm:
        raise AuthError("The new password and the confirmation do not match.")
    validate_new_password(new)
    if verify_password(new, db.get_password_hash(target_role)):
        raise AuthError("The new password must be different from the current one.")
    db.set_password_hash(target_role, hash_password(new))
    # Anyone logged in with the old password is signed out; the Owner stays in.
    revoke_other_sessions(target_role, keep=session if target_role == OWNER else None)
