"""Offline password tools (run on the server machine).

    python manage_auth.py set owner         # set/reset the Owner password
    python manage_auth.py set employee      # set/reset the Employee password
    python manage_auth.py hash              # print a hash to paste into .env as
                                            #   OWNER_PASSWORD_HASH / EMPLOYEE_PASSWORD_HASH
    python manage_auth.py logout-all        # invalidate every active session

Use `set owner` if the Owner password is forgotten (the web UI can only change
it when you already know the current one). Needs access to the machine, so it
is not a remote back door.
"""
import getpass
import sys

import auth
import database as db


def _prompt_new() -> str:
    first = getpass.getpass("New password: ")
    if first != getpass.getpass("Repeat password: "):
        raise SystemExit("Passwords do not match. Nothing was changed.")
    return first


def main(argv) -> None:
    if len(argv) < 2 or argv[1] not in ("set", "hash", "logout-all"):
        raise SystemExit(__doc__)
    db.init_db()
    cmd = argv[1]
    try:
        if cmd == "set":
            if len(argv) != 3 or argv[2] not in auth.ROLES:
                raise SystemExit("Usage: python manage_auth.py set owner|employee")
            auth.set_password(argv[2], _prompt_new())
            db.delete_role_sessions(argv[2])      # sign that role out everywhere
            print(f"{argv[2].capitalize()} password updated; existing {argv[2]} sessions were ended.")
        elif cmd == "hash":
            password = _prompt_new()
            auth.validate_new_password(password)
            print(auth.hash_password(password))
        else:
            for role in auth.ROLES:
                db.delete_role_sessions(role)
            print("All sessions ended.")
    except auth.AuthError as exc:
        raise SystemExit(f"Error: {exc}")


if __name__ == "__main__":
    main(sys.argv)
