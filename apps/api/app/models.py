"""The 16 tables from the PRD (structure, evidence, results) plus analytics_config.

Every table carries school_id. Result tables are append-only: each row has as_of and
config_version, so any past state can be replayed.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, String, UniqueConstraint, true
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def _fk(target: str, nullable: bool = False):
    return mapped_column(Integer, ForeignKey(target), nullable=nullable)


class TenantMixin:
    school_id: Mapped[int] = mapped_column(Integer, ForeignKey("school.school_id"), index=True)


# ---------------------------------------------------------------- structure
class School(Base):
    __tablename__ = "school"
    school_id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    board: Mapped[str] = mapped_column(String(50))  # CBSE / ICSE / IGCSE / STATE
    academic_year_start: Mapped[date] = mapped_column(Date)


class SchoolSubject(TenantMixin, Base):
    """A subject the school added to its ready-made list, on top of the built-in ones."""
    __tablename__ = "school_subject"
    school_subject_id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_school_subject"),)


class AcademicYear(TenantMixin, Base):
    """A school year such as 2026-27. Classes name their year by this label (Class.academic_year); exactly one year per school is current."""
    __tablename__ = "academic_year"
    year_id: Mapped[int] = mapped_column(primary_key=True)
    label: Mapped[str] = mapped_column(String(20))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    is_current: Mapped[bool] = mapped_column(Boolean, default=False)
    __table_args__ = (UniqueConstraint("school_id", "label", name="uq_academic_year_label"),)


class Section(TenantMixin, Base):
    """A division of a class (A, B, ...). Enrolment.section holds the section's name until M3 links students to it."""
    __tablename__ = "section"
    section_id: Mapped[int] = mapped_column(primary_key=True)
    class_id: Mapped[int] = _fk("class.class_id")
    name: Mapped[str] = mapped_column(String(20))
    __table_args__ = (UniqueConstraint("class_id", "name", name="uq_section_name"),)


class TeacherAssignment(TenantMixin, Base):
    """A teacher teaches a class, optionally narrowed to one section and/or one subject (null = all). A class teacher covers the whole
    class or section, so it has no subject."""
    __tablename__ = "teacher_assignment"
    assignment_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _fk("user.user_id")
    class_id: Mapped[int] = _fk("class.class_id")
    section_id: Mapped[Optional[int]] = _fk("section.section_id", nullable=True)
    subject_id: Mapped[Optional[int]] = _fk("subject.subject_id", nullable=True)
    is_class_teacher: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    __table_args__ = (Index("ix_assignment_school_user", "school_id", "user_id"),)


class Class(TenantMixin, Base):
    __tablename__ = "class"
    class_id: Mapped[int] = mapped_column(primary_key=True)
    grade: Mapped[int] = mapped_column(Integer)
    academic_year: Mapped[str] = mapped_column(String(20))


class Subject(TenantMixin, Base):
    __tablename__ = "subject"
    subject_id: Mapped[int] = mapped_column(primary_key=True)
    class_id: Mapped[int] = _fk("class.class_id")
    name: Mapped[str] = mapped_column(String(100))
    board_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    final_max_marks: Mapped[float] = mapped_column(Float, default=100)


class Domain(TenantMixin, Base):
    __tablename__ = "domain"
    domain_id: Mapped[int] = mapped_column(primary_key=True)
    subject_id: Mapped[int] = _fk("subject.subject_id")
    name: Mapped[str] = mapped_column(String(100))
    display_order: Mapped[int] = mapped_column(Integer, default=0)


class Topic(TenantMixin, Base):
    __tablename__ = "topic"
    topic_id: Mapped[int] = mapped_column(primary_key=True)
    domain_id: Mapped[int] = _fk("domain.domain_id")
    name: Mapped[str] = mapped_column(String(100))
    exam_weight: Mapped[float] = mapped_column(Float, default=0.0)  # share of final paper, 0-1
    is_core: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())   # archived topics keep their marks but leave the weights and future entry


class Student(TenantMixin, Base):
    __tablename__ = "student"
    student_id: Mapped[int] = mapped_column(primary_key=True)
    erp_student_ref: Mapped[str] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(200))
    admission_no: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    __table_args__ = (
        Index("ix_student_school_student", "school_id", "student_id"),
        UniqueConstraint("school_id", "erp_student_ref", name="uq_student_erp_ref"),
    )


class Enrolment(TenantMixin, Base):
    __tablename__ = "enrolment"
    enrolment_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = _fk("student.student_id")
    class_id: Mapped[int] = _fk("class.class_id")
    section: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    roll_no: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    academic_year: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="active")
    __table_args__ = (Index("ix_enrolment_school_student", "school_id", "student_id"),)


# ----------------------------------------------------------------- evidence
class AssessmentType(TenantMixin, Base):
    __tablename__ = "assessment_type"
    type_id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    weight: Mapped[float] = mapped_column(Float)
    is_final: Mapped[bool] = mapped_column(Boolean, default=False)


class Assessment(TenantMixin, Base):
    __tablename__ = "assessment"
    assessment_id: Mapped[int] = mapped_column(primary_key=True)
    class_id: Mapped[int] = _fk("class.class_id")
    subject_id: Mapped[int] = _fk("subject.subject_id")
    type_id: Mapped[int] = _fk("assessment_type.type_id")
    title: Mapped[str] = mapped_column(String(200))
    date: Mapped[date] = mapped_column(Date)
    max_marks: Mapped[float] = mapped_column(Float)
    erp_exam_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    plan: Mapped[Optional[List[Any]]] = mapped_column(JSON, nullable=True)   # scheduled assessment: [[topic_id, marks], ...] until marks arrive
    status: Mapped[str] = mapped_column(String(20), default="published", server_default="published")   # draft (marks being entered) / published (locked, counts)
    sections: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)   # section names this assessment is for; null = every section of the class
    created_by: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    published_by: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    for_student_id: Mapped[Optional[int]] = _fk("student.student_id", nullable=True)   # a reassessment sheet belongs to one student (the improvement loop)


class MarkDraft(TenantMixin, Base):
    """Marks typed into a draft assessment's grid. Kept apart from `score` so drafts can never reach the analytics; publishing turns them into scores."""
    __tablename__ = "mark_draft"
    draft_id: Mapped[int] = mapped_column(primary_key=True)
    assessment_id: Mapped[int] = _fk("assessment.assessment_id")
    student_id: Mapped[int] = _fk("student.student_id")
    topic_id: Mapped[int] = _fk("topic.topic_id")
    marks: Mapped[Optional[float]] = mapped_column(Float, nullable=True)        # null = not entered yet
    absent: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_by: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    __table_args__ = (UniqueConstraint("assessment_id", "student_id", "topic_id", name="uq_mark_draft_cell"),
                      Index("ix_mark_draft_assessment", "assessment_id"))


class Question(TenantMixin, Base):  # Phase 2; table exists, unused in Phase 1
    __tablename__ = "question"
    question_id: Mapped[int] = mapped_column(primary_key=True)
    assessment_id: Mapped[int] = _fk("assessment.assessment_id")
    number: Mapped[int] = mapped_column(Integer)
    max_marks: Mapped[float] = mapped_column(Float)
    difficulty: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)


class QuestionTopic(TenantMixin, Base):
    __tablename__ = "question_topic"
    question_id: Mapped[int] = mapped_column(ForeignKey("question.question_id"), primary_key=True)
    topic_id: Mapped[int] = mapped_column(ForeignKey("topic.topic_id"), primary_key=True)
    marks_share: Mapped[float] = mapped_column(Float, default=1.0)


class Score(TenantMixin, Base):
    """Phase 1: one row per student per assessment per topic (question_id null).

    Deviation from the PRD table: topic_id is added so Phase 1 rows can be tagged to a
    topic; max_marks is the maximum for that topic part of the assessment.
    """

    __tablename__ = "score"
    score_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = _fk("student.student_id")
    assessment_id: Mapped[int] = _fk("assessment.assessment_id")
    topic_id: Mapped[Optional[int]] = _fk("topic.topic_id", nullable=True)
    question_id: Mapped[Optional[int]] = _fk("question.question_id", nullable=True)
    marks_obtained: Mapped[float] = mapped_column(Float, default=0.0)
    max_marks: Mapped[float] = mapped_column(Float)
    absent_flag: Mapped[bool] = mapped_column(Boolean, default=False)
    __table_args__ = (
        Index("ix_score_school_student", "school_id", "student_id"),
        UniqueConstraint("student_id", "assessment_id", "topic_id", "question_id", name="uq_score_cell"),
    )


# ------------------------------------------------------------------ results
class PerformanceRecord(TenantMixin, Base):
    __tablename__ = "performance_record"
    perf_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = _fk("student.student_id")
    level: Mapped[str] = mapped_column(String(10))  # topic / domain / subject / overall
    level_ref: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # id at that level; null for overall
    pct: Mapped[float] = mapped_column(Float)
    band: Mapped[str] = mapped_column(String(30))
    n_assessments: Mapped[int] = mapped_column(Integer)
    trend: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    slope: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    residual_sd: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    provisional: Mapped[bool] = mapped_column(Boolean, default=False)
    as_of: Mapped[datetime] = mapped_column(DateTime)
    config_version: Mapped[int] = mapped_column(Integer)
    inputs: Mapped[Optional[List[Any]]] = mapped_column(JSON, nullable=True)  # assessment ids behind the number
    __table_args__ = (Index("ix_perf_school_student", "school_id", "student_id"),)


class PredictionRecord(TenantMixin, Base):
    __tablename__ = "prediction_record"
    pred_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = _fk("student.student_id")
    subject_id: Mapped[Optional[int]] = _fk("subject.subject_id", nullable=True)  # null = overall
    predicted: Mapped[float] = mapped_column(Float)
    low: Mapped[float] = mapped_column(Float)
    high: Mapped[float] = mapped_column(Float)
    confidence: Mapped[str] = mapped_column(String(20))
    risk: Mapped[str] = mapped_column(String(20))
    factors: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    scenario: Mapped[str] = mapped_column(String(50), default="official")
    model_version: Mapped[str] = mapped_column(String(50), default="rule-v1")
    as_of: Mapped[datetime] = mapped_column(DateTime)
    config_version: Mapped[int] = mapped_column(Integer)
    __table_args__ = (Index("ix_pred_school_student", "school_id", "student_id"),)


class Recommendation(TenantMixin, Base):
    __tablename__ = "recommendation"
    rec_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = _fk("student.student_id")
    topic_id: Mapped[Optional[int]] = _fk("topic.topic_id", nullable=True)
    pred_id: Mapped[Optional[int]] = _fk("prediction_record.pred_id", nullable=True)
    priority_rank: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    priority_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    action_type: Mapped[str] = mapped_column(String(50))
    resource_ref: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="open")
    as_of: Mapped[datetime] = mapped_column(DateTime)
    __table_args__ = (Index("ix_rec_school_student", "school_id", "student_id"),)


class Intervention(TenantMixin, Base):
    __tablename__ = "intervention"
    intervention_id: Mapped[int] = mapped_column(primary_key=True)
    rec_id: Mapped[int] = _fk("recommendation.rec_id")
    student_id: Mapped[int] = _fk("student.student_id")
    assigned_by: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # teacher ref from ERP
    status: Mapped[str] = mapped_column(String(20), default="assigned")  # assigned/in_progress/completed/reassessed
    start_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    reassessment_id: Mapped[Optional[int]] = _fk("assessment.assessment_id", nullable=True)
    result: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)   # topic % and prediction before/after the reassessment
    __table_args__ = (Index("ix_interv_school_student", "school_id", "student_id"),)


# ------------------------------------------------------------------- config
class AnalyticsConfig(TenantMixin, Base):
    __tablename__ = "analytics_config"
    config_id: Mapped[int] = mapped_column(primary_key=True)
    version: Mapped[int] = mapped_column(Integer)
    config: Mapped[Dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    created_by: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    note: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)   # what changed in this version
    __table_args__ = (UniqueConstraint("school_id", "version", name="uq_config_version"),)


class StudentRequest(TenantMixin, Base):
    """A student's request for help or a short topic test. Not in the PRD's 16 tables; a proposed addition."""
    __tablename__ = "student_request"
    request_id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = _fk("student.student_id")
    topic_id: Mapped[int] = _fk("topic.topic_id")
    kind: Mapped[str] = mapped_column(String(50))                 # 'Help with this topic' | 'A short topic test'
    message: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="pending")   # pending / approved / declined
    reason: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    __table_args__ = (Index("ix_req_school_student", "school_id", "student_id"),)


# ---------------------------------------------------------------- identity (M1)
class User(Base):
    """A person who can sign in. Cross-school on purpose: one email can hold memberships in several schools."""
    __tablename__ = "user"
    user_id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)       # stored lower-case
    password_hash: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)   # null until an invitation is accepted
    name: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), default="active")              # active / disabled
    is_super_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Membership(TenantMixin, Base):
    """A user's role in one school. role: school_admin / teacher / student / parent."""
    __tablename__ = "membership"
    membership_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _fk("user.user_id")
    role: Mapped[str] = mapped_column(String(20))
    student_id: Mapped[Optional[int]] = _fk("student.student_id", nullable=True)   # role=student: the student record this login is
    status: Mapped[str] = mapped_column(String(20), default="active")              # active / disabled
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    __table_args__ = (UniqueConstraint("user_id", "school_id", "role", name="uq_membership"),)


class Guardian(TenantMixin, Base):
    """Links a parent's user account to the student(s) they may see."""
    __tablename__ = "guardian"
    guardian_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _fk("user.user_id")
    student_id: Mapped[int] = _fk("student.student_id")
    relationship: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    __table_args__ = (UniqueConstraint("user_id", "student_id", name="uq_guardian"),)


class RefreshToken(Base):
    """Rotating refresh tokens. Only a hash is stored. Reusing a rotated token revokes its whole family (stolen-token defence)."""
    __tablename__ = "refresh_token"
    token_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _fk("user.user_id")
    family: Mapped[str] = mapped_column(String(40), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    school_id: Mapped[int] = mapped_column(Integer)                                # the school the session is working in
    device: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    replaced: Mapped[bool] = mapped_column(Boolean, default=False)                 # revoked because it was rotated (not a logout)


class Invitation(TenantMixin, Base):
    __tablename__ = "invitation"
    invitation_id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20))
    student_id: Mapped[Optional[int]] = _fk("student.student_id", nullable=True)   # student login, or the child a parent is invited for
    relationship: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)   # parent invitations: mother / father / guardian / other
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    invited_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PasswordReset(Base):
    __tablename__ = "password_reset"
    reset_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _fk("user.user_id")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AuditLog(Base):
    """Who did what, when. Written for every state-changing request and for sign-in events."""
    __tablename__ = "audit_log"
    audit_id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    school_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    actor: Mapped[Optional[str]] = mapped_column(String(254), nullable=True)
    action: Mapped[str] = mapped_column(String(100))                               # e.g. 'POST /interventions' or 'auth.login'
    status: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    detail: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)


class Notification(TenantMixin, Base):
    """In-app notification. Created by backend events; the frontend polls for the unread count."""
    __tablename__ = "notification"
    notification_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True)
    kind: Mapped[str] = mapped_column(String(40))                                  # request | risk_high | reassessment | marks_published
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(String(1000))
    entity_type: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    entity_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    __table_args__ = (Index("ix_notif_school_user", "school_id", "user_id"),)
