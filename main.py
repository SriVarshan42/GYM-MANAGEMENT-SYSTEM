"""Gym Membership Manager - CLI.  Run: python main.py"""
import dataclasses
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
    if e is None:
        return m.Member(name, join, expiry, dob, sex, phone, email)
    # Update in place: keep plan, LTV, renewals, notes, address, RFID... untouched.
    return dataclasses.replace(e, name=name, date_of_join=join, date_of_expiry=expiry,
                               date_of_birth=dob, sex=sex, phone=phone, email=email)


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
