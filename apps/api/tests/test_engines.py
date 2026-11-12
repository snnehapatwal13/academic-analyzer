import pytest
from sqlalchemy import select

from app.config import Settings, TrendRules
from app.engines import trend as T
from app.engines.evidence import load_evidence, subject_features, summarize_domains, summarize_topics
from app.engines.performance import load_structure
from app.engines.prediction import overall_prediction, predict_subject
from app.engines.priority import AVERAGE_AREA, STRENGTH, WEAKNESS, classify_topic, rank_priorities
from app.engines.recommendation import default_rules, recommend, topic_rule
from app.engines.reassessment import left_the_loop, scenario_gain, total_shift, what_if
from app.engines.risk import HIGH, LOW, MEDIUM, escalate, risk_band
from app.models import Domain, Student, Subject, Topic
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from scripts.demo_data import build_rows, write_csvs

S = Settings()


# ----------------------------------------------------------------- trend (T5)
def test_prd_trend_example_slope_and_label():
    ys = [52, 58, 64, 69, 72]
    f = T.fit_line(ys)
    assert f.slope == pytest.approx(5.1) and f.residual_sd == pytest.approx(0.88, abs=0.01)
    assert T.trend_label(ys, S.trend) == T.IMPROVING


@pytest.mark.parametrize("ys,label", [
    ([60, 60], T.INSUFFICIENT),
    ([85, 82, 90, 88], T.CONSISTENTLY_STRONG),
    ([35, 30, 38, 33], T.CONSISTENTLY_WEAK),
    ([40, 80, 45, 85], T.FLUCTUATING),
    ([60, 62, 64, 66], T.IMPROVING),
    ([70, 68, 66, 64], T.DECLINING),
    ([60, 61, 60, 61], T.STABLE),
    ([80, 78, 80, 76], T.STABLE),  # mean 78.5: not consistently strong
    ([80, 80, 80, 69], T.DECLINING),
])
def test_trend_labels_first_match_wins(ys, label):
    assert T.trend_label(ys, S.trend) == label


def test_trend_thresholds_come_from_config():
    assert T.trend_label([60, 61, 62], TrendRules(slope_threshold=0.5)) == T.IMPROVING
    assert T.trend_label([60, 61, 62], TrendRules()) == T.STABLE


def test_trend_factors_and_rounding():
    assert [T.trend_factor(x, S.trend) for x in (T.DECLINING, T.STABLE, T.FLUCTUATING, T.IMPROVING)] == [1.25, 1.0, 1.0, 0.8]
    assert T.round_half_up(72.45, 1) == 72.5 and T.round_half_up(2.5) == 3 and T.round_half_up(65.375, 1) == 65.4


# --------------------------------------------------------------- risk (T7)
@pytest.mark.parametrize("p,r", [(75, LOW), (74.9, MEDIUM), (55, MEDIUM), (54.9, HIGH)])
def test_risk_bands(p, r):
    assert risk_band(p, S.risk) == r


def test_escalation_once_never_lowers_and_target_replaces_pass_mark():
    assert escalate(LOW, T.DECLINING, "Moderate", 80, S.risk) == (MEDIUM, ["trend is Declining"])
    assert escalate(HIGH, T.DECLINING, "Low", 10, S.risk)[0] == HIGH
    assert escalate(MEDIUM, T.STABLE, "Moderate", 40, S.risk) == (MEDIUM, [])
    assert escalate(MEDIUM, T.STABLE, "Moderate", 30, S.risk)[0] == HIGH            # low end below pass mark 33
    r, why = escalate(LOW, T.STABLE, "Moderate", 80, S.risk, target=90)              # target 90 beats pass mark
    assert r == MEDIUM and "student target" in why[0]


# ----------------------------------------------- database-backed: Student A
@pytest.fixture()
def world(session, tmp_path):
    write_csvs(tmp_path, build_rows(n_random=3))
    clone_template_to_school(session, 1, "CBSE")
    sync_school(session, 1, CsvErpSource(tmp_path))
    session.commit()
    st = load_structure(session, 1)
    a = session.scalar(select(Student).where(Student.erp_student_ref == "STU-A"))
    ev = load_evidence(session, 1, a.student_id, st)
    return dict(session=session, st=st, ev=ev, student=a,
                subj={s.name: s.subject_id for s in session.scalars(select(Subject))},
                topic={t.name: t.topic_id for t in session.scalars(select(Topic))},
                names={t.topic_id: t.name for t in session.scalars(select(Topic))},
                dom={d.name: d.domain_id for d in session.scalars(select(Domain))})


def test_student_a_maths_features_match_prd(world):
    f = subject_features(world["ev"], world["st"], world["subj"]["Mathematics"], S)
    assert (f.H, f.R, f.slope, f.n, f.trend) == (65.4, 68.8, 5.1, 5, T.IMPROVING)
    assert f.residual_sd == pytest.approx(0.88, abs=0.01) and f.coverage == pytest.approx(85)


def test_student_a_maths_prediction_matches_prd(world):
    f = subject_features(world["ev"], world["st"], world["subj"]["Mathematics"], S)
    p = predict_subject(f, S)
    assert p.base == 72.4 and p.P == 72.4 and p.trend_adj == 5          # slope 5.1 capped to +5
    assert (p.low, p.high, p.h) == (68, 76, 4)
    assert p.confidence == "Moderate" and "n = 5" in p.confidence_why
    assert p.risk == MEDIUM and not p.escalated


def test_student_a_science_prediction(world):
    f = subject_features(world["ev"], world["st"], world["subj"]["Science"], S)
    assert (f.H, f.R, f.slope, f.n, f.trend) == (62.0, 62.0, 1.0, 3, T.STABLE)
    assert f.coverage == pytest.approx(69)
    p = predict_subject(f, S)
    assert p.P == 63.0 and (p.low, p.high) == (56, 70) and p.confidence == "Moderate" and p.risk == MEDIUM
    assert [n for n, _ in p.h_parts] == ["Base", "Residual SD", "Coverage below 70%", "Fewer than 4 assessments"]


def test_student_a_priorities_match_prd(world):
    topics = summarize_topics(world["ev"], S)
    pr = rank_priorities(topics, S)
    got = [(world["names"][a.topic_id], round(a.score, 1)) for a in pr]
    assert got == [("Electricity", 3.6), ("Probability", 3.3), ("Circles", 3.2)]
    assert [a.rank for a in pr] == [1, 1, 2] or sorted(a.rank for a in pr) == [1, 1, 2]
    circles = topics[world["topic"]["Circles"]]
    assert circles.trend == T.DECLINING and circles.pct == pytest.approx(58, abs=0.01)
    assert topics[world["topic"]["Probability"]].trend == T.STABLE


def test_student_a_domains_and_bands(world):
    doms = summarize_domains(world["ev"], S)
    assert doms[world["dom"]["Algebra"]].pct == pytest.approx(84, abs=0.01) and doms[world["dom"]["Algebra"]].band == "Strong"
    assert doms[world["dom"]["Geometry"]].pct == pytest.approx(61, abs=0.01)
    assert doms[world["dom"]["Biology"]].pct == pytest.approx(67, abs=0.01)
    assert world["dom"]["Mensuration"] not in doms                      # untested: no record, no label


def test_factors_name_the_drivers(world):
    topics = summarize_topics(world["ev"], S)
    sid = world["subj"]["Mathematics"]
    f = subject_features(world["ev"], world["st"], sid, S)
    p = predict_subject(f, S, topics=[t for t in topics.values() if t.subject_id == sid], names=world["names"])
    assert p.factors == ["Maths Pre-board 72% at weight 3 lifts the recent average",
                         "Steady improvement: +5.1 points per assessment, capped at +5",
                         "Weak Probability score: 42% (exam weight 0.10)"]


def test_overall_prediction_weighted_by_final_marks(world):
    subs = {}
    for name in ("Mathematics", "Science"):
        sid = world["subj"][name]
        f = subject_features(world["ev"], world["st"], sid, S)
        subs[sid] = (predict_subject(f, S), world["st"].subject_final_max[sid], f.H)
    o = overall_prediction(subs, S)
    assert o.P == pytest.approx((72.4 + 63.0) / 2, abs=0.05) and o.risk == MEDIUM


def test_reassessment_moves_prediction_as_in_prd(world):
    sid = world["subj"]["Mathematics"]
    f = subject_features(world["ev"], world["st"], sid, S)
    shift = total_shift([(42, 64, 0.10), (58, 70, 0.15)])
    assert shift == pytest.approx(4.0)
    p = predict_subject(f, S, shift=shift)
    assert p.P == 76.4 and (p.low, p.high) == (72, 80) and p.risk == LOW and p.escalated is False
    sci = predict_subject(subject_features(world["ev"], world["st"], world["subj"]["Science"], S), S,
                          shift=total_shift([(45, 63, 0.12)]))
    assert (sci.low, sci.high, sci.risk) == (58, 72, MEDIUM)


def test_what_if_matches_prd_table(world):
    P, rho = 72.4, S.what_if.rho
    pcts, w = {1: 42, 2: 58}, {1: 0.10, 2: 0.15}
    assert what_if(P, pcts, w, {1: 52, 2: 68}, rho) == pytest.approx(74.15)           # +10 each -> 70-78
    assert what_if(P, pcts, w, {1: 62, 2: 70}, rho) == pytest.approx(75.06)           # practice -> 71-79
    assert what_if(P, pcts, w, {1: 500}, rho) == pytest.approx(72.4 + 0.7 * (100 - 42) * 0.10)   # capped at 100
    assert scenario_gain(42, S) == 20 and scenario_gain(58, S) == 12 and scenario_gain(65, S) is None


def test_topic_leaves_loop_after_two_assessments_at_60(world):
    assert left_the_loop([42, 61, 64], S) and not left_the_loop([42, 64], S) and not left_the_loop([64], S)


def test_recommendations_for_student_a(world):
    ev, st = world["ev"], world["st"]
    topics = summarize_topics(ev, S)
    labels = {t: classify_topic(x, S) for t, x in topics.items()}
    feats = {sid: subject_features(ev, st, sid, S) for sid in world["subj"].values()}
    feats = {k: v for k, v in feats.items() if v}
    untested = {sid: [(int(r.topic_id), float(r.exam_weight)) for r in st.topics[st.topics["subject_id"] == sid].itertuples()
                      if int(r.topic_id) not in topics] for sid in feats}
    rules = default_rules()
    pr = rank_priorities(topics, S)
    rec = recommend(pr, topics, feats, labels, untested, rules, [], S)
    assert [world["names"][r.topic_id] for r in rec.topics] == ["Electricity", "Probability", "Circles"]
    assert all(r.rule.id == "ni" for r in rec.topics)                                  # 40-59%: targeted practice
    assert [e.kind for e in rec.extras] == ["coverage"]                                # Science coverage 69%
    assert world["names"][rec.extras[0].topic_ids[0]] in ("Carbon Compounds", "Control & Coordination")
    # three already active -> nothing more recommended, and the limit is reported
    busy = recommend(pr, topics, feats, labels, untested, rules, [1, 2, 3], S)
    assert busy.topics == [] and busy.blocked_by_limit
    # switching a rule off removes its recommendations
    next(r for r in rules if r.id == "ni").on = False
    assert recommend(pr, topics, feats, labels, untested, rules, [], S).topics == []
    assert topic_rule(35, default_rules(), S).id == "weak"


def test_classification_rules_for_labels(world):
    from dataclasses import replace
    topics = summarize_topics(world["ev"], S)
    lab = {world["names"][t]: classify_topic(x, S) for t, x in topics.items()}
    assert lab["Probability"] == WEAKNESS and lab["Circles"] == WEAKNESS and lab["Electricity"] == WEAKNESS
    assert lab["Polynomials"] == STRENGTH and lab["Statistics"] == AVERAGE_AREA
    poly = topics[world["topic"]["Polynomials"]]
    assert classify_topic(replace(poly, n=1), S) == "Provisional"                    # one assessment: shown, never ranked
    assert classify_topic(replace(poly, latest=65), S) == AVERAGE_AREA               # strong average but latest below 70
    assert classify_topic(replace(poly, residual_sd=13), S) == AVERAGE_AREA          # inconsistent
    assert classify_topic(replace(poly, n=1, pct=30), S) == "Provisional"            # a weak score on one test is not a weakness yet
