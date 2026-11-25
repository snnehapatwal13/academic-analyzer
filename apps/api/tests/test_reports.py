"""M6 step 6: the ten class reports and their CSV downloads."""
import csv
import io
from datetime import datetime

import pytest
from sqlalchemy import select

from app.models import (AnalyticsConfig, Domain, Intervention, PerformanceRecord, Recommendation, Score, Student, Subject, Topic)
from tests.test_scope import V, client_as, env  # noqa: F401

pytestmark = pytest.mark.real_auth
T0 = datetime(2026, 10, 1)
R = V + "/workspace/classes/%d/reports/%s"


def get(client, env, rid, grade=10, **p):
    r = client.get(R % (env.cls[grade], rid), params=p)
    assert r.status_code == 200, r.text
    return r.json()


def class10_topics(s, env, n=3):
    return [t.topic_id for t in s.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).join(Subject, Subject.subject_id == Domain.subject_id)
                                          .where(Subject.class_id == env.cls[10]).order_by(Topic.topic_id).limit(n))]


@pytest.fixture()
def data(env):
    """Stored results for the three class-10 students: overall and subject performance, topic results, recommendations and one finished practice cycle."""
    with env.Session() as s:
        maths = s.scalar(select(Subject.subject_id).where(Subject.class_id == env.cls[10], Subject.name == "Mathematics"))
        topics = class10_topics(s, env)
        for name, cur, topic_pcts in (("Asha", 55.0, (30, 80, 50)), ("Bela", 70.0, (45, 90, 65)), ("Chitra", 62.5, (38, 70, 60))):
            sid = env.stu[name]
            s.add(PerformanceRecord(school_id=1, student_id=sid, level="overall", level_ref=None, pct=cur, band="x", n_assessments=3, trend="Improving", as_of=T0, config_version=1))
            s.add(PerformanceRecord(school_id=1, student_id=sid, level="subject", level_ref=maths, pct=cur + 1, band="x", n_assessments=3, trend="Declining", slope=-2.5,
                                    residual_sd=1.23, as_of=T0, config_version=1))
            for tid, pct in zip(topics, topic_pcts):
                s.add(PerformanceRecord(school_id=1, student_id=sid, level="topic", level_ref=tid, pct=pct, band="x", n_assessments=2, trend="Stable", as_of=T0, config_version=1))
        for name, risk, pred in (("Asha", "High", 52), ("Bela", "Low", 78), ("Chitra", "Medium", 64)):
            p = s.scalar(select(PredictionRecord_).where(PredictionRecord_.student_id == env.stu[name], PredictionRecord_.subject_id.is_(None)))
            p.risk, p.predicted, p.low, p.high = risk, pred, pred - 5, pred + 5
            s.add(PredictionRecord_(school_id=1, student_id=env.stu[name], subject_id=maths, predicted=pred, low=pred - 6, high=pred + 6, confidence="Medium", risk=risk, factors={}, as_of=T0, config_version=1))
        for name in ("Asha", "Bela", "Chitra"):
            rec = s.get(Recommendation, env.rec[name])
            rec.topic_id, rec.priority_rank, rec.priority_score = topics[0], 1, 5.5
        iv = s.get(Intervention, env.iv["Bela"])
        iv.status, iv.start_date, iv.result = "reassessed", datetime(2026, 9, 1).date(), dict(
            topic_before=45.0, topic_after=70.0, shift=2.5, before=dict(low=60, high=70, risk="Medium"), after=dict(low=64, high=74, risk="Low"))
        s.commit()
        env.topics10 = topics


from app.models import PredictionRecord as PredictionRecord_  # noqa: E402


def test_the_catalogue_has_the_ten_reports(env):
    cat = client_as("rao").get(V + "/workspace/reports").json()
    assert [c["id"] for c in cat] == ["perf", "subj", "riskd", "topicw", "prio", "trend", "cov", "iveff", "ivlog", "cfglog"]
    assert all(c["name"] and c["description"] for c in cat)


def test_class_performance_summary(env, data):
    rep = get(client_as("admin"), env, "perf")
    assert rep["columns"] == ["Student", "Admission no", "Current %", "Predicted %", "Range", "Confidence", "Risk", "Trend"]
    rows = {r[0]: r for r in rep["rows"]}
    assert rows["Asha"][2:] == [55.0, 52, "47–57", "Medium", "High", "Improving"]
    assert [r[0] for r in rep["rows"]] == ["Asha", "Bela", "Chitra"] and rep["students"] == 3 and rep["class"]["grade"] == 10 and rep["section"] is None


def test_subject_performance_and_risk_distribution(env, data):
    sp = get(client_as("admin"), env, "subj")
    assert sp["columns"][:2] == ["Student", "Mathematics"] and sp["columns"][2:] == ["Science", "English", "Social Science"]
    assert {r[0]: r[1] for r in sp["rows"]} == {"Asha": 56.0, "Bela": 71.0, "Chitra": 63.5} and sp["rows"][0][2] == ""            # no Science result: blank, not zero
    rd = {r[0]: r[1:] for r in get(client_as("admin"), env, "riskd")["rows"]}
    assert rd["Overall"] == [1, 1, 1, 0] and rd["Mathematics"] == [1, 1, 1, 0] and rd["Science"] == [0, 0, 0, 3]


def test_topic_weakness_is_weakest_first_and_counts_students_under_the_line(env, data):
    rep = get(client_as("admin"), env, "topicw")
    assert [r[3] for r in rep["rows"]] == sorted(r[3] for r in rep["rows"]) and len(rep["rows"]) == 3
    first = rep["rows"][0]
    assert first[3] == 37.7 and first[4] == 2 and first[5] == 3          # (30+45+38)/3; Asha 30 and Chitra 38 are under 40
    assert rep["columns"][4] == "Students below the 'needs improvement' line"


def test_priority_topics_trend_and_coverage(env, data):
    pr = get(client_as("admin"), env, "prio")
    assert len(pr["rows"]) == 3 and {r[0] for r in pr["rows"]} == {"Asha", "Bela", "Chitra"} and pr["rows"][0][1] == 1 and pr["rows"][0][6] == 5.5 and pr["rows"][0][4] in (30.0, 45.0, 38.0)
    tr = get(client_as("admin"), env, "trend")
    assert tr["rows"][0] == ["Asha", "Mathematics", -2.5, 1.2, 3, "Declining"] and len(tr["rows"]) == 3
    with env.Session() as s:
        sc = Score(school_id=1, student_id=env.stu["Asha"], assessment_id=_an_assessment(s, env), topic_id=env.topics10[0], marks_obtained=5, max_marks=10)
        s.add(sc)
        s.commit()
    cov = {r[0]: r for r in get(client_as("admin"), env, "cov")["rows"]}
    assert 0 < cov["Mathematics"][1] < 100 and "Polynomials" not in cov["Mathematics"][2] and cov["Science"][1] == 0 and cov["Science"][2] != "None"


def _an_assessment(s, env):
    from datetime import date
    from app.models import Assessment, AssessmentType
    a = Assessment(school_id=1, class_id=env.cls[10], subject_id=s.scalar(select(Subject.subject_id).where(Subject.class_id == env.cls[10])), type_id=s.scalar(select(AssessmentType.type_id)),
                   title="T", date=date(2026, 7, 1), max_marks=10)
    s.add(a)
    s.flush()
    return a.assessment_id


def test_practice_reports_and_the_settings_log(env, data):
    ef = get(client_as("admin"), env, "iveff")
    assert ef["rows"] == [["Bela", "Mathematics", "Polynomials", 45.0, 70.0, 2.5, "60–70", "64–74", "Low"]]          # only the finished cycle
    log = get(client_as("admin"), env, "ivlog")
    assert len(log["rows"]) == 3 and {r[1] for r in log["rows"]} == {"Asha", "Bela", "Chitra"} and next(r for r in log["rows"] if r[1] == "Bela")[4] == "reassessed"
    with env.Session() as s:
        s.add(AnalyticsConfig(school_id=1, version=2, config={}, created_at=datetime(2026, 10, 2, 9, 30), created_by="Priya", note="Weak below (%): 40 -> 45"))
        s.commit()
    cfg = get(client_as("rao"), env, "cfglog")
    assert cfg["rows"][0] == [2, "2026-10-02 09:30", "Priya", "Weak below (%): 40 -> 45"]               # newest first
    assert cfg["rows"][1][0] == 1 and cfg["rows"][1][3] == "Initial settings"


def test_pdf_and_word_downloads(env, data):
    pdf = client_as("admin").get(R % (env.cls[10], "perf") + "/pdf")
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    assert pdf.headers["content-disposition"] == 'attachment; filename="class-10-perf.pdf"'
    assert pdf.content.startswith(b"%PDF")
    word = client_as("admin").get(R % (env.cls[10], "perf") + "/docx", params=dict(section="A"))
    assert word.status_code == 200 and word.headers["content-disposition"].endswith('class-10-A-perf.docx"')
    from docx import Document
    doc = Document(io.BytesIO(word.content))
    cells = [c.text for c in doc.tables[0].rows[1].cells]
    assert doc.tables[0].rows[0].cells[0].text == "Student" and cells[0] == "Asha"
    idle = client_as("idle")
    assert idle.get(R % (env.cls[10], "perf") + "/pdf").status_code == 403 and idle.get(R % (env.cls[10], "perf") + "/docx").status_code == 403


def test_csv_download(env, data):
    r = client_as("admin").get(R % (env.cls[10], "perf") + "/csv")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert r.headers["content-disposition"] == 'attachment; filename="class-10-perf.csv"'
    assert r.content.startswith(b"\xef\xbb\xbf")                                               # a byte-order mark, so Excel reads UTF-8 properly
    rows = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert rows[0] == ["Student", "Admission no", "Current %", "Predicted %", "Range", "Confidence", "Risk", "Trend"]
    assert rows[1] == ["Asha", "AS", "55.0", "52.0", "47–57", "Medium", "High", "Improving"]
    assert len(rows) == 4
    assert client_as("admin").get(R % (env.cls[10], "perf") + "/csv", params=dict(section="A")).headers["content-disposition"].endswith('class-10-A-perf.csv"')


def test_spreadsheet_formulas_in_names_are_defused(env, data):
    with env.Session() as s:
        st = s.get(Student, env.stu["Asha"])
        st.name = '=HYPERLINK("http://evil.example","click")'
        s.get(Student, env.stu["Bela"]).name = "-2+3"
        s.get(Student, env.stu["Chitra"]).name = "@SUM(A1)"
        s.commit()
    text = client_as("admin").get(R % (env.cls[10], "perf") + "/csv").content.decode("utf-8-sig")
    names = [r[0] for r in csv.reader(io.StringIO(text))][1:]
    assert sorted(names) == sorted(["'=HYPERLINK(\"http://evil.example\",\"click\")", "'-2+3", "'@SUM(A1)"])
    for r in csv.reader(io.StringIO(text)):
        assert r[0][:1] not in ("=", "+", "@") and not (r[0][:1] == "-" and r[0] != "Student")
    slope = client_as("admin").get(R % (env.cls[10], "trend") + "/csv").content.decode("utf-8-sig")
    assert "-2.5" in slope and "'-2.5" not in slope                                          # a genuine negative number stays a number


def test_scope_and_sections(env, data):
    sen, rao, idle, admin = client_as("sen"), client_as("rao"), client_as("idle"), client_as("admin")
    assert [r[0] for r in get(sen, env, "perf")["rows"]] == ["Asha", "Chitra"]                 # section A only
    assert get(sen, env, "perf", section="B")["rows"] == []
    assert [r[0] for r in get(rao, env, "perf", section="b")["rows"]] == ["Bela"]
    assert [r[0] for r in get(admin, env, "perf", section="A")["rows"]] == ["Asha", "Chitra"]
    assert {r[1] for r in get(sen, env, "ivlog")["rows"]} == {"Asha", "Chitra"}                # the practice log never shows other sections
    assert rao.get(R % (env.cls[9], "perf")).status_code == 403
    assert idle.get(R % (env.cls[10], "perf")).status_code == 403 and idle.get(R % (env.cls[10], "perf") + "/csv").status_code == 403
    assert admin.get(R % (env.cls[10], "nonsense")).status_code == 404
    assert admin.get(V + "/workspace/classes/999999/reports/perf").status_code == 404
    assert client_as("mum").get(R % (env.cls[10], "perf")).status_code == 403
    assert client_as("mum").get(V + "/workspace/reports").status_code == 403


def test_an_empty_class_gives_headers_and_no_rows(env):
    for rid in ("perf", "subj", "riskd", "topicw", "prio", "trend", "cov", "iveff", "ivlog", "cfglog"):
        rep = get(client_as("admin"), env, rid, section="Z")
        assert rep["columns"] and isinstance(rep["rows"], list), rid
    assert get(client_as("admin"), env, "perf", section="Z")["rows"] == []
