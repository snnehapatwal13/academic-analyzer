# Student Academic Intelligence & Final Exam Prediction

A Python analytics service that turns marks already recorded in myMschool into an explainable loop:
**understand → analyze → predict → intervene → reassess → improve.**

It answers five questions for every student at topic, domain, subject and overall level:
what they are good at, where they struggle, what needs improvement, what to work on next, and the
estimated final-exam score as a **range with confidence and risk**.

> Status: backend and web UI built (98 tests). Open http://localhost:8000 after `make seed` and `make api`. Tracked in [PLAN.md](PLAN.md).
> UI design reference: the clickable artifact https://claude.ai/artifact/4WTyAsu7gVcK1PbrDqPZgj. It replaces the Streamlit prototype from the first plan.
> Source spec: `Student Academic Intelligence & Final Exam Prediction — System Architecture.pdf`

## Design rules (from the PRD)
- **Explainable first** — every number traces back to the assessments that produced it.
- **Estimate, never promise** — predictions are ranges with confidence and factors.
- **Rules before ML** — MVP is statistical and rule-based.
- **No LLM arithmetic** — an LLM (later) only words explanations from computed numbers.
- **Multi-tenant** — every table and query is scoped by `school_id`; every result stores `config_version`.

## Scope of this build (MVP, FR-01..FR-16)
Academic hierarchy (Class → Subject → Domain → Topic) · ERP sync (simulated locally) · assessments with
type weights · weighted performance % · bands & provisional labels · trend engine · strength/weakness &
priority ranking · final-exam prediction with range/confidence/risk/domain risk/factors · rule-based
recommendations · intervention + reassessment loop · API · Streamlit dashboards.

Not yet: what-if (FR-17), backtest (FR-18), LLM narrative (FR-19), alerts (FR-20), question-level data, ML, React UI.

## Architecture (local)
```
 Streamlit UI ──HTTP──▶ FastAPI analytics service ──▶ SQLite (analytics.db)
                              │                            ▲
                              ▼                            │
        engines: performance → trend → priority → prediction → recommendation
                              ▲
              ERP source (seeded demo data standing in for myMschool MySQL)
```
Production differences: Node.js gateway proxies `/analytics/*`, ERP is MySQL, jobs run on Celery/RQ + Redis,
store is Postgres/MySQL. The code is written so these are swaps, not rewrites.

## Prerequisites
- macOS/Linux, Python 3.9+ (PRD targets 3.12; `brew install python@3.12` optional)
- No Docker, Postgres or Redis needed

## Quick start
```bash
cd /Users/Sneha/Desktop/Academic_Analyzer
make setup     # create .venv, install requirements
make seed      # create analytics.db and load demo school, Class 10, Student A + ~30 students
make test      # run unit, golden and end-to-end tests
make api       # FastAPI on http://localhost:8000  (interactive docs at http://localhost:8000/docs)
```
The web UI lives in `web/` and is served by the same server: **http://localhost:8000** (interactive API docs at http://localhost:8000/docs). It has two sides, switched at the top: Teacher / Admin and Student / Parent (Student A). Every figure comes from the API. To call the API directly:
```bash
curl localhost:8000/students/1/predictions
curl "localhost:8000/classes/1/risk-queue?subject_id=1"
curl -X POST localhost:8000/recompute -H 'Content-Type: application/json' -d '{}'
```
Local auth is header based and defaults to the demo teacher. Student view: `-H 'X-Role: student' -H 'X-Student-Id: 1'`. Admin: `-H 'X-Role: admin'`.

## Key formulas (defaults, all editable per school via `analytics_config`)
| Item | Rule |
|---|---|
| Level % | Σ(w·marks) / Σ(w·max) × 100; higher levels sum marks, never average averages |
| Assessment weights | Pre-board 3.0 · Half-yearly 2.0 · PT 1.5 · Class test 1.0 · Reassessment 1.0 · Quiz 0.5 · Assignment 0.5 · Practice 0.25 |
| Bands | Strong ≥80 · Average 60–79 · Needs improvement 40–59 · Weak <40; provisional if <2 assessments |
| Trend | Insufficient (<3) → Consistently strong → Consistently weak → Fluctuating (SD≥8) → Improving (slope≥+2) → Declining (≤−2) → Stable |
| Priority | (75 − topic %) × exam_weight × trend factor (1.25 / 1.0 / 0.8); top 3 per subject |
| Prediction | P = 0.4·H + 0.6·R + clamp(slope, −5, +5); range P ± h, h = 3 + SD (+2 coverage<70%, +2 n<4, cap 10) |
| Risk | P ≥75 Low · 55–74 Medium · <55 High; escalate one level (never lower) if Declining / Low confidence / low end below pass mark |
| Reassessment | P' = P + Σ(new − old) × exam_weight |

## API (FastAPI, scoped by `school_id` + role)
`GET /students/{id}/performance?level=` · `GET /students/{id}/predictions` · `GET /classes/{id}/risk-queue` ·
`GET /classes/{id}/topic-heatmap` · `GET /classes/{id}/summary` · `GET /students/{id}/report` · `POST /students/{id}/what-if` · `POST /interventions` · `PATCH /interventions/{id}` (start, complete, result) · `POST /recompute` · `POST /sync` · `GET|PUT /config` · `GET /jobs/{id}`
Every response includes `as_of` and `config_version`.

## Acceptance check
Open any Class 10 student and see, within 5 minutes of marks being published: subject ranges, risk,
top-3 priority topics, and the assessments behind each number. Seeded **Student A** must reproduce the PRD
example (Maths 68–76% Medium → 72–80% Low after reassessment).

## Project layout (target)
```
app/        main, config, db, models, schemas, deps
  engines/  performance, classify, trend, priority, prediction, risk, recommendation, reassessment
  services/ board_templates, erp_sync, pipeline, jobs
  api/      students, classes, interventions, admin
scripts/    seed_demo.py, run_pipeline.py
ui/         streamlit_app.py
tests/      golden + tenancy + e2e
```

## Troubleshooting
- `python3 --version` must be ≥ 3.9. For 3.12: `brew install python@3.12` and `PYTHON=python3.12 make setup`.
- Port in use: `make api PORT=8001`, then open http://localhost:8001.
- Reset data: delete `analytics.db` then `make seed`.


---
## Monorepo layout (product v2, in progress: see PLAN.md)
```
apps/api/    FastAPI service (engines, API, migrations, tests)   make api  ·  make test  ·  make migrate
apps/web/    Next.js app                                          make web-install  ·  make web  (http://localhost:3000)
infra/       docker-compose.yml, .env.example                     make up  (needs Docker Desktop)
```
Quick start without Docker: `make setup && make seed && make api` (API + the v1 prototype UI on :8000), then in a second terminal
`make web-install && make web` (the new Next.js app on :3000, which forwards `/api/*` to the API).

## Signing in (product v2)
`make seed` creates demo logins, all with the password `Demo-Password-2026` (set `DEMO_PASSWORD` to change it; they are skipped when `APP_ENV=production`):

| Email | Role | Lands on |
|---|---|---|
| admin@demo.school | School admin | /admin (invite people) |
| teacher@demo.school | Teacher | /teacher |
| student.a@demo.school | Student (Student A) | /student |
| parent.a@demo.school | Parent of Student A | /parent |

Run the API **without** `AUTH_ALLOW_HEADER_STUB` to use real logins: `cd apps/api && JWT_SECRET=$(openssl rand -hex 32) ../../.venv/bin/python -m uvicorn app.main:app --port 8000`, then `make web` and open http://localhost:3000.
Invitation and reset emails are printed to the API log until SMTP is configured (`SMTP_HOST`, `SMTP_PORT`; Mailpit in Docker).
`make api` turns the old header login on so the v1 prototype page at :8000 keeps working; never do that in production.
