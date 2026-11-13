"""Found by scripts/messy_school.py (the stress run with awkward data): the student data export crashed for every student,
and the student bundle crashed for a student with no enrolment."""
from sqlalchemy.orm import sessionmaker

from app import db as dbmod
from app.models import Student
from tests.test_api import ADMIN, STAFF, api  # noqa: F401  (the shared fixture)


def test_export_returns_the_students_data(api):
    c, ids = api
    r = c.get("/api/v1/people/students/%d/export" % ids["a"], headers=ADMIN)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["student"]["id"] == ids["a"] and d["student"]["name"]
    assert d["scores"] and all(isinstance(x["obtained"], (int, float)) and "absent" in x for x in d["scores"])
    assert d["performance"] and d["predictions"] and d["enrolments"]


def test_export_is_admin_only_and_unknown_student_is_404(api):
    c, ids = api
    assert c.get("/api/v1/people/students/%d/export" % ids["a"], headers=STAFF).status_code == 403
    assert c.get("/api/v1/people/students/999999/export", headers=ADMIN).status_code == 404


def test_gdpr_delete_then_export_still_works(api):
    c, ids = api
    assert c.delete("/api/v1/people/students/%d/gdpr-delete" % ids["a"], headers=ADMIN).status_code == 200
    d = c.get("/api/v1/people/students/%d/export" % ids["a"], headers=ADMIN).json()
    assert d["student"]["name"] == "[Removed]" and d["student"]["admission_no"] is None


def test_bundle_for_a_student_with_no_enrolment_is_a_clean_404(api):
    c, ids = api
    with sessionmaker(dbmod._engine)() as s:
        school = s.get(Student, ids["a"]).school_id
        st = Student(school_id=school, erp_student_ref="NOENROL-1", name="Not enrolled")
        s.add(st)
        s.commit()
        sid = st.student_id
    r = c.get("/students/%d/bundle" % sid, headers=STAFF)
    assert r.status_code == 404 and "not enrolled" in r.json()["detail"].lower()


def test_legacy_delete_of_a_draft_with_marks_typed_in_is_not_a_server_error(api):
    from app.models import Assessment, MarkDraft, Topic
    c, ids = api
    with sessionmaker(dbmod._engine)() as s:
        base = s.query(Assessment).first()
        a = Assessment(school_id=base.school_id, class_id=base.class_id, subject_id=base.subject_id, type_id=base.type_id, title="Draft with marks",
                       date=base.date, max_marks=10, status="draft")
        s.add(a)
        s.flush()
        s.add(MarkDraft(school_id=base.school_id, assessment_id=a.assessment_id, student_id=ids["a"], topic_id=s.query(Topic).first().topic_id, marks=4.0))
        s.commit()
        aid = a.assessment_id
    r = c.delete("/assessments/%d" % aid, headers=ADMIN)
    assert r.status_code == 200, r.text
    with sessionmaker(dbmod._engine)() as s:
        assert s.get(Assessment, aid) is None and s.query(MarkDraft).filter_by(assessment_id=aid).count() == 0
