# Execution Plan — Student Academic Intelligence & Final Exam Prediction (MVP)

Source: `Student Academic Intelligence & Final Exam Prediction — System Architecture.pdf`
Scope: MVP (FR-01..FR-16) · UI: Streamlit · DB: SQLite (SQLAlchemy, Postgres-portable)

Tick boxes as each subtask lands. Every task ends with a runnable check.
"Golden" = a number that appears in the PRD's worked examples and must be reproduced by a test.

## T0 — Project scaffold & docs
- [x] 0.1 `requirements.txt`
- [x] 0.2 `README.md`, `PLAN.md`
- [x] 0.3 `Makefile`, `.env.example`
- [x] Check: `make setup` succeeds

## T1 — Data layer (16 tables + `analytics_config`)
- [x] 1.1 SQLAlchemy models: school, class, subject, domain, topic, student, enrolment, assessment_type, assessment, question, question_topic, score, performance_record, prediction_record, recommendation, intervention, analytics_config
- [x] 1.2 `school_id` on every table; index `(school_id, student_id)`; `scoped()` query helper
- [x] 1.3 `score` gets nullable `topic_id` + per-topic `max_marks` (Phase 1); `question_id` stays null
- [x] 1.4 Result tables append-only with `as_of`, `config_version`, input assessment refs (JSON)
- [x] 1.5 `db.py` init; `analytics.db`
- [x] Check: tenancy test — school A cannot read school B

## T2 — Config & academic structure (FR-01, FR-03)
- [x] 2.1 Default config = all PRD defaults; saving a change bumps `version`
- [x] 2.2 Board templates (CBSE, ICSE, IGCSE, state) + `clone_template_to_school()`
- [x] 2.3 Assessment types with weights and `is_final`
- [x] Check: config load / version-bump test

## T3 — ERP sync & demo data (FR-02, FR-04)
- [x] 3.1 `erp_sync.py`: idempotent upsert of student, enrolment, assessment, score from ERP-shaped source
- [x] 3.2 Topic tagging: assessment → topics with marks per topic
- [x] 3.3 `scripts/seed_demo.py`: Class 10 Maths + Science, "Student A" reproducing PRD numbers, ~30 random students
- [x] Check: `make seed`

## T4 — Performance engine (FR-05, FR-06, FR-07)
- [x] 4.1 Level % = Σw·m / Σw·M (topic → domain → subject → overall; sum marks, never average averages; exclude final exam and absentees)
- [x] 4.2 Bands Strong/Average/Needs improvement/Weak; provisional if < 2 assessments
- [x] 4.3 Write `performance_record` (4 levels)
- [x] Check: formula tests + band edges (79.99/80, 39.99/40)

## T5 — Trend engine (FR-08)
- [x] 5.1 Slope, residual SD, mean per subject and domain (reassessments excluded from subject line)
- [x] 5.2 Labels, first match wins: Insufficient → Consistently strong → Consistently weak → Fluctuating → Improving → Declining → Stable
- [x] 5.3 Store on performance records
- [x] Check (golden): 52,58,64,69,72 → slope ≈ +5.1, Improving

## T6 — Strength & weakness + priority (FR-09)
- [x] 6.1 Strength / Average / Weakness / Provisional labels
- [x] 6.2 Priority = (75 − Topic%) × exam_weight × f_trend; Weakness only; top 3 per subject
- [x] Check (golden): Electricity 3.6, Probability 3.3, Circles 3.2

## T7 — Prediction + risk (FR-10..FR-13)
- [x] 7.1 Features H, R, slope, residual SD, n, coverage
- [x] 7.2 P = 0.4·H + 0.6·R + clamp(slope, −5, +5)
- [x] 7.3 Range ±h (3 + SD, +2 if coverage < 70%, +2 if n < 4, cap 10)
- [x] 7.4 Confidence High / Moderate / Low
- [x] 7.5 Risk from P, escalate once (Declining, Low confidence, low end below pass mark/target); domain risk
- [x] 7.6 Top-3 factor text; overall prediction weighted by final max marks; write `prediction_record`
- [x] Check (golden): H 65.4, R 68.8 → P 72.4, 68–76%, Moderate, Medium

## T8 — Recommendation & reassessment loop (FR-14, FR-15)
- [x] 8.1 Editable rule table; max 3 active topics; 2-week cycle
- [x] 8.2 Intervention lifecycle Assigned → In progress → Completed → Reassessed; auto-create Reassessment assessment (weight 1.0)
- [x] 8.3 P' = P + Σ(new − old) × exam_weight; new range/risk; new prediction_record
- [x] Check (golden): Maths 72.4 → 76.4, 72–80%, Medium → Low

## T9 — Pipeline orchestration (5-minute SLA)
- [x] 9.1 `pipeline.run(school_id, student_ids)`: performance → trend → priority → prediction → recommendation
- [x] 9.2 `JobRunner` (in-process now, Celery/RQ later); `POST /recompute`; `POST /sync`; `scripts/run_pipeline.py`
- [x] 9.3 Runtime assertion: 31 students recomputed in 2.7 s

## T10 — Analytics API (FastAPI)
- [x] 10.1 Header auth stub (`X-School-Id`, `X-Role`, `X-Student-Id`); students and parents see only their own record
- [x] 10.2 `GET /students/{id}/performance?level=`, `/predictions`, `/report`, `POST /students/{id}/what-if`, `GET /classes/{id}/risk-queue`, `/topic-heatmap`, `/summary`, `POST /interventions`, `PATCH /interventions/{id}`, `POST /recompute`, `POST /sync`, `GET/PUT /config`
- [x] 10.3 Responses carry `as_of` and `config_version`; drill-down lists the assessments behind each number
- [ ] 10.4 Setup endpoints for the artifact's Setup pages: structure, assessments, types, rules, students/targets, student requests
- [x] Check: 12 API tests (PRD numbers, role scoping, school isolation, loop over HTTP, config versions)

## T11 — Web UI (replaces Streamlit): the clickable artifact, served by FastAPI at http://localhost:8000
Design source: https://claude.ai/artifact/4WTyAsu7gVcK1PbrDqPZgj (myMschool shell, Teacher/Admin and Student/Parent sides).
- [ ] 11.1 Four-subject demo data (English, Social Science) so Student A matches the PRD table; 11 named classmates
- [ ] 11.2 `web/index.html` shell (sidebar, role switch, Spec drawer, palette, bell) with an API adapter in place of the in-browser engine
- [ ] 11.3 Read pages on real data: dashboard, risk queue, heatmap, student report with source modals, what-if, reports
- [ ] 11.4 Write flows through the API: assign, start, complete, reassessment result, thresholds, student target
- [ ] 11.5 Setup pages and student requests (needs 10.4)

## T12 — Testing, acceptance, polish
- [ ] 12.1 Golden tests, tenancy test, idempotent-sync test
- [ ] 12.2 `test_e2e_student_a.py` (before/after table from PRD p.23–24)
- [ ] 12.3 Acceptance: any Class 10 student shows subject range, risk, top-3 priority topics, assessments behind each number
- [ ] 12.4 Final README pass

## Later (not in this plan)
FR-17 what-if · FR-18 backtest · FR-19 LLM narrative · FR-20 alerts · Phase 2 question-level data · Phase 3 ML · React/React Native UI · Node proxy
