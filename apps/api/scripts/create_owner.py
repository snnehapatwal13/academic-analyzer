"""Create (or reset) the platform owner: the one account that is not tied to a school and creates schools at /platform.

    python -m scripts.create_owner --email you@example.org --name "Your Name"      # asks for the password
    OWNER_PASSWORD=... python -m scripts.create_owner --email ... --name ...        # non-interactive (e.g. a deploy script)

In Docker:  docker compose --env-file infra/.env -f infra/docker-compose.yml exec -it api python -m scripts.create_owner --email ... --name ...
Running it again for an existing owner changes that account's password.
"""
from __future__ import annotations

import argparse
import getpass
import os
import sys

from sqlalchemy import select

from app import security as sec
from app.db import get_engine, init_db, session_scope
from app.models import User


def create_owner(session, email: str, name: str, password: str) -> str:
    """Returns 'created' or 'updated'. Raises ValueError for a weak password or an email that belongs to an ordinary user."""
    problem = sec.password_problem(password)
    if problem:
        raise ValueError(problem)
    email = email.strip().lower()
    user = session.scalar(select(User).where(User.email == email))
    if user is None:
        session.add(User(email=email, name=name.strip(), password_hash=sec.hash_password(password), is_super_admin=True, status="active"))
        return "created"
    if not user.is_super_admin:
        raise ValueError("%s is an ordinary user's account; use a different email for the platform owner." % email)
    user.password_hash = sec.hash_password(password)
    user.name, user.status = name.strip() or user.name, "active"
    user.failed_logins, user.locked_until = 0, None
    return "updated"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--email", required=True)
    ap.add_argument("--name", required=True)
    a = ap.parse_args()
    password = os.environ.get("OWNER_PASSWORD") or getpass.getpass("Password: ")
    if not os.environ.get("OWNER_PASSWORD") and getpass.getpass("Again: ") != password:
        print("The passwords differ.", file=sys.stderr)
        return 1
    init_db(get_engine())
    try:
        with session_scope(bypass=True) as s:
            print("platform owner %s: %s" % (a.email.strip().lower(), create_owner(s, a.email, a.name, password)))
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
