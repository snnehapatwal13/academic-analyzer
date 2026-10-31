"""The first platform owner of a fresh installation (scripts/create_owner.py)."""
import pytest
from sqlalchemy import select

from app import security as sec
from app.models import User
from scripts.create_owner import create_owner

PW = "a-long-enough-passphrase"


def test_creates_an_owner_who_can_sign_in(session):
    assert create_owner(session, "  Boss@School.TEST ", "The Boss", PW) == "created"
    session.commit()
    u = session.scalar(select(User).where(User.email == "boss@school.test"))
    assert u.is_super_admin and u.status == "active" and sec.verify_password(PW, u.password_hash)


def test_running_it_again_resets_the_password_and_unlocks(session):
    create_owner(session, "boss@school.test", "The Boss", PW)
    session.commit()
    u = session.scalar(select(User).where(User.email == "boss@school.test"))
    u.failed_logins = 5
    assert create_owner(session, "boss@school.test", "The Boss", "another-long-passphrase") == "updated"
    session.commit()
    assert u.failed_logins == 0 and sec.verify_password("another-long-passphrase", u.password_hash) and not sec.verify_password(PW, u.password_hash)


def test_refuses_a_weak_password_and_an_ordinary_users_email(session):
    with pytest.raises(ValueError, match="at least"):
        create_owner(session, "boss@school.test", "Boss", "short")
    session.add(User(email="teacher@school.test", name="T", password_hash=sec.hash_password(PW)))
    session.commit()
    with pytest.raises(ValueError, match="ordinary user"):
        create_owner(session, "teacher@school.test", "T", PW)
    assert session.scalar(select(User).where(User.email == "teacher@school.test")).is_super_admin is False
