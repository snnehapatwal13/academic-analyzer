"""M3 step 3: student logins, parents (guardians) and bulk invitations."""
from datetime import date, datetime, timedelta

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app import security as sec
from app.db import init_db
from app.main import app
from app.models import Class, Enrolment, Guardian, Invitation, Membership, School, Student, User
from app.services import mailer
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
P = "/api/v1/people"


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    mailer.OUTBOX.clear()
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add_all([School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)),
                   School(school_id=2, name="Lakeview", board="CBSE", academic_year_start=date(2026, 4, 1))])
        s.flush()
        for email, role, sid in (("admin@g.test", "school_admin", 1), ("teacher@g.test", "teacher", 1), ("admin@l.test", "school_admin", 2)):
            u = User(email=email, name=email.split("@")[0].title(), password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=sid, user_id=u.user_id, role=role))
        clone_template_to_school(s, 1, "CBSE", grade=10, academic_year="2026-27", school_name="x")
        clone_template_to_school(s, 2, "CBSE", grade=10, academic_year="2026-27", school_name="x")
        cid = s.scalar(select(Class.class_id).where(Class.school_id == 1))
        for i, n in enumerate(("Asha", "Bela")):
            st = Student(school_id=1, erp_student_ref="A%d" % (i + 1), name=n, admission_no="A%d" % (i + 1))
            s.add(st)
            s.flush()
            s.add(Enrolment(school_id=1, student_id=st.student_id, class_id=cid, academic_year="2026-27"))
        s.add(Student(school_id=2, erp_student_ref="A1", name="Chitra", admission_no="A1"))
        s.commit()
        ids = {n: s.scalar(select(Student.student_id).where(Student.school_id == 1, Student.name == n)) for n in ("Asha", "Bela")}
    e = type("Env", (), {})()
    e.Session, e.ids = Session, ids
    yield e


def client_as(email, password=PW):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=password)).status_code == 200
    return c


def token_in(mail):
    return mail.body.split("/invite/")[1].split()[0]


def accept(email, name_pw="a-good-long-password"):
    tok = token_in(next(m for m in reversed(mailer.OUTBOX) if m.to == email))
    c = TestClient(app)
    r = c.post("/api/v1/auth/accept-invitation", json=dict(token=tok, password=name_pw))
    assert r.status_code == 200, r.text
    return c


def test_student_login_is_invited_accepted_and_limited_to_one(env):
    admin = client_as("admin@g.test")
    asha = env.ids["Asha"]
    assert admin.get(P + "/students/%d/access" % asha).json()["student_login"]["status"] == "none"
    assert admin.post(P + "/students/%d/login" % asha, json=dict(email="Asha@Kids.test"), headers=H).status_code == 201
    acc = admin.get(P + "/students/%d/access" % asha).json()
    assert acc["student_login"] == dict(status="invited", name="Asha", email="asha@kids.test") and acc["student_invitation_id"]
    assert admin.post(P + "/students/%d/login" % asha, json=dict(email="other@kids.test"), headers=H).status_code == 409        # one invitation at a time
    kid = accept("asha@kids.test")
    me = kid.get("/api/v1/auth/me").json()
    assert me["role"] == "student" and me["student_id"] == asha
    assert admin.get(P + "/students/%d/access" % asha).json()["student_login"]["status"] == "active"
    r = admin.post(P + "/students/%d/login" % asha, json=dict(email="third@kids.test"), headers=H)
    assert r.status_code == 409 and "already has a student login" in r.json()["detail"]


def test_new_parent_is_invited_and_the_link_carries_the_relationship(env):
    admin = client_as("admin@g.test")
    asha = env.ids["Asha"]
    r = admin.post(P + "/students/%d/guardians" % asha, json=dict(email="rita@p.test", name="Rita", relationship="Mother"), headers=H)
    assert r.status_code == 201 and r.json() == dict(invited=True, linked=False, email="rita@p.test")
    assert "parent of Asha" in mailer.OUTBOX[-1].body
    acc = admin.get(P + "/students/%d/access" % asha).json()
    assert acc["guardians"] == [] and [(p["email"], p["relationship"]) for p in acc["pending_parents"]] == [("rita@p.test", "mother")]
    parent = accept("rita@p.test")
    assert parent.get("/api/v1/auth/me").json()["children"] == [dict(id=asha, name="Asha")]
    acc = admin.get(P + "/students/%d/access" % asha).json()
    assert [(g["email"], g["relationship"]) for g in acc["guardians"]] == [("rita@p.test", "mother")] and acc["pending_parents"] == []


def test_existing_parent_is_linked_to_a_second_child_without_email(env):
    admin = client_as("admin@g.test")
    asha, bela = env.ids["Asha"], env.ids["Bela"]
    admin.post(P + "/students/%d/guardians" % asha, json=dict(email="rita@p.test", name="Rita", relationship="mother"), headers=H)
    accept("rita@p.test")
    sent = len(mailer.OUTBOX)
    r = admin.post(P + "/students/%d/guardians" % bela, json=dict(email="RITA@p.test", relationship="mother"), headers=H)
    assert r.status_code == 201 and r.json()["linked"] and not r.json()["invited"] and len(mailer.OUTBOX) == sent         # no email
    parent = client_as("rita@p.test", "a-good-long-password")
    assert {c["name"] for c in parent.get("/api/v1/auth/me").json()["children"]} == {"Asha", "Bela"}
    r = admin.post(P + "/students/%d/guardians" % bela, json=dict(email="rita@p.test"), headers=H)
    assert r.status_code == 409 and "already linked" in r.json()["detail"]


def test_a_new_parent_invited_for_two_children_keeps_both_invitations(env):
    admin = client_as("admin@g.test")
    asha, bela = env.ids["Asha"], env.ids["Bela"]
    admin.post(P + "/students/%d/guardians" % asha, json=dict(email="rita@p.test", name="Rita", relationship="mother"), headers=H)
    admin.post(P + "/students/%d/guardians" % bela, json=dict(email="rita@p.test", name="Rita", relationship="mother"), headers=H)
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(Invitation).where(Invitation.revoked_at.is_(None))) == 2          # the second did not cancel the first
    parent = accept("rita@p.test")                                                                                          # accepts the Bela link
    assert [c["name"] for c in parent.get("/api/v1/auth/me").json()["children"]] == ["Bela"]
    first = token_in(next(m for m in mailer.OUTBOX if m.to == "rita@p.test"))
    again = TestClient(app).post("/api/v1/auth/accept-invitation", json=dict(token=first))
    assert again.status_code == 200                                                                                         # existing account, no password needed
    assert {c["name"] for c in again.json()["children"]} == {"Asha", "Bela"}


def test_validation_unlink_and_cancel(env):
    admin = client_as("admin@g.test")
    asha = env.ids["Asha"]
    post = lambda **b: admin.post(P + "/students/%d/guardians" % asha, json=b, headers=H)  # noqa: E731
    assert post(email="no-at-sign", name="X").status_code == 422
    assert post(email="x@p.test", name="X", relationship="uncle").status_code == 422
    assert post(email="x@p.test", name="  ").status_code == 422
    assert admin.post(P + "/students/999999/guardians", json=dict(email="x@p.test", name="X"), headers=H).status_code == 404
    post(email="rita@p.test", name="Rita")
    inv = admin.get(P + "/students/%d/access" % asha).json()["pending_parents"][0]
    assert admin.delete(P + "/invitations/%d" % inv["invitation_id"], headers=H).status_code == 200
    assert admin.get(P + "/students/%d/access" % asha).json()["pending_parents"] == []
    assert admin.delete(P + "/invitations/%d" % inv["invitation_id"], headers=H).status_code == 404
    tok = token_in(mailer.OUTBOX[-1])
    assert TestClient(app).get("/api/v1/auth/invitation/" + tok).status_code == 404                                         # cancelled link is dead
    post(email="rita@p.test", name="Rita")
    accept("rita@p.test")
    g = admin.get(P + "/students/%d/access" % asha).json()["guardians"][0]
    assert admin.delete(P + "/guardians/%d" % g["guardian_id"], headers=H).status_code == 200
    assert admin.get(P + "/students/%d/access" % asha).json()["guardians"] == []
    with env.Session() as s:
        assert s.scalar(select(User).where(User.email == "rita@p.test")) is not None                                        # the account stays
    assert admin.delete(P + "/guardians/%d" % g["guardian_id"], headers=H).status_code == 404


def test_expired_invitations_are_not_listed_as_waiting(env):
    admin = client_as("admin@g.test")
    asha = env.ids["Asha"]
    admin.post(P + "/students/%d/guardians" % asha, json=dict(email="rita@p.test", name="Rita"), headers=H)
    with env.Session() as s:
        s.query(Invitation).update({Invitation.expires_at: datetime.utcnow() - timedelta(days=1)})
        s.commit()
    assert admin.get(P + "/students/%d/access" % asha).json()["pending_parents"] == []


def test_bulk_preview_sends_nothing_and_reports_each_row(env):
    admin = client_as("admin@g.test")
    admin.post(P + "/students/%d/guardians" % env.ids["Bela"], json=dict(email="old@p.test", name="Old", relationship="father"), headers=H)
    accept("old@p.test")
    mailer.OUTBOX.clear()
    text = ("Admission No,Role,Name,Email,Relationship\n"
            "A1,student,Asha,asha@k.test,\n"             # invite
            "A1,parent,Rita,rita@p.test,mother\n"        # invite
            "A1,parent,Old Parent,old@p.test,father\n"   # existing parent: link, no email
            "A9,parent,Nobody,n@p.test,mother\n"         # no such student
            "A2,teacher,Tia,t@p.test,\n"                 # bad role
            "A2,parent,,x@p.test,\n"                     # name missing
            "A2,parent,Bad,not-an-email,\n"              # bad email
            "A2,parent,Odd,odd@p.test,uncle\n"           # bad relationship
            "A1,parent,Rita again,rita@p.test,mother\n"  # repeats line 3
            "A2,parent,Old Parent,old@p.test,father\n")  # already linked to Bela
    r = admin.post(P + "/invitations/import/preview", json=dict(csv=text), headers=H).json()
    assert r["counts"] == dict(invite=2, link=1, error=7) and not r["sent"] and mailer.OUTBOX == []
    by = {x["line"]: x for x in r["rows"]}
    assert [by[i]["status"] for i in (2, 3, 4)] == ["invite", "invite", "link"]
    assert "No student has admission number A9" in by[5]["errors"][0]
    assert "Role must be student or parent" in by[6]["errors"][0]
    assert "Name is required" in by[7]["errors"][0]
    assert "valid email" in by[8]["errors"][0]
    assert "Relationship must be one of" in by[9]["errors"][0]
    assert "earlier line" in by[10]["errors"][0]
    assert "already linked to Bela" in by[11]["errors"][0]


def test_bulk_send_invites_links_and_skips_bad_rows(env):
    admin = client_as("admin@g.test")
    admin.post(P + "/students/%d/guardians" % env.ids["Bela"], json=dict(email="old@p.test", name="Old"), headers=H)
    accept("old@p.test")
    mailer.OUTBOX.clear()
    text = "admission_no,role,name,email,relationship\nA1,student,Asha,asha@k.test,\nA1,parent,Rita,rita@p.test,mother\nA1,parent,Old,old@p.test,father\nA9,parent,X,x@p.test,\n"
    r = admin.post(P + "/invitations/import/send", json=dict(csv=text), headers=H).json()
    assert r["sent"] and r["counts"] == dict(invite=2, link=1, error=1)
    assert sorted(m.to for m in mailer.OUTBOX) == ["asha@k.test", "rita@p.test"]                                            # the linked parent got no email
    acc = admin.get(P + "/students/%d/access" % env.ids["Asha"]).json()
    assert acc["student_login"]["status"] == "invited" and [g["email"] for g in acc["guardians"]] == ["old@p.test"]
    assert [p["email"] for p in acc["pending_parents"]] == ["rita@p.test"]
    again = admin.post(P + "/invitations/import/send", json=dict(csv=text), headers=H).json()
    assert again["counts"]["error"] >= 2                                                                                    # the student invitation and the link now conflict


def test_bulk_file_level_errors_and_template(env):
    admin = client_as("admin@g.test")
    r = admin.post(P + "/invitations/import/preview", json=dict(csv="a,b\n1,2\n"), headers=H)
    assert r.status_code == 422 and "admission_no, role, name, email" in r.json()["detail"]
    big = "admission_no,role,name,email\n" + "".join("A1,parent,P%d,p%d@x.test\n" % (i, i) for i in range(501))
    assert admin.post(P + "/invitations/import/preview", json=dict(csv=big), headers=H).status_code == 413
    assert admin.get(P + "/invitations/template").text.startswith("admission_no,role,name,email,relationship")


def test_permissions_and_school_isolation(env):
    admin, teacher, other = client_as("admin@g.test"), client_as("teacher@g.test"), client_as("admin@l.test")
    asha = env.ids["Asha"]
    for method, path, body in (("get", "/students/%d/access" % asha, None), ("post", "/students/%d/login" % asha, dict(email="a@b.test")),
                               ("post", "/students/%d/guardians" % asha, dict(email="a@b.test", name="A")), ("delete", "/guardians/1", None),
                               ("delete", "/invitations/1", None), ("post", "/invitations/import/send", dict(csv="x")), ("post", "/invitations/import/preview", dict(csv="x"))):
        r = getattr(teacher, method)(P + path, **({"json": body, "headers": H} if body is not None else {"headers": H}))
        assert r.status_code == 403, (method, path, r.status_code)
    assert TestClient(app).get(P + "/students/%d/access" % asha).status_code == 401
    assert other.get(P + "/students/%d/access" % asha).status_code == 404
    assert other.post(P + "/students/%d/guardians" % asha, json=dict(email="a@b.test", name="A"), headers=H).status_code == 404
    admin.post(P + "/students/%d/guardians" % asha, json=dict(email="rita@p.test", name="Rita"), headers=H)
    inv = admin.get(P + "/students/%d/access" % asha).json()["pending_parents"][0]["invitation_id"]
    assert other.delete(P + "/invitations/%d" % inv, headers=H).status_code == 404
    r = other.post(P + "/invitations/import/preview", json=dict(csv="admission_no,role,name,email\nA2,parent,X,x@p.test\n"), headers=H).json()
    assert "No student has admission number A2" in r["rows"][0]["errors"][0]                                                  # Greenfield's Bela is invisible to Lakeview
