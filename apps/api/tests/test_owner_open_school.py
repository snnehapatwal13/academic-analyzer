"""The platform owner can open any school as its admin, and go back to the platform (PLAN M1: super-admin 'choose a school')."""
import pytest
from sqlalchemy import select

from app.models import AuditLog
from tests.test_platform_schools import H, env, login  # noqa: F401  (the fixture: an owner, a school admin, school 1)

pytestmark = pytest.mark.real_auth


def test_owner_opens_a_school_as_its_admin_and_goes_back(env):
    client, Session = env
    login(client, "owner@x.test")
    assert client.get("/api/v1/academics/classes").status_code == 403             # at platform level: "Choose a school first"
    me = client.post("/api/v1/auth/switch-school", json=dict(school_id=1), headers=H)
    assert me.status_code == 200, me.text
    m = me.json()
    assert m["role"] == "school_admin" and m["school_id"] == 1 and m["school"] == "Greenfield School" and m["acting_as_owner"] is True
    assert m["user"]["is_super_admin"] is True
    assert client.get("/api/v1/academics/classes").status_code == 200              # the admin's own screens work
    assert client.post("/api/v1/auth/refresh", headers=H).status_code == 200       # staying in the school across a token refresh
    assert client.get("/api/v1/auth/me").json()["school_id"] == 1
    back = client.post("/api/v1/auth/switch-school", json=dict(school_id=None), headers=H).json()
    assert back["role"] == "super_admin" and back["school_id"] is None and back["acting_as_owner"] is False
    assert client.get("/api/v1/platform/schools").status_code == 200
    with Session() as s:
        assert s.scalar(select(AuditLog.action).where(AuditLog.action == "auth.owner_open_school")) == "auth.owner_open_school"


def test_opening_an_unknown_school_is_404(env):
    client, _ = env
    login(client, "owner@x.test")
    assert client.post("/api/v1/auth/switch-school", json=dict(school_id=999), headers=H).status_code == 404


def test_a_school_admin_cannot_open_another_school_or_the_platform(env):
    client, _ = env
    login(client, "admin@greenfield.test")
    assert client.post("/api/v1/auth/switch-school", json=dict(school_id=2), headers=H).status_code == 403
    assert client.post("/api/v1/auth/switch-school", json=dict(school_id=None), headers=H).status_code == 403
    assert client.get("/api/v1/auth/me").json()["role"] == "school_admin"
