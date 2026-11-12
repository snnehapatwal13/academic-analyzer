"""M6 step 2: the teacher dashboard (one call, scoped to what the caller may see)."""
from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models import Assessment, AuditLog, Intervention, PerformanceRecord, PredictionRecord, Subject, Topic
from tests.test_scope import V, client_as, env  # noqa: F401  (the school, sections, teachers, parent and students with predictions)

pytestmark = pytest.mark.real_auth
D = V + "/workspace/classes/%d/dashboard"
T0 = datetime(2026, 10, 1)


def dash(client, env, grade=10, **params):
    r = client.get(D % env.cls[grade], params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_cards_and_who_needs_attention(env):
    with env.Session() as s:
        for name, risk in (("Asha", "High"), ("Chitra", "Low")):
            p = s.scalar(select(PredictionRecord).where(PredictionRecord.student_id == env.stu[name]))
            p.risk = risk
        s.commit()
    d = dash(client_as("admin"), env)
    assert d["class"]["grade"] == 10 and d["section"] is None
    assert (d["summary"]["students"], d["summary"]["high"], d["summary"]["medium"], d["summary"]["low"]) == (3, 1, 1, 1)
    assert [r["name"] for r in d["needs_attention"]] == ["Asha", "Bela"]                      # Low-risk Chitra is not "needing attention"; High before Medium
    assert d["needs_attention"][0]["risk"] == "High" and d["needs_attention"][0]["gap_to_target"] > 0


def test_risk_by_subject_counts_each_students_subject_prediction(env):
    with env.Session() as s:
        maths = s.scalar(select(Subject.subject_id).where(Subject.class_id == env.cls[10], Subject.name == "Mathematics"))
        for name, risk in (("Asha", "High"), ("Bela", "Medium")):
            s.add(PredictionRecord(school_id=1, student_id=env.stu[name], subject_id=maths, predicted=50, low=45, high=55, confidence="Medium", risk=risk,
                                   factors={}, as_of=T0, config_version=1))
        s.commit()
    rows = {r["subject"]: r for r in dash(client_as("admin"), env)["risk_by_subject"]}
    assert (rows["Mathematics"]["high"], rows["Mathematics"]["medium"], rows["Mathematics"]["low"], rows["Mathematics"]["no_data"]) == (1, 1, 0, 1)
    assert rows["Science"]["no_data"] == 3 and len(rows) == 4


def test_weakest_topics_are_the_lowest_class_averages(env):
    with env.Session() as s:
        from app.models import Domain
        topics = [t.topic_id for t in s.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).join(Subject, Subject.subject_id == Domain.subject_id)
                                                .where(Subject.class_id == env.cls[10]).order_by(Topic.topic_id).limit(3))]
        for name, pcts in (("Asha", (30, 90, 60)), ("Bela", (50, 80, 20)), ("Chitra", (40, 70, 55))):
            for tid, pct in zip(topics, pcts):
                s.add(PerformanceRecord(school_id=1, student_id=env.stu[name], level="topic", level_ref=tid, pct=pct, band="x", n_assessments=2, as_of=T0, config_version=1))
        s.commit()
    w = dash(client_as("admin"), env)["weakest_topics"]
    assert [x["average"] for x in w] == [40.0, 45.0, 80.0]                                      # lowest first: (30+50+40)/3, (60+20+55)/3, (90+80+70)/3
    assert [x["below"] for x in w] == [1, 1, 0] and w[0]["students"] == 3 and w[0]["subject"] and w[0]["topic"]      # students under the 40% band


def test_trend_carries_each_students_latest_prediction_forward(env):
    with env.Session() as s:
        s.add(PredictionRecord(school_id=1, student_id=env.stu["Asha"], subject_id=None, predicted=80, low=75, high=85, confidence="Medium", risk="Low",
                               factors={}, as_of=datetime(2026, 10, 10), config_version=1))
        s.commit()
    t = dash(client_as("admin"), env)["trend"]
    assert [p["date"] for p in t] == ["2026-10-01", "2026-10-10"]
    assert t[0]["predicted_average"] == 64.7 and t[0]["students"] == 3                         # (64 + 64 + 66) / 3
    assert t[1]["predicted_average"] == 70.0 and t[1]["students"] == 3                         # Asha's 80, the others carried forward


def test_schedule_lists_upcoming_overdue_and_loop_items_in_date_order(env):
    today = date.today()
    with env.Session() as s:
        maths = s.scalar(select(Subject.subject_id).where(Subject.class_id == env.cls[10], Subject.name == "Mathematics"))
        from app.models import AssessmentType
        ut = s.scalar(select(AssessmentType.type_id).where(AssessmentType.school_id == 1, AssessmentType.name == "Unit test"))
        mk = lambda title, d, status="draft": Assessment(school_id=1, class_id=env.cls[10], subject_id=maths, type_id=ut, title=title, date=d, max_marks=10, status=status)  # noqa: E731
        s.add_all([mk("Next week", today + timedelta(days=7)), mk("Overdue", today - timedelta(days=2)), mk("Already published", today + timedelta(days=1), "published")])
        iv = s.get(Intervention, env.iv["Asha"])
        iv.due_date = today + timedelta(days=3)
        done = s.get(Intervention, env.iv["Bela"])
        done.status, done.completed_at = "completed", datetime.combine(today, datetime.min.time())
        s.commit()
    items = dash(client_as("admin"), env)["schedule"]
    assert [(i["kind"], i["title"]) for i in items] == [("marks_due", "Overdue"), ("reassessment", "Enter reassessment marks"), ("practice_due", "Practice due"), ("assessment", "Next week")]
    assert items[2]["detail"].startswith("Asha") and items[0]["assessment_id"]


def test_activity_is_the_callers_own_for_a_teacher_and_the_schools_for_an_admin(env):
    with env.Session() as s:
        rao, admin = env.users["rao"], env.users["admin"]
        s.add_all([AuditLog(school_id=1, user_id=rao, action="assessment.published", status=200, detail={"title": "UT1", "students": 3}),
                   AuditLog(school_id=1, user_id=admin, action="POST /api/v1/marks/assessments", status=201),
                   AuditLog(school_id=1, user_id=rao, action="PUT /api/v1/marks/assessments/1/sheet", status=200),              # autosave: too noisy to show
                   AuditLog(school_id=1, user_id=rao, action="POST /api/v1/marks/assessments", status=403)])                    # refused: not shown
        s.commit()
    rao = dash(client_as("rao"), env)["activity"]
    assert [(a["who"], a["what"]) for a in rao] == [("Rao", "published “UT1” (3 students)")]
    both = dash(client_as("admin"), env)["activity"]
    assert {a["what"] for a in both} == {"published “UT1” (3 students)", "created an assessment"} and {a["who"] for a in both} == {"Rao", "Admin"}


def test_a_teacher_sees_only_their_section_and_can_filter_further(env):
    sen, rao, admin = client_as("sen"), client_as("rao"), client_as("admin")
    assert dash(sen, env)["summary"]["students"] == 2                                          # section A only: Asha and Chitra
    assert [r["name"] for r in dash(sen, env)["needs_attention"]] == ["Asha", "Chitra"]
    assert dash(sen, env, section="B")["summary"]["students"] == 0                             # a section she does not teach: nothing, not an error
    assert dash(rao, env)["summary"]["students"] == 3
    only_b = dash(rao, env, section="b")
    assert only_b["summary"]["students"] == 1 and only_b["section"] == "b" and [r["name"] for r in only_b["needs_attention"]] == ["Bela"]
    assert dash(admin, env, section="A")["summary"]["students"] == 2
    empty = dash(admin, env, section="Z")
    assert empty["summary"]["students"] == 0 and empty["needs_attention"] == [] and empty["trend"] == [] and empty["weakest_topics"] == []


def test_access_rules(env):
    rao, idle, nine = client_as("rao"), client_as("idle"), client_as("nine")
    assert rao.get(D % env.cls[9]).status_code == 403 and "not assigned" in rao.get(D % env.cls[9]).json()["detail"]
    assert idle.get(D % env.cls[10]).status_code == 403
    assert nine.get(D % env.cls[10]).status_code == 403 and dash(nine, env, 9)["summary"]["students"] == 1
    assert client_as("admin").get(D % 999999).status_code == 404
    assert client_as("mum").get(D % env.cls[10]).status_code == 403
    assert client_as("asha").get(D % env.cls[10]).status_code == 403
    from fastapi.testclient import TestClient
    from app.main import app
    assert TestClient(app).get(D % env.cls[10]).status_code == 401


# ---------------------------------------------------- the lists behind the workspace pages
def test_the_risk_queue_and_heatmap_can_be_narrowed_to_a_section(env):
    rao, sen, admin = client_as("rao"), client_as("sen"), client_as("admin")
    c = env.cls[10]
    q = lambda client, **p: client.get(V + "/classes/%d/risk-queue" % c, params=p).json()  # noqa: E731
    assert sorted(x["name"] for x in q(admin)["queue"]) == ["Asha", "Bela", "Chitra"]
    assert sorted(x["name"] for x in q(admin, section="A")["queue"]) == ["Asha", "Chitra"] and q(admin, section="A")["section"] == "A"
    assert [x["name"] for x in q(rao, section="b")["queue"]] == ["Bela"]                       # case does not matter
    assert q(sen, section="B")["queue"] == []                                                  # a section she does not teach: nothing
    assert sorted(x["name"] for x in q(sen)["queue"]) == ["Asha", "Chitra"]                    # her scope applies without any filter
    with env.Session() as s:
        maths = s.scalar(select(Subject.subject_id).where(Subject.class_id == c, Subject.name == "Mathematics"))
    h = lambda client, **p: client.get(V + "/classes/%d/topic-heatmap" % c, params=dict(subject_id=maths, **p)).json()  # noqa: E731
    assert sorted(r["name"] for r in h(admin)["students"]) == ["Asha", "Bela", "Chitra"]
    assert [r["name"] for r in h(admin, section="B")["students"]] == ["Bela"]
    assert [r["name"] for r in h(sen, section="B")["students"]] == []
    assert sorted(r["name"] for r in h(sen)["students"]) == ["Asha", "Chitra"]


def test_the_intervention_tracker_returns_results_and_can_be_narrowed_to_a_section(env):
    result = dict(topic_before=48.5, topic_after=70.0, before=dict(predicted=61, low=58, high=66, risk="Medium", confidence="Medium"),
                  after=dict(predicted=66, low=63, high=70, risk="Low", confidence="Medium"), shift=1.5)
    with env.Session() as s:
        iv = s.get(Intervention, env.iv["Bela"])
        iv.status, iv.result = "reassessed", result
        s.commit()
    admin, sen, rao = client_as("admin"), client_as("sen"), client_as("rao")
    rows = {r["student"]: r for r in admin.get(V + "/interventions", params=dict(class_id=env.cls[10])).json()}
    assert set(rows) == {"Asha", "Bela", "Chitra"} and rows["Bela"]["result"] == result and rows["Asha"]["result"] is None
    assert set(r["student"] for r in admin.get(V + "/interventions", params=dict(class_id=env.cls[10], section="A")).json()) == {"Asha", "Chitra"}
    assert [r["student"] for r in rao.get(V + "/interventions", params=dict(class_id=env.cls[10], section="b")).json()] == ["Bela"]
    assert sen.get(V + "/interventions", params=dict(class_id=env.cls[10], section="B")).json() == []        # a section she does not teach
    assert set(r["student"] for r in sen.get(V + "/interventions", params=dict(class_id=env.cls[10])).json()) == {"Asha", "Chitra"}
    assert len(admin.get(V + "/interventions").json()) == 4                                                   # without a class: the whole school, as before
