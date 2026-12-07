"""Central configuration: loads values from the .env file once."""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _int(name: str, default: int, minimum: int = 0) -> int:
    """Read an integer env var; fall back to the default (with a clear error
    for garbage) instead of crashing with an opaque traceback."""
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        raise SystemExit(f"Config error: {name} must be a whole number, got {raw!r}.")
    if value < minimum:
        raise SystemExit(f"Config error: {name} must be >= {minimum}, got {value}.")
    return value


_raw_db_path = os.getenv("DB_PATH", "gym.db").strip()
_db_path_obj = Path(_raw_db_path)
DB_PATH = str(_db_path_obj if _db_path_obj.is_absolute() else (BASE_DIR / _db_path_obj))

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
CHAT_ID = os.getenv("CHAT_ID", "").strip()
NOTIFY_HOUR = _int("NOTIFY_HOUR", 9)
NOTIFY_MINUTE = _int("NOTIFY_MINUTE", 0)
API_HOST = os.getenv("API_HOST", "127.0.0.1").strip()
API_PORT = _int("API_PORT", 8000, minimum=1)

# Days before expiry at which a reminder is sent.
REMINDER_DAYS = (30, 7, 5, 1)

# ---------------------------------------------------------------- auth ----
# Initial passwords. They are only used to SEED the database the first time the
# server starts; after that the (hashed) value stored in the database is the
# single source of truth and these env values are ignored. Delete them from
# .env once the server has started once.
# Provide EITHER the plain value (hashed on first start) OR a ready-made hash
# (see manage_auth.py --hash). If neither is set, a random password is
# generated and printed once on the console.
OWNER_PASSWORD = os.getenv("OWNER_PASSWORD", "")
EMPLOYEE_PASSWORD = os.getenv("EMPLOYEE_PASSWORD", "")
OWNER_PASSWORD_HASH = os.getenv("OWNER_PASSWORD_HASH", "").strip()
EMPLOYEE_PASSWORD_HASH = os.getenv("EMPLOYEE_PASSWORD_HASH", "").strip()

MIN_PASSWORD_LENGTH = _int("MIN_PASSWORD_LENGTH", 8, minimum=6)
MAX_PASSWORD_LENGTH = 128

# A session ends after this much inactivity, or this long in total.
SESSION_IDLE_MINUTES = _int("SESSION_IDLE_MINUTES", 120, minimum=1)
SESSION_MAX_HOURS = _int("SESSION_MAX_HOURS", 12, minimum=1)

# Brute-force protection: N wrong passwords per client+role within the window.
LOGIN_MAX_ATTEMPTS = _int("LOGIN_MAX_ATTEMPTS", 5, minimum=1)
LOGIN_WINDOW_SECONDS = _int("LOGIN_WINDOW_SECONDS", 900, minimum=10)

# ---------------------------------------------------------------- http ----
# The UI is served by this same server, so no CORS is needed by default.
# Only list origins here if you host the UI elsewhere (comma separated).
CORS_ORIGINS = tuple(
    o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()
)
MAX_BODY_BYTES = 1_000_000
