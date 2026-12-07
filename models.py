"""Member model + all input validation (no database code here)."""
import re
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Dict, List, Optional

SEX_OPTIONS = ("Male", "Female", "Other")
PAYMENT_METHODS = ("UPI", "CASH", "CARD", "NETBANKING")
MAX_AMOUNT = 10_000_000          # sanity cap for a single payment / plan price (INR)
PHONE_RE = re.compile(r"^\+?\d{7,15}$")           # 7-15 digits, optional leading +
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class ValidationError(ValueError):
    """Raised when user input is invalid."""


# ---------- field validators: each returns the cleaned value ----------
def validate_name(value) -> str:
    value = (value or "").strip()
    if len(value) < 2:
        raise ValidationError("Name is required (at least 2 characters).")
    if len(value) > 100:
        raise ValidationError("Name is too long (max 100 characters).")
    return value


def validate_text(value, field: str, max_len: int = 500) -> str:
    """Optional free text: stripped and length-limited."""
    value = str(value or "").strip()
    if len(value) > max_len:
        raise ValidationError(f"{field} is too long (max {max_len} characters).")
    return value


def to_bool(value, default: bool = False) -> bool:
    """Strict boolean parsing: bool("false") is True in Python, which is a trap."""
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    text = str(value).strip().lower()
    if text in ("1", "true", "yes", "y", "on"):
        return True
    if text in ("0", "false", "no", "n", "off"):
        return False
    raise ValidationError(f"Invalid yes/no value: {value!r}.")


def to_int(value, field: str, minimum: int = 0, maximum: int = MAX_AMOUNT) -> int:
    """Whole number in [minimum, maximum]. Rejects floats like 12.5 and junk."""
    if isinstance(value, bool):
        raise ValidationError(f"{field} must be a whole number.")
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        raise ValidationError(f"{field} must be a whole number.")
    if number != int(number):
        raise ValidationError(f"{field} must be a whole number.")
    number = int(number)
    if number < minimum or number > maximum:
        raise ValidationError(f"{field} must be between {minimum} and {maximum}.")
    return number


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


def normalize_payment(data: Dict[str, Any], default_description: str = "") -> Dict[str, Any]:
    """Validate a payment coming from the client and return only trusted fields.

    The client NEVER decides: the receipt id, date/time, status, member name or
    phone. Those are assigned by the server when the row is written."""
    if not isinstance(data, dict):
        raise ValidationError("Payment details are missing.")
    method = str(data.get("method") or "").strip().upper()
    if method not in PAYMENT_METHODS:
        raise ValidationError(f"Payment method must be one of: {', '.join(PAYMENT_METHODS)}.")
    description = validate_text(data.get("planDescription") or default_description, "Plan description", 200)
    if not description:
        raise ValidationError("Plan description is required.")
    return {
        "amount": to_int(data.get("amount"), "Amount", minimum=0),
        "method": method,
        "plan_description": description,
        "sub_method_details": validate_text(data.get("subMethodDetails"), "Payment detail", 100),
        "notes": validate_text(data.get("notes"), "Notes", 300),
    }


def validate_plans(plans: Any) -> List[Dict[str, Any]]:
    """Validate the membership plan list sent by the UI (replaces the whole set)."""
    if not isinstance(plans, list) or not plans:
        raise ValidationError("At least one membership plan is required.")
    if len(plans) > 50:
        raise ValidationError("Too many membership plans (max 50).")
    clean, seen = [], set()
    for i, p in enumerate(plans, start=1):
        if not isinstance(p, dict):
            raise ValidationError(f"Plan #{i} is not valid.")
        pid = validate_text(p.get("id"), "Plan id", 40)
        name = validate_text(p.get("name"), "Plan name", 100)
        if not pid or not name:
            raise ValidationError(f"Plan #{i} needs an id and a name.")
        if pid in seen:
            raise ValidationError(f"Duplicate plan id: {pid}.")
        seen.add(pid)
        features = p.get("features") or []
        if not isinstance(features, list) or len(features) > 30:
            raise ValidationError(f"Plan '{name}' has an invalid feature list.")
        badge = validate_text(p.get("popularBadge"), "Badge", 40) or None
        clean.append({
            "id": pid,
            "name": name,
            "durationMonths": to_int(p.get("durationMonths"), "Duration (months)", 1, 120),
            "price": to_int(p.get("price"), "Price", 0),
            "popularBadge": badge,
            "features": [validate_text(f, "Feature", 120) for f in features if str(f).strip()],
            "activeSubscribers": to_int(p.get("activeSubscribers") or 0, "Subscribers", 0, 1_000_000),
        })
    return clean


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
    plan: str = ""
    address: str = ""
    rfid_tag: str = ""
    is_vip: bool = False
    ltv: int = 0
    renewals_count: int = 0
    last_check_in: str = ""
    check_in_streak: str = "Active"
    notes: str = ""
    avatar_url: str = ""

    @property
    def age(self) -> int:
        """Age is never stored; it is always derived from Date of Birth."""
        return calculate_age(self.date_of_birth)

    @property
    def days_left(self) -> int:
        return (self.date_of_expiry - date.today()).days

    @property
    def status(self) -> str:
        d = self.days_left
        if d < 0:
            return "EXPIRED"
        if d <= 7:
            return "EXPIRING"
        return "ACTIVE"

    @property
    def relative_note(self) -> str:
        d = self.days_left
        if d < 0:
            return f"Expired {abs(d)}d ago"
        if d == 0:
            return "Expires Today"
        if d <= 7:
            return f"In {d} day{'s' if d != 1 else ''}"
        return f"Active ({d} days left)"

    def to_ui_dict(self, include_finance: bool = True) -> dict:
        """Serialize to the JSON shape expected by the React UI.

        include_finance=False omits money fields (lifetime value) so they are
        never even sent to a logged-in Employee."""
        data = {
            "id": str(self.id) if self.id is not None else "",
            "name": self.name,
            "email": self.email or "",
            "phone": self.phone,
            "plan": self.plan or "",
            "startDate": self.date_of_join.isoformat(),
            "expiryDate": self.date_of_expiry.isoformat(),
            "dateOfBirth": self.date_of_birth.isoformat(),
            "status": self.status,
            "daysLeft": self.days_left,
            "relativeNote": self.relative_note,
            "avatarUrl": self.avatar_url or None,
            "gender": self.sex,
            "age": self.age,
            "address": self.address or "",
            "rfidTag": self.rfid_tag or (f"RFID-{self.id}" if self.id is not None else ""),
            "isVIP": bool(self.is_vip),
            "renewalsCount": int(self.renewals_count or 0),
            "lastCheckIn": self.last_check_in or "Active Member",
            "checkInStreak": self.check_in_streak or ("Dormant" if self.days_left < 0 else "Active"),
            "notes": self.notes or "",
        }
        if include_finance:
            data["ltv"] = int(self.ltv or 0)
        return data

    @classmethod
    def from_raw(
        cls,
        name,
        join,
        expiry,
        dob,
        sex,
        phone,
        email=None,
        id=None,
        **extra,
    ):
        """Validate raw (string) input and build a Member."""
        join_d = validate_date(join, "Date of Join")
        expiry_d = validate_date(expiry, "Date of Expiry")
        check_date_order(join_d, expiry_d)
        return cls(
            validate_name(name),
            join_d,
            expiry_d,
            validate_dob(dob),
            validate_sex(sex),
            validate_phone(phone),
            validate_email(email),
            id,
            plan=validate_text(extra.get("plan"), "Plan", 100),
            address=validate_text(extra.get("address"), "Address", 300),
            rfid_tag=validate_text(extra.get("rfid_tag"), "RFID tag", 60),
            is_vip=to_bool(extra.get("is_vip"), False),
            ltv=to_int(extra.get("ltv") or 0, "Lifetime value", 0, 1_000_000_000),
            renewals_count=to_int(extra.get("renewals_count") or 0, "Renewals", 0, 100_000),
            last_check_in=validate_text(extra.get("last_check_in"), "Last check-in", 60),
            check_in_streak=validate_text(extra.get("check_in_streak") or "Active", "Check-in streak", 60),
            notes=validate_text(extra.get("notes"), "Notes", 1000),
            avatar_url=validate_text(extra.get("avatar_url"), "Avatar URL", 500),
        )

    @classmethod
    def from_row(cls, row):
        keys = set(row.keys())
        return cls(
            row["name"],
            date.fromisoformat(row["date_of_join"]),
            date.fromisoformat(row["date_of_expiry"]),
            date.fromisoformat(row["date_of_birth"]),
            row["sex"],
            row["phone"],
            row["email"],
            row["id"],
            plan=(row["plan"] if "plan" in keys and row["plan"] else ""),
            address=(row["address"] if "address" in keys and row["address"] else ""),
            rfid_tag=(row["rfid_tag"] if "rfid_tag" in keys and row["rfid_tag"] else ""),
            is_vip=bool(row["is_vip"]) if "is_vip" in keys and row["is_vip"] else False,
            ltv=int(row["ltv"]) if "ltv" in keys and row["ltv"] is not None else 0,
            renewals_count=int(row["renewals_count"]) if "renewals_count" in keys and row["renewals_count"] is not None else 0,
            last_check_in=(row["last_check_in"] if "last_check_in" in keys and row["last_check_in"] else ""),
            check_in_streak=(row["check_in_streak"] if "check_in_streak" in keys and row["check_in_streak"] else "Active"),
            notes=(row["notes"] if "notes" in keys and row["notes"] else ""),
            avatar_url=(row["avatar_url"] if "avatar_url" in keys and row["avatar_url"] else ""),
        )
