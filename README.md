# Academic Analyzer

An explainable, multi-school student analytics product for understanding academic performance, identifying priority topics, predicting final-exam score ranges, and guiding interventions. The existing analytics engines and API are being carried forward into a product with real accounts and a role-based web app.

## Project status

The work completed so far is tracked in [PLAN.md](./PLAN.md). A dated record of every change is kept in [docs/CHANGELOG.md](./docs/CHANGELOG.md).

- **M0 — Monorepo and tooling:** API under `apps/api/`, Next.js app under `apps/web/`, Alembic migrations, Docker Compose configuration, Makefile commands, and GitHub Actions CI.
- **M1 — Identity and access:** password login, role-based sessions, refresh-token rotation, school switching, invitations, password reset, audit events, and guarded role landing pages.
- **Beyond M1:** school onboarding, academic structure, people, marks entry, analytics, the teacher/student/parent/admin apps, notifications, PostgreSQL row-level security, Redis background jobs, backups and a production Compose overlay are built; see PLAN.md for what is still open.

The analytics engines and existing analytics endpoints remain in the API. The new web app currently provides authentication flows, role-specific landing pages, and an admin invitation form; it is not yet the complete teacher, student, parent, or school-admin product described in the plan.

## Technology

- **API:** FastAPI, SQLAlchemy, Pydantic, Alembic; analytics and authentication code in `apps/api/`
- **Web:** Next.js App Router, React, TypeScript, Tailwind CSS, TanStack Query, Recharts, and Vitest in `apps/web/`
- **Local stack:** SQLite can be used for development. Docker Compose runs PostgreSQL 16, Redis, Mailpit, the API, a worker, a scheduler and the web app; production adds nginx with TLS
- **Analytics:** explainable, rule-based calculations and recommendations; the final exam is treated as a prediction target, not as an input

## Run locally without Docker

Requirements: Python and Node.js/npm. `make setup` creates the project virtual environment and installs the API development dependencies.

```bash
make setup
make seed
make api
```

In a second terminal, start the Next.js app:

```bash
make web-install
make web
```

Open [http://localhost:3000](http://localhost:3000). The web app forwards `/api/*` requests to the API's `/api/v1/*` routes, keeping authentication cookies same-origin. FastAPI's interactive API documentation is at [http://localhost:8000/docs](http://localhost:8000/docs), and the versioned health check is at [http://localhost:8000/api/v1/health](http://localhost:8000/api/v1/health).

`make api` enables `AUTH_ALLOW_HEADER_STUB=1` for the retained v1 prototype UI. The new Next.js app uses the real login flow. The header stub is for local compatibility only; do not enable it in a deployed environment.

### Demo accounts

`make seed` creates local demo accounts with the password `Demo-Password-2026` (override it with `DEMO_PASSWORD` before seeding). Demo accounts are not created when `APP_ENV=production`.

| Email | Role | Landing page |
|---|---|---|
| `admin@demo.school` | School admin | `/admin` |
| `teacher@demo.school` | Teacher | `/teacher` |
| `student.a@demo.school` | Student | `/student` |
| `parent.a@demo.school` | Parent | `/parent` |

These credentials are for local development only. Invitation and password-reset emails are logged by the API unless SMTP is configured.

## Run with Docker Compose

You need a Docker engine: Docker Desktop, or Colima (`brew install colima docker docker-compose`, then `colima start`).

Copy `infra/.env.example` to `infra/.env` and replace every `change-me` value, then:

```bash
make up
docker compose --env-file infra/.env -f infra/docker-compose.yml exec api python -m scripts.seed_demo   # optional demo data
```

The web app is on port `3000`, the API on `8000`, and Mailpit's inbox on `8025`; move any of them with `WEB_PORT`, `API_PORT` and so on in `infra/.env`. The stack is PostgreSQL, Redis, Mailpit, the API (which runs the migrations when it starts), a background worker, a nightly scheduler and the web app. The API connects to PostgreSQL as an ordinary role so that row-level security applies; see [docs/RUNBOOKS.md](./docs/RUNBOOKS.md). Stop the stack with `make down`. Do not commit `infra/.env`.

To go live on a server with HTTPS, see *Going live* in the runbooks (`make up-prod`).

## Tests and checks

Run the API and web test suites and the web linter with:

```bash
make test
make web-test
make lint
```

Browser tests drive the Google Chrome installed on your machine against a throwaway copy of the app (its own database and ports 8788 / 3188; it never touches your dev servers):

```bash
make e2e
```

For the web TypeScript check and production build:

```bash
cd apps/web
npm run typecheck
npm run build
```

## Repository map

```text
apps/api/       FastAPI application, analytics engines, migrations, scripts, and tests
apps/web/       Next.js application, authentication UI, API client, and web tests
infra/          Docker Compose stack and environment template
docs/           User guides, API reference, runbooks, upgrade notes, changelog, archived prototype plan
PLAN.md         Product architecture and milestone tracker
Makefile        Common setup, run, test, lint, and migration commands
```

## Documentation

- [Admin guide](./docs/ADMIN-GUIDE.md), [Teacher guide](./docs/TEACHER-GUIDE.md), [Student and parent guide](./docs/STUDENT-PARENT-GUIDE.md)
- [API reference](./docs/API-REFERENCE.md) (regenerate with `make docs-api`)
- [Runbooks](./docs/RUNBOOKS.md), [Upgrade notes](./docs/UPGRADE-NOTES.md), [ERP connection](./docs/ERP-ADAPTER.md)
- [Changelog](./docs/CHANGELOG.md)

For implementation status, deferred work, and acceptance checks, see [PLAN.md](./PLAN.md). The prototype plan is archived at [docs/PLAN-v1-prototype.md](./docs/PLAN-v1-prototype.md).
