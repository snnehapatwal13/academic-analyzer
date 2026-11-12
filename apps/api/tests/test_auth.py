"""Real authentication: sign-in, sessions, invitations, password reset, roles and school scoping."""
from datetime import datetime, timedelta

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app import security as sec
from app.db import init_db
from app.main import app
from app.models import AuditLog, Guardian, Invitation, Membership, RefreshToken, School, Student, User
from app.services import auth as svc
from app.services import mailer

PW = "correct-horse-battery"
CSRF = {"X-Requested-With": "fetch"}


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    mailer.OUTBOX.clear()
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        from datetime import date
        s.add_all([School(school_id=1, name="Greenfield School", board="CBSE", academic_year_start=date(2026, 4, 1)),
                   School(school_id=2, name="Lakeview School", board="ICSE", academic_year_start=date(2026, 4, 1))])
        s.flush()
        s.add_all([Student(student_id=11, school_id=1, erp_student_ref="a", name="Asha", admission_no="A1"),
                   Student(student_id=12, school_id=1, erp_student_ref="b", name="Bela", admission_no="A2"),
                   Student(student_id=21, school_id=2, erp_student_ref="c", name="Chitra", admission_no="B1")])
        s.commit()

        def make(email, name, role, school=1, student=None, super_admin=False):
            u = User(email=email, name=name, password_hash=sec.hash_password(PW), is_super_admin=super_admin)
            s.add(u)
            s.flush()
            if role:
                s.add(Membership(school_id=school, user_id=u.user_id, role=role, student_id=student))
            s.commit()
            return u
        make("admin@greenfield.test", "Priya Admin", "school_admin")
        make("teacher@greenfield.test", "Kavita Rao", "teacher")
        make("asha@greenfield.test", "Asha", "student", student=11)
        parent = make("parent@greenfield.test", "Asha's Mother", "parent")
        s.add(Guardian(school_id=1, user_id=parent.user_id, student_id=11))
        make("root@platform.test", "Platform Owner", None, super_admin=True)
        s.commit()
    yield TestClient(app), Session
    mailer.OUTBOX.clear()


def login(c, email, password=PW, **kw):
    return c.post("/api/v1/auth/login", json=dict(email=email, password=password, **kw))


def fresh(c):
    c.cookies.clear()


# ----------------------------------------------------------------- sign in
def test_login_sets_httponly_cookies_and_returns_the_profile(env):
    c, _ = env
    r = login(c, "Teacher@Greenfield.test")                     # email is case-insensitive
    assert r.status_code == 200
    body = r.json()
    assert body["role"] == "teacher" and body["school"] == "Greenfield School" and body["user"]["email"] == "teacher@greenfield.test"
    cookies = r.headers.get_list("set-cookie")
    assert any(x.startswith("access_token=") and "HttpOnly" in x and "SameSite=lax" in x for x in cookies)
    assert any(x.startswith("refresh_token=") and "HttpOnly" in x for x in cookies)
    assert c.get("/api/v1/auth/me").json()["user"]["name"] == "Kavita Rao"


def test_wrong_password_and_unknown_email_look_the_same(env):
    c, _ = env
    a = login(c, "teacher@greenfield.test", "wrong-password-1")
    b = login(c, "nobody@nowhere.test", "wrong-password-1")
    assert a.status_code == b.status_code == 401 and a.json() == b.json() == {"detail": "Incorrect email or password."}


def test_five_failures_lock_the_account_and_a_reset_unlocks_it(env):
    c, S = env
    for _ in range(5):
        assert login(c, "teacher@greenfield.test", "wrong-password-1").status_code == 401
    r = login(c, "teacher@greenfield.test")                     # even the right password is refused while locked
    assert r.status_code == 423 and "Too many failed attempts" in r.json()["detail"]
    with S() as s:
        u = s.scalar(select(User).where(User.email == "teacher@greenfield.test"))
        u.locked_until = datetime.utcnow() - timedelta(minutes=1)     # lock expires on its own
        s.commit()
    assert login(c, "teacher@greenfield.test").status_code == 200


def test_unlinked_user_and_disabled_user_cannot_sign_in(env):
    c, S = env
    with S() as s:
        s.add(User(email="lonely@x.test", name="Lonely", password_hash=sec.hash_password(PW)))
        u = s.scalar(select(User).where(User.email == "asha@greenfield.test"))
        u.status = "disabled"
        s.commit()
    assert login(c, "lonely@x.test").status_code == 403
    assert login(c, "asha@greenfield.test").status_code == 401


def test_protected_routes_need_a_session_and_the_header_stub_is_off(env):
    c, _ = env
    assert c.get("/api/v1/classes").status_code == 401
    assert c.get("/api/v1/classes", headers={"X-Role": "admin", "X-School-Id": "1"}).status_code == 401      # the v1 stub is disabled
    assert c.get("/api/v1/auth/me").status_code == 401
    assert c.get("/api/v1/classes", headers={"Authorization": "Bearer not-a-token"}).status_code == 401


def test_bearer_token_works_without_cookies_or_csrf_header(env):
    c, _ = env
    token = login(c, "admin@greenfield.test").cookies["access_token"]
    fresh(c)
    assert c.get("/api/v1/classes", headers={"Authorization": "Bearer " + token}).status_code == 200


def test_expired_token_is_rejected(env):
    c, S = env
    with S() as s:
        uid = s.scalar(select(User.user_id).where(User.email == "teacher@greenfield.test"))
    old = sec.make_access_token(uid, 1, "teacher", now=datetime.utcnow() - timedelta(hours=1))
    r = c.get("/api/v1/classes", headers={"Authorization": "Bearer " + old})
    assert r.status_code == 401 and "expired" in r.json()["detail"]


def test_cookie_writes_need_the_csrf_header(env):
    c, _ = env
    login(c, "admin@greenfield.test")
    body = dict(email="new@greenfield.test", name="New Teacher", role="teacher")
    assert c.post("/api/v1/auth/invite", json=body).status_code == 403
    assert c.post("/api/v1/auth/invite", json=body, headers=CSRF).status_code == 201


# ---------------------------------------------------------------- sessions
def test_refresh_rotates_and_reusing_an_old_token_kills_the_session(env):
    c, S = env
    r = login(c, "teacher@greenfield.test")
    old = r.cookies["refresh_token"]
    assert c.post("/api/v1/auth/refresh").status_code == 403                 # no CSRF header
    ok = c.post("/api/v1/auth/refresh", headers=CSRF)
    assert ok.status_code == 200
    new = c.cookies["refresh_token"]
    assert new != old
    # an attacker replays the rotated token
    fresh(c)
    c.cookies.set("refresh_token", old)
    bad = c.post("/api/v1/auth/refresh", headers=CSRF)
    assert bad.status_code == 401 and "refresh_token=" in bad.headers.get("set-cookie", "")         # cookies are cleared
    # the legitimate holder's newer token is dead too
    fresh(c)
    c.cookies.set("refresh_token", new)
    assert c.post("/api/v1/auth/refresh", headers=CSRF).status_code == 401
    with S() as s:
        assert "auth.refresh_reuse" in [a.action for a in s.scalars(select(AuditLog))]


def test_logout_ends_the_session_and_logout_all_ends_every_device(env):
    c, S = env
    login(c, "teacher@greenfield.test")
    assert c.post("/api/v1/auth/logout", headers=CSRF).status_code == 200
    assert c.cookies.get("refresh_token") is None
    login(c, "teacher@greenfield.test")
    phone = TestClient(app)
    login(phone, "teacher@greenfield.test")
    assert c.post("/api/v1/auth/logout-all", headers=CSRF).status_code == 200
    phone_token = phone.cookies.get("refresh_token")
    assert phone.post("/api/v1/auth/refresh", headers=CSRF).status_code == 401
    with S() as s:
        assert s.scalar(select(sqlalchemy.func.count()).select_from(RefreshToken).where(RefreshToken.revoked_at.is_(None))) == 0


def test_removing_a_membership_takes_effect_immediately(env):
    c, S = env
    login(c, "teacher@greenfield.test")
    assert c.get("/api/v1/classes").status_code == 200
    with S() as s:
        m = s.scalar(select(Membership).join(User, User.user_id == Membership.user_id).where(User.email == "teacher@greenfield.test"))
        m.status = "disabled"
        s.commit()
    assert c.get("/api/v1/classes").status_code == 401


# ------------------------------------------------------------------- roles
def test_roles_decide_what_you_can_reach(env):
    c, _ = env
    login(c, "teacher@greenfield.test")
    assert c.get("/api/v1/classes").status_code == 200
    assert c.post("/api/v1/auth/invite", json=dict(email="x@y.test", name="X", role="teacher"), headers=CSRF).status_code == 403   # admin only
    assert c.put("/api/v1/config", json={"overrides": {}}, headers=CSRF).status_code == 403
    fresh(c)
    login(c, "asha@greenfield.test")
    assert c.get("/api/v1/classes").status_code == 403                       # staff only
    assert c.get("/api/v1/students/11/predictions").status_code == 200       # herself
    assert c.get("/api/v1/students/12/predictions").status_code == 403       # a classmate
    assert c.get("/api/v1/students/21/predictions").status_code == 403       # another school's student


def test_parent_sees_only_linked_children(env):
    c, _ = env
    r = login(c, "parent@greenfield.test")
    assert [ch["name"] for ch in r.json()["children"]] == ["Asha"]
    assert c.get("/api/v1/students/11/predictions").status_code == 200
    assert c.get("/api/v1/students/12/predictions").status_code == 403
    assert c.get("/api/v1/students/11/predictions", headers={"X-Student-Id": "12"}).status_code == 403    # cannot pick a child that is not theirs


def test_a_teacher_cannot_cross_into_another_school(env):
    c, _ = env
    login(c, "teacher@greenfield.test")
    assert c.get("/api/v1/students/21/predictions").status_code == 404       # exists, but in Lakeview


def test_super_admin_has_no_school_until_one_is_chosen(env):
    c, _ = env
    r = login(c, "root@platform.test")
    assert r.status_code == 200 and r.json()["role"] == "super_admin" and r.json()["school_id"] is None
    assert c.get("/api/v1/classes").status_code == 403


# ------------------------------------------------------------- invitations
def invite(c, **kw):
    body = dict(email="newteacher@greenfield.test", name="Nisha Teacher", role="teacher")
    body.update(kw)
    return c.post("/api/v1/auth/invite", json=body, headers=CSRF)


def token_from_outbox():
    return mailer.OUTBOX[-1].body.split("/invite/")[1].split()[0]


def test_invite_accept_and_sign_in(env):
    c, S = env
    login(c, "admin@greenfield.test")
    assert invite(c).status_code == 201
    mail = mailer.OUTBOX[-1]
    assert mail.to == "newteacher@greenfield.test" and "Greenfield School" in mail.subject
    tok = token_from_outbox()
    fresh(c)
    info = c.get("/api/v1/auth/invitation/" + tok).json()
    assert info == dict(email="newteacher@greenfield.test", name="Nisha Teacher", role="teacher", school="Greenfield School", has_account=False)
    assert c.post("/api/v1/auth/accept-invitation", json=dict(token=tok, password="short")).status_code == 422
    r = c.post("/api/v1/auth/accept-invitation", json=dict(token=tok, password="a-good-long-password"))
    assert r.status_code == 200 and r.json()["role"] == "teacher" and "access_token" in r.cookies
    assert c.get("/api/v1/classes").status_code == 200                          # signed in straight away
    assert c.post("/api/v1/auth/accept-invitation", json=dict(token=tok, password="a-good-long-password")).status_code == 410     # single use
    fresh(c)
    assert login(c, "newteacher@greenfield.test", "a-good-long-password").status_code == 200
    with S() as s:
        raw = s.scalar(select(Invitation))
        assert raw.token_hash != tok and tok not in raw.token_hash                # only a hash is stored


def test_invitation_rules(env):
    c, S = env
    login(c, "admin@greenfield.test")
    assert invite(c, role="superhero").status_code == 422
    assert invite(c, email="not-an-email").status_code == 422
    assert invite(c, role="student").status_code == 422                          # needs a student record
    assert invite(c, role="student", student_id=21, email="s@x.test").status_code == 404     # another school's student
    assert invite(c, email="teacher@greenfield.test").status_code == 409         # already a teacher here
    assert invite(c, role="student", student_id=12, email="bela@greenfield.test").status_code == 201
    first = token_from_outbox()
    assert invite(c, role="student", student_id=12, email="bela@greenfield.test").status_code == 201
    fresh(c)
    assert c.get("/api/v1/auth/invitation/" + first).status_code == 404          # a newer invitation replaces the older one
    with S() as s:
        i = s.scalar(select(Invitation).where(Invitation.revoked_at.is_(None)))
        i.expires_at = datetime.utcnow() - timedelta(days=1)
        s.commit()
    assert c.get("/api/v1/auth/invitation/" + token_from_outbox()).status_code == 410


def test_student_and_parent_invitations_link_the_right_records(env):
    c, S = env
    login(c, "admin@greenfield.test")
    invite(c, role="student", student_id=12, email="bela@greenfield.test", name="Bela")
    t1 = token_from_outbox()
    invite(c, role="parent", student_id=12, email="bela.parent@greenfield.test", name="Bela's Father")
    t2 = token_from_outbox()
    fresh(c)
    c.post("/api/v1/auth/accept-invitation", json=dict(token=t1, password="a-good-long-password"))
    assert c.get("/api/v1/students/12/predictions").status_code == 200
    assert c.get("/api/v1/students/11/predictions").status_code == 403
    fresh(c)
    r = c.post("/api/v1/auth/accept-invitation", json=dict(token=t2, password="a-good-long-password"))
    assert [x["id"] for x in r.json()["children"]] == [12]
    assert c.get("/api/v1/students/12/predictions").status_code == 200 and c.get("/api/v1/students/11/predictions").status_code == 403


def test_one_person_in_two_schools_can_switch(env):
    c, S = env
    login(c, "admin@greenfield.test")
    fresh(c)
    # Lakeview invites the Greenfield teacher too
    with S() as s:
        svc.invite(s, 2, None, "teacher@greenfield.test", "Kavita Rao", "teacher")
        s.commit()
    tok = token_from_outbox()
    r = c.post("/api/v1/auth/accept-invitation", json=dict(token=tok))          # existing account: no new password needed
    assert r.status_code == 200 and r.json()["school_id"] == 2
    assert {m["school_id"] for m in r.json()["memberships"]} == {1, 2}
    assert login(c, "teacher@greenfield.test", PW).status_code == 200 and c.get("/api/v1/auth/me").json()["school_id"] == 1   # first school by default
    sw = c.post("/api/v1/auth/switch-school", json={"school_id": 2}, headers=CSRF)
    assert sw.status_code == 200 and sw.json()["school"] == "Lakeview School"
    # now working in Lakeview: student 21 is in this school but the teacher has no assignment there (403, not 404); Greenfield's student is invisible (404)
    assert c.get("/api/v1/students/21/predictions").status_code == 403
    assert c.get("/api/v1/students/11/predictions").status_code == 404
    assert c.post("/api/v1/auth/switch-school", json={"school_id": 99}, headers=CSRF).status_code == 403


# ---------------------------------------------------------- password reset
def test_forgot_and_reset_password(env):
    c, S = env
    login(c, "teacher@greenfield.test")
    a = c.post("/api/v1/auth/forgot-password", json={"email": "teacher@greenfield.test"})
    b = c.post("/api/v1/auth/forgot-password", json={"email": "ghost@nowhere.test"})
    assert a.status_code == b.status_code == 202 and a.json() == b.json()
    assert [m.to for m in mailer.OUTBOX] == ["teacher@greenfield.test"]          # nothing sent to the unknown address
    tok = mailer.OUTBOX[-1].body.split("/reset-password/")[1].split()[0]
    assert c.post("/api/v1/auth/reset-password", json=dict(token=tok, password="weak")).status_code == 422
    assert c.post("/api/v1/auth/reset-password", json=dict(token=tok, password="a-brand-new-password")).status_code == 200
    assert c.post("/api/v1/auth/reset-password", json=dict(token=tok, password="another-new-password")).status_code == 410    # single use
    assert c.post("/api/v1/auth/refresh", headers=CSRF).status_code == 401       # the old session was signed out everywhere
    fresh(c)
    assert login(c, "teacher@greenfield.test").status_code == 401
    assert login(c, "teacher@greenfield.test", "a-brand-new-password").status_code == 200


def test_change_password_needs_the_current_one(env):
    c, _ = env
    login(c, "teacher@greenfield.test")
    assert c.post("/api/v1/auth/change-password", json=dict(current_password="nope-nope-nope", new_password="a-brand-new-password"), headers=CSRF).status_code == 403
    assert c.post("/api/v1/auth/change-password", json=dict(current_password=PW, new_password="a-brand-new-password"), headers=CSRF).status_code == 200
    fresh(c)
    assert login(c, "teacher@greenfield.test", "a-brand-new-password").status_code == 200


def test_password_rules_and_hashing():
    assert sec.password_problem("short") and sec.password_problem("aaaaaaaaaaaa") and sec.password_problem("password123")
    assert sec.password_problem("a perfectly fine passphrase") is None
    h = sec.hash_password("x" * 12)
    assert h.startswith("$argon2") and "x" * 12 not in h and sec.verify_password("x" * 12, h) and not sec.verify_password("y" * 12, h)
    assert not sec.verify_password("anything", None)


# ----------------------------------------------------------------- audit
def test_state_changes_and_sign_ins_are_audited(env):
    c, S = env
    login(c, "teacher@greenfield.test", "wrong-password-1")
    login(c, "admin@greenfield.test")
    invite(c)
    c.get("/api/v1/classes")
    with S() as s:
        rows = list(s.scalars(select(AuditLog).order_by(AuditLog.audit_id)))
    actions = [r.action for r in rows]
    assert "auth.login_failed" in actions and "auth.login" in actions and "invitation.sent" in actions
    assert not any(a == "GET /api/v1/classes" for a in actions)                       # reads are not audited
    sent = next(r for r in rows if r.action == "invitation.sent")
    assert sent.actor == "admin@greenfield.test" and sent.school_id == 1 and sent.detail == {"email": "newteacher@greenfield.test", "role": "teacher"}
    assert "password" not in str([r.detail for r in rows]).lower()


def test_audit_middleware_records_who_changed_what(env):
    c, S = env
    login(c, "admin@greenfield.test")
    r = c.put("/api/v1/students/11/target", json={"target": 80}, headers=CSRF)
    with S() as s:
        row = s.scalar(select(AuditLog).where(AuditLog.action == "PUT /api/v1/students/11/target"))
        admin = s.scalar(select(User).where(User.email == "admin@greenfield.test"))
    assert row is not None and row.user_id == admin.user_id and row.school_id == 1 and row.status == r.status_code
