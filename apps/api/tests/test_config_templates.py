import pytest
from sqlalchemy import select

from app.config import Settings, latest_version, load_config, update_config
from app.models import AssessmentType, Class, Domain, Subject, Topic
from app.services.board_templates import TEMPLATES, clone_template_to_school


def test_defaults_match_prd():
    s = Settings()
    assert (s.bands.strong, s.bands.average, s.bands.needs_improvement) == (80, 60, 40)
    assert s.priority.target == 75
    assert (s.prediction.w_h, s.prediction.w_r, s.prediction.trend_clamp) == (0.4, 0.6, 5)
    assert (s.risk.low_min, s.risk.medium_min, s.risk.pass_mark) == (75, 55, 33)
    assert s.trend.factor_declining == 1.25 and s.trend.factor_improving == 0.8


def test_load_creates_v1_and_update_bumps_version(session):
    clone_template_to_school(session, 1, "CBSE")
    v, s = load_config(session, 1)
    assert v == 1 and s.bands.strong == 80
    v2, s2 = update_config(session, 1, {"bands": {"strong": 75}})
    assert v2 == 2 and s2.bands.strong == 75 and s2.bands.average == 60
    assert load_config(session, 1, version=1)[1].bands.strong == 80  # old version still replayable
    assert load_config(session, 1)[0] == 2


def test_config_is_per_school(session):
    clone_template_to_school(session, 1, "CBSE")
    clone_template_to_school(session, 2, "ICSE")
    update_config(session, 1, {"bands": {"strong": 75}})
    assert latest_version(session, 1) == 2 and latest_version(session, 2) == 1


@pytest.mark.parametrize("board", sorted(TEMPLATES))
def test_template_exam_weights_sum_to_one_for_core_subjects(board):
    for grade, template in TEMPLATES[board].items():
        for subject, domains in template.items():
            total = sum(w for topics in domains.values() for _, w in topics)
            if board in ("CBSE", "IGCSE", "STATE") or subject == "Mathematics":
                assert total == pytest.approx(1.0), (board, subject, total)


def test_clone_creates_school_owned_rows_and_types(session):
    cls = clone_template_to_school(session, 1, "CBSE")
    session.commit()
    assert session.get(Class, cls.class_id).school_id == 1
    names = {t.name for t in session.scalars(select(Subject).where(Subject.school_id == 1))}
    assert names == {"Mathematics", "Science", "English", "Social Science"}
    probability = session.scalar(select(Topic).where(Topic.name == "Probability"))
    assert probability.exam_weight == 0.10 and probability.school_id == 1
    types = {t.name: t for t in session.scalars(select(AssessmentType).where(AssessmentType.school_id == 1))}
    assert types["Pre-board"].weight == 3.0 and types["Practice test"].weight == 0.25
    assert types["Yearly"].is_final and not types["Pre-board"].is_final


def test_editing_one_schools_copy_leaves_another_untouched(session):
    clone_template_to_school(session, 1, "CBSE")
    clone_template_to_school(session, 2, "CBSE")
    t = session.scalar(select(Topic).where(Topic.school_id == 1, Topic.name == "Circles"))
    t.exam_weight = 0.2
    session.commit()
    other = session.scalar(select(Topic).where(Topic.school_id == 2, Topic.name == "Circles"))
    assert other.exam_weight == 0.15
    assert TEMPLATES["CBSE"][10]["Mathematics"]["Geometry"][0] == ("Circles", 0.15)


def test_icse_differs_from_cbse(session):
    clone_template_to_school(session, 3, "ICSE")
    names = {s.name for s in session.scalars(select(Subject).where(Subject.school_id == 3))}
    assert "Physics" in names and "Science" not in names
