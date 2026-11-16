# Product Plan v2 — Student Academic Intelligence & Final Exam Prediction

Source of truth: `Student Academic Intelligence & Final Exam Prediction — System Architecture.pdf` (PRD, Oct 9 2026).
Goal: an end-to-end product real schools can use, with its own logins for admins, teachers, students and parents.
Previous prototype plan: `docs/PLAN-v1-prototype.md`. Its engines are kept; the rest is rebuilt.

Tick boxes as subtasks land. Every task ends with a runnable check. "Golden" = a PRD worked-example number a test must reproduce.

---

## 0. What changes from the prototype, and why

| Area | Prototype (v1) | Product (v2) | Why |
|---|---|---|---|
| Identity | Header stub (`X-Role`) | Real accounts, passwords, JWT sessions, roles, invitations, password reset | No real login today; the PRD assumed myMschool's login, which we don't have |
| Tenancy | `school_id` filter in queries | Same, plus tenant resolved from the session, DB constraints, PostgreSQL row-level security on result tables | Belt and braces: a bug in one query must not leak another school's data |
| Marks source | CSV stand-in for myMschool | Teachers enter marks in the product; CSV import; ERP sync kept as an optional adapter | Without an ERP the product must own marks capture (FR-02 "import or sync") |
| Database | SQLite | PostgreSQL + Alembic migrations | Concurrency, migrations, RLS, production use |
| Jobs | In-process thread | RQ + Redis (what the PRD names) | Recompute on publish without blocking, survives restarts |
| Frontend | Vanilla JS served by FastAPI | Next.js (App Router, TypeScript) | Your choice; proper routing, role layouts, SSR, testing |
| Engines | `app/engines/*` | **Kept as is** (verified against the PRD, 102 tests) | Rewriting proven maths adds risk, not value |

---

## 1. Decisions and assumptions (confirm or change before M1)

- **Stack:** Next.js 15 + TypeScript + Tailwind + TanStack Query + Recharts (PRD names Recharts) · Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic + Pydantic · PostgreSQL 16 · Redis 7 + RQ · Docker Compose for local and single-server deploys. shadcn/ui remains optional and has not been added; the current authentication screens use app components.
- **Database:** PostgreSQL. MySQL stays possible through SQLAlchemy if the school's IT prefers it (we avoid Postgres-only SQL except in the optional RLS layer).
- **Roles:** `super_admin` (platform), `school_admin`, `teacher`, `student`, `parent`. A user can hold several memberships (one per school); a parent is linked to one or more students.
- **Auth:** email + password (argon2id), short-lived access JWT (15 min) + rotating refresh token in an httpOnly cookie, invitation flow for first login, password reset by email, optional TOTP for admins later. SSO (Google/Microsoft) is a later milestone, not the MVP.
- **Marks capture:** a teacher enters marks per assessment, per student, per topic in a grid; CSV import for bulk; the myMschool sync becomes one `ErpSource` adapter among several.
- **Sections** are a filter inside a class (PRD), stored on the enrolment, selectable everywhere a class is.
- **Email:** SMTP via environment variables (Gmail app password / SES / Postmark all work). Local dev uses Mailpit.
- **Python version:** the API container uses 3.12 (PRD). Code stays 3.9-compatible until the Docker setup is in place.
- **Hosting target:** one Linux VM (or Render/Railway/Fly) with Docker Compose; managed Postgres optional. Kubernetes is out of scope.

Open questions for you (answers change details, not the structure):
1. PostgreSQL or MySQL?
2. Should parents have accounts in the first release, or only students (parents share the student login)?
3. Do you want marks entry per topic (PRD Phase 1) only, or also per question (Phase 2) now?
4. Which email provider will you use?

---

## 2. Target architecture

```
 Browser (Next.js app, role-based routes)
    │  HTTPS, JSON, httpOnly cookies
    ▼
 Next.js server (apps/web)  ──────────────────────────────┐
    │  server components call the API with the user's token  │ static assets, SSR
    ▼                                                        │
 FastAPI (apps/api)  ── auth, tenancy, CRUD, marks, analytics API, jobs enqueue
    │              │
    │              └──► Redis ──► RQ worker (recompute, imports, email, nightly jobs)
    ▼
 PostgreSQL (one database, every row tagged with school_id; RLS on result tables)
```

Repo layout (monorepo, same GitHub repo):
```
apps/api/        FastAPI service (today's app/ moves here; engines kept)
apps/web/        Next.js app
packages/shared/ OpenAPI-generated TypeScript client + shared types
infra/           docker-compose.yml, Dockerfiles, nginx, .env templates
docs/            PRD notes, ADRs, runbooks, this plan's archive
```

---

## 3. Roles and permissions

| Capability | super_admin | school_admin | teacher | student | parent |
|---|---|---|---|---|---|
| Create schools, clone board templates, platform settings | ✓ | | | | |
| Manage users, invitations, roles in own school | | ✓ | | | |
| Academic years, classes, sections, subjects, topics, exam weights | | ✓ | view | | |
| Assessment types & weights, thresholds, recommendation rules (config versions) | | ✓ | view | | |
| Create assessments, tag topics, enter and publish marks | | ✓ | own classes/subjects | | |
| Dashboards: class, risk queue, heatmap, reports | | all classes | own classes | | |
| Student report, drill-down, factors | | all | own classes | self | linked children |
| Assign / progress interventions, enter reassessment marks | | ✓ | own classes | | |
| Student requests (ask for help) | | review | review | create | create for child |
| What-if (Phase 1.5) | | ✓ | ✓ | self | child |
| ERP sync, recompute, jobs, audit log | | ✓ | | | |

Enforcement: role checks in the API (dependency per route) **and** data scoping (teacher → only classes they are assigned to; student → self; parent → linked students). The frontend hides what the API forbids, never the other way round.

---

## 4. Data model (PRD's 16 tables + what a product needs)

Kept from the PRD: `school, class, subject, domain, topic, student, enrolment, assessment_type, assessment, question, question_topic, score, performance_record, prediction_record, recommendation, intervention, analytics_config`.

Added:
| Table | Purpose |
|---|---|
| `user` | email, password hash, name, status, last login, TOTP secret (later) |
| `membership` | user ↔ school ↔ role (a user can belong to several schools) |
| `teacher_assignment` | teacher ↔ class ↔ section ↔ subject (what a teacher may see and mark) |
| `guardian` | parent user ↔ student link, relationship |
| `invitation` | token, email, role, school, expiry, accepted_at |
| `refresh_token` | hashed token, user, device, expiry, revoked_at (rotation + logout everywhere) |
| `password_reset` | hashed token, expiry, used_at |
| `academic_year` | per school: name, start, end, is_current |
| `section` | per class: name (A, B…) — PRD treats it as a filter; it still needs a list |
| `marks_sheet` | one per assessment: draft/published state, published_at/by (publish is the recompute trigger) |
| `import_job` | CSV imports: file name, status, row errors |
| `student_request` | help requests (kept from v1, proposed addition) |
| `audit_log` | who did what, when, to which record, old → new |
| `notification` | in-app notifications (FR-20 later) |

Rules carried over: every table has `school_id` (except `user`, which is cross-school); result tables are append-only with `as_of` + `config_version`; the final exam is never an input.

---

## 5. API surface (FastAPI, `/api/v1`)

- **Auth:** `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/accept-invitation`, `GET /auth/me` (memberships, active school, role)
- **Platform (super_admin):** `POST /schools`, `POST /schools/{id}/clone-template`, `GET /schools`
- **School admin:** users & invitations, academic years, classes, sections, subjects/domains/topics (from v1 setup API), assessment types, config (thresholds, rules, student targets), teacher assignments, guardians, audit log, jobs, sync
- **Marks:** `POST /assessments`, `PUT /assessments/{id}/tags`, `GET/PUT /assessments/{id}/marks` (grid), `POST /assessments/{id}/publish`, `POST /imports/marks` (CSV), `GET /imports/{id}`
- **Analytics (PRD endpoints, kept):** `GET /students/{id}/performance?level=`, `GET /students/{id}/predictions`, `GET /students/{id}/report`, `POST /students/{id}/what-if`, `GET /classes/{id}/risk-queue`, `GET /classes/{id}/topic-heatmap`, `GET /classes/{id}/summary`, `POST /interventions`, `PATCH /interventions/{id}`, `POST /recompute`
- **Students/parents:** `GET /me/children`, `GET /students/{id}/plan`, `POST /student-requests`
- Every response carries `as_of` and `config_version` where a computed number appears. OpenAPI spec is the contract; the TypeScript client is generated from it.

---

## 6. Frontend routes (Next.js App Router)

```
/login  /forgot-password  /reset-password/[token]  /invite/[token]
/(admin)      /admin/dashboard  /admin/users  /admin/academic-years  /admin/classes  /admin/structure
              /admin/assessment-types  /admin/thresholds  /admin/rules  /admin/sync  /admin/audit  /admin/analytics
/(teacher)    /teacher/dashboard  /teacher/risk-queue  /teacher/heatmap  /teacher/students/[id]
              /teacher/assessments  /teacher/assessments/[id]/marks  /teacher/interventions  /teacher/reassessments
              /teacher/requests  /teacher/reports  /teacher/what-if
/(student)    /student/report  /student/plan  /student/progress  /student/what-if  /student/help
/(parent)     /parent  (child switcher)  → same screens as student, read-only
/(platform)   /platform/schools
```
Shared shell: sidebar by role, class + section selector (teacher/admin), school switcher (multi-membership), Spec/help drawer kept from the artifact, light theme matching the artifact.

---

## 7. Milestones, tasks, subtasks

### M0 — Monorepo, tooling, environments
- [x] 0.1 Move `app/`, `scripts/`, `tests/` to `apps/api/`; keep tests green (the v1 UI moved to `apps/api/legacy_web`, still served at :8000 until the Next.js app replaces it)
- [x] 0.2 Scaffold `apps/web` (Next.js 15, TS, Tailwind, TanStack Query, Recharts, ESLint, Prettier, Vitest). shadcn/ui remains optional; Playwright was added later: `make e2e`, 46 browser tests (see CHANGELOG, 2026-10-31)
- [x] 0.3 `infra/docker-compose.yml`: postgres, redis, mailpit, api, worker, scheduler, web; `infra/.env.example`. **Run for the first time on 2026-10-31 (Colima):** found and fixed a missing `PyJWT`/`argon2-cffi`/`email-validator` in `requirements.txt`, and split the database roles so row-level security applies to the API
- [x] 0.4 Alembic set up; initial migration `0001` generated from the models; a test fails if models and migrations drift
- [x] 0.5 `Makefile` targets: `setup`, `seed`, `test`, `api`, `web`, `web-test`, `lint`, `up`, `down`, `migrate`, `revision` (`make e2e` arrives with Playwright)
- [x] 0.6 GitHub Actions `.github/workflows/ci.yml`: pytest on Python 3.12; lint, typecheck, vitest and build for the web app, on `main`, `dev`, `uat` and pull requests
- Check: `docker compose up` → API health at :8000, web at :3000. **Verified without Docker so far:** API + web start together and `GET :3000/api/health` returns `{"status":"ok"}` through the Next.js proxy; 129 API tests + 14 web tests pass (latest M1 check).

### M1 — Identity, sessions, tenancy (the missing core)
- [x] 1.1 Tables: user, membership, guardian, refresh_token, invitation, password_reset, audit_log (+ migration `0002`)
- [x] 1.2 Password hashing (argon2id), 10-character minimum, lockout after 5 failures for 15 minutes, identical error for unknown email and wrong password
- [x] 1.3 Access JWT (15 min) + rotating refresh token (14 days) in httpOnly cookies; reuse of a rotated token revokes the whole session family; logout and logout-everywhere
- [x] 1.4 Invitation flow: admin invites by email → single-use link (7 days) → set password → signed in; an existing account just gains the new school
- [x] 1.5 Forgot/reset password by email (1 hour, single use, signs out every device); change-password
- [x] 1.6 `get_ctx` reads the token and re-checks the membership on every request (removing someone takes effect at once); roles teacher / admin / student / parent; parent sees linked children only; CSRF header required for cookie writes. The old header stub survives only behind `AUTH_ALLOW_HEADER_STUB=1` for the v1 prototype page
- [x] 1.7 School switcher: `POST /auth/switch-school` + selector in the app header (shown when a user belongs to several schools)
- [x] 1.8 Audit log: every state-changing request (who, what, status) plus every sign-in event; request bodies are never stored
- [x] 1.9 PostgreSQL row-level security on the tables holding student data and results (score, performance/prediction records, recommendation, intervention, student_request, mark_draft, notification). Migration `0011`; `app/rls.py`; each request/job is bound to its school, an unbound session sees nothing; 8 tests (`tests/test_rls.py`, run by `make test-pg`) including a mutation check that they fail with the policy off. The school_id filters stay as the first lock
- [x] 1.10 Next.js: `/login`, `/forgot-password`, `/reset-password/[token]`, `/invite/[token]`, role home pages with a guard, cookie middleware, silent refresh with retry in the API client, admin "Invite someone" form
- Check (done): all four demo roles sign in through the Next.js proxy; teacher gets 403 on admin routes; student and parent are limited to their own records; signed-out visitors are redirected to /login. 129 API tests, 14 web tests.
- M1 leftovers: super-admin "choose a school" is done (2026-11-16: an Open button on the platform schools list, a Back to all schools button inside); TOTP for admins is still later; rate limiting by IP was done in M10

### M2 — School onboarding and academic structure (FR-01, FR-03)
- [x] 2.1 super_admin: create school, choose board, clone template (reuse `board_templates.py`), first admin invitation
- [x] 2.2 Academic years (current year flag), classes per year, sections per class
- [x] 2.3 Subjects → domains → topics with exam weights (reuse `setup.py` services and guards: weights sum to 1, no delete with marks)
- [x] 2.4 Assessment types & weights; thresholds; recommendation rules; student targets — all saved as config versions (reuse `config.py`)
- [x] 2.5 Admin UI for all of the above (tables with search/filter/paging, add/edit/delete modals as in the artifact)
- Check: new school set up end to end in the UI in under 10 minutes; config history shows versions with who/what

### M3 — People: students, enrolments, teachers, parents (FR-02 part 1)
- [x] 3.1 Students & enrolments (class + section + year), bulk CSV import with row-level error report
- [x] 3.2 Teacher assignments (class, section, subject); class-teacher flag
- [x] 3.3 Guardians: link parent accounts to students; invitations for students/parents (bulk)
- [x] 3.4 Admin UI: people pages, import wizard (upload → preview → errors → commit)
- Check: import 300 students from CSV; a teacher sees only assigned classes; a parent sees only linked children

### M4 — Assessments and marks capture (FR-02 part 2, FR-03, FR-04)
- [x] 4.1 Create assessment (class, section(s), subject, type, date, max marks) and tag topics with marks per topic (sum = max)
- [x] 4.2 Marks grid: students × topics, keyboard-friendly, absent flag, autosave as draft, validation (≤ max)
- [x] 4.3 Publish: locks the sheet, writes `score` rows, enqueues recompute for affected students (5-minute SLA)
- [x] 4.4 CSV import of marks (template download, mapping, errors)
- [x] 4.5 ERP adapter: keep `erp_sync.py` behind an `ErpSource` interface; CSV adapter now, MySQL adapter stub documented
- [x] 4.6 Reassessment sheets reuse the same grid (one topic, created by the loop)
- Check: teacher enters a class test for 40 students in the grid, publishes, predictions update within 5 minutes; import rejects bad rows without losing good ones

### M5 — Analytics engines on the new platform (FR-05..FR-15)
- [x] 5.1 Port engines unchanged; adapt `evidence.py` loaders to new models (sections, marks_sheet state: only published marks count). Both score loaders now filter `Assessment.status == 'published'`; a test proves a draft zero changes nothing and counts once published. Sections need no engine change: engines work per student
- [x] 5.2 Pipeline on RQ: per-student jobs (marks publish queues just the students on the sheet), per-school nightly full recompute (`python -m app.scheduler`), retry on a 10s/60s/300s back-off + dead-letter list with `POST /jobs/{id}/retry`, job status API unchanged. `python -m app.worker`; chosen automatically when `REDIS_URL` is set, thread runner otherwise. 9 tests against a real Redis; verified live with separate API and worker processes on Postgres. Compose gains `worker` and `scheduler` services (not yet run in containers)
- [x] 5.3 Config versions drive recompute (same as v1); results append-only; replay by `as_of`. New read-only `GET /students/{id}/replay?as_of=&config_version=`; tests cover replay vs stored, earlier dates, old settings versions, nothing written, append-only recompute
- [x] 5.4 Golden tests re-run on PostgreSQL (Student A table, priorities, loop 72.4 → 76.4). `make test-pg` runs the whole API suite on PostgreSQL 16 with RLS on: 366 + RLS tests pass
- [x] 5.5 Performance: 1,000 students × 5 subjects (160,000 marks) recompute in **139.6 s** on one process against PostgreSQL 16 (target 300 s), 0 errors; `python -m scripts.load_test`. EXPLAIN on the hot queries shows every one already uses the composite `(school_id, student_id)` indexes at ≤ 2 ms per student, so **no index was added**: ~70% of the time is pandas arithmetic in `summarize_topics`. Row-level security adds no measurable cost (12.4 s vs 12.0 s for 100 students)
- Check: all golden tests green on Postgres; load test passes the SLA

### M6 — Teacher workspace (FR-16)
- [x] 6.1 Shell: sidebar, class + section selector, school switcher, help drawer
- [x] 6.2 Dashboard: cards, risk by subject, needs attention, schedule, activity (from audit log), class trend, weakest topics
- [x] 6.3 Risk queue (search, filters, paging, sort High → gap), topic heatmap (bands, provisional outline)
- [x] 6.4 Student report: subject → domain → topic drill-down, range tracks, source modals (assessments behind every number), factors, prediction history, progress chart (Recharts)
- [x] 6.5 Interventions: recommended → assign → start → complete → reassess; limit of 3; tracker with before/after
- [x] 6.6 Reports (10 from v1) with CSV download (real downloads now that we're not in an artifact)
- [x] 6.7 What-if simulator (Phase 1.5, via API, never stored)
- Check: Playwright e2e reproduces the PRD loop for Student A through the UI

### M7 — Student and parent apps (FR-16)
- [x] 7.1 Student: My Report, What To Do Next, My Progress, Ask For Help, What If
- [x] 7.2 Parent: child switcher, same screens read-only, request on behalf of child
- [x] 7.3 Mobile-first layout check (phone width), PWA manifest (installable)
- Check: student sees only self; parent sees only linked children; e2e on phone viewport

### M8 — Admin console
- [x] 8.1 Users & roles, invitations, lockouts, force password reset
- [x] 8.2 Thresholds, rules, assessment types, student targets (config versions with diff view)
- [x] 8.3 Sync & jobs page (job history, retry), audit log viewer with filters
- [x] 8.4 School analytics: risk by class/section/subject, weakest topics school-wide, prediction accuracy after finals (actual vs predicted once Yearly marks exist)
- Check: admin changes a threshold → new version → recompute job visible → numbers change; audit shows it

### M9 — Email and notifications
- [x] 9.1 Transactional email: invitation, password reset, "marks published" summary to class teacher
- [x] 9.2 In-app notifications table + bell (requests, reassessments to mark, risk raised)
- [x] 9.3 FR-20 early-warning alerts (risk rises to High): in-app now, email/SMS behind a per-school flag (PRD "Later")
- Check: emails arrive in Mailpit locally; notification bell counts match

### M10 — Hardening and operations
- [x] 10.1 Security: rate limiting on auth routes, CSRF on cookie auth, CORS allowlist, security headers, dependency audit, secrets only via env
- [x] 10.2 Backups: `infra/backup/backup.sh` (pg_dump, integrity check, checksum, optional S3 upload, retention) and `restore.sh`; restore rehearsed once (31 tables / 6,208 rows identical, RLS intact). Needs a dedicated `BYPASSRLS` backup role: a dump as the app role fails under RLS. **Not exercised:** S3 upload and an installed nightly timer
- [x] 10.3 Observability: structured logs, request IDs, Sentry (or equivalent) for API and web, health/readiness endpoints, job metrics
- [x] 10.4 Accessibility pass (keyboard, contrast, labels) and i18n scaffold (strings in one place). Keyboard/ARIA pass (`347f1c7`); colour contrast fixed (darker neutral-500 token, no more neutral-400 text, amber/green text, notification badge); table action headers labelled; **Lighthouse accessibility 100 on all 27 pages audited** (see CHANGELOG). i18n scaffold `apps/web/src/lib/i18n` with the three sidebars moved into it; the remaining inline strings move over gradually as screens are touched
- [x] 10.5 Data lifecycle: academic year rollover, archive old results, GDPR-style export/delete of a student
- Check: OWASP top-10 checklist reviewed; restore drill done; Lighthouse accessibility ≥ 90

### M11 — Release
- [x] 11.1 Production Docker images, Compose deploy on one VM with nginx + TLS (Let's Encrypt). `infra/docker-compose.prod.yml` + `infra/nginx/`: only nginx published, TLS-only cookies, HSTS and hardening headers; verified locally with a self-signed certificate. **Not verified:** a real Let's Encrypt issuance/renewal and a real SMTP service (both need a public domain/account). `python -m scripts.create_owner` creates the first platform owner in a fresh database
- [x] 11.2 Demo seed (Student A + two classes) and a blank-school path. `make seed` builds the demo school (Class 9 and Class 10, Student A matching the PRD table). The blank path is the platform owner creating a school from a board template at `/platform` (no demo data), the invited admin working through the five setup steps; `tests/test_acceptance.py` walks that whole path
- [x] 11.3 Acceptance against the PRD: "a teacher can open any Class 10 student and see, within 5 minutes of marks being published, the subject range, risk, top three priority topics and the assessments behind each number". `tests/test_acceptance.py`: a brand-new school, real sign-ins, three Class 10 students and a Mathematics teacher, two tests published through the grid; the teacher's report shows the range, risk and confidence, up to three ranked priority topics and both tests by name, in about a second here (limit 300 s); a strong, middle and weak student rank correctly; a draft shows nothing; another school cannot open the student. Runs on SQLite and PostgreSQL with RLS. **Not covered:** a real-browser click-through (Playwright is still not set up), and a large sheet on a busy queue (a 1,000-student full recompute is 140 s, a class sheet a few seconds)
- [x] 11.4 Docs: admin guide, teacher guide, API reference (OpenAPI), runbooks, upgrade notes (`docs/`; student/parent guide added; API reference generated by `make docs-api`; backup and Docker steps in the runbooks are untested)
- Check: a fresh VM goes from zero to a working school with the docs alone

---

## 8. Non-functional requirements and how each is met

| Requirement (PRD) | How |
|---|---|
| Every table and API call scoped by `school_id` | Tenant from the session, scoped queries, FK + unique constraints per school, RLS on result tables, tenancy tests per endpoint |
| Recompute within 5 minutes of publish | Publish enqueues only affected students; RQ workers scale horizontally; SLA load test in M5 |
| Every computed figure stores inputs and config version | Append-only result rows with `inputs`, `as_of`, `config_version` (kept from v1) |
| Explainable first | Source modals and `/report` payload list the assessments behind each number |
| Estimate, never promise | Ranges with confidence and factors everywhere; what-if labelled and never stored |
| Rules before ML | Rule engine only; ML is Phase 3 behind the backtest gate (FR-18 report first) |

---

## 9. Requirement traceability

| FR | Where it lands |
|---|---|
| FR-01 structure | M2 |
| FR-02 import/sync | M3 (people), M4 (marks, CSV, ERP adapter) |
| FR-03 assessments & weights | M2 (types), M4 (create) |
| FR-04 topic tagging | M4 |
| FR-05..07 performance, bands, provisional | M5 (engines kept) |
| FR-08 trend | M5 |
| FR-09 priority | M5 |
| FR-10..13 prediction, risk, domain risk, factors | M5, shown in M6/M7 |
| FR-14 recommendations | M5, M6 |
| FR-15 reassessment loop | M4 (sheet), M5, M6 |
| FR-16 dashboards | M6, M7, M8 |
| FR-17 what-if (1.5) | M6.7, M7.1 |
| FR-18 backtest (1.5) | M8.4 (accuracy after finals), full backtest later |
| FR-19 LLM narrative (later) | not planned here |
| FR-20 alerts (later) | M9.3 (in-app first) |

---

## 10. Testing strategy

- **API:** pytest against PostgreSQL in CI (testcontainers or the compose service); golden tests from the PRD kept; tenancy test for every endpoint (a fixture tries each route as the wrong school/role and expects 403/404).
- **Engines:** unit tests kept from v1; property tests for monotonic rules (risk never lowers, range capped at 10).
- **Web:** Vitest for components and the API client; Playwright e2e for login per role, marks entry → publish → prediction change, the Student A loop, parent scoping.
- **Load:** a script seeding 1,000 students; recompute SLA measured in CI nightly.
- **Security:** dependency audit in CI; auth-route rate-limit tests; CSRF tests.

## 11. Environments

| Env | Where | Data |
|---|---|---|
| local | docker compose (postgres, redis, mailpit) | demo seed |
| staging | one VM or Render | anonymised copy |
| production | one VM + managed Postgres, nightly backups | real |

Secrets via environment only; `.env.example` committed, `.env` never.

## 12. Out of scope for this release
Question-level answer sheets (Phase 2), ML models (Phase 3), LLM narratives (Phase 4), cross-school benchmarks, real-time streaming, native mobile apps (the web app is responsive and installable), SSO.

## 13. Execution order
M0 → M1 → M2 → M3 → M4 → M5 → M6 → M7 → M8 → M9 → M10 → M11.
M1 is the gate: nothing user-facing is built on the header stub. M5 is mostly porting (engines exist). M6–M8 are the bulk of the frontend work and can overlap once the API contracts (OpenAPI) are frozen at the end of M5.
