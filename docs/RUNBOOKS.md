# Runbooks

Operational procedures for whoever runs an Academic Analyzer installation. Items marked **untested** are written from the design and have not been run on a real deployment; the items still unproven are listed in [PLAN.md](../PLAN.md) and in *Going live* below.

## Configuration reference

All settings are environment variables on the API (`infra/.env` for Docker Compose; never commit it).

| Variable | Default | Purpose |
|---|---|---|
| `DB_URL` | `sqlite:///analytics.db` | Database. Use `postgresql+psycopg://user:pass@host:5432/db` in production. |
| `JWT_SECRET` | insecure dev value | Signs session tokens. If unset the API logs a warning and uses a built-in development secret, so **always set it** outside local development, to a long random string. |
| `COOKIE_SECURE` | `0` | Set to `1` when served over HTTPS so cookies are sent only over TLS. |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed browser origins. |
| `WEB_URL` | `http://localhost:3000` | Public address used in the links inside emails. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | port `1025` | Outgoing mail. Without `SMTP_HOST`, emails are written to the API log. |
| `MAIL_FROM` | `Academic Intelligence <no-reply@academic.local>` | From address. |
| `ERP_SOURCE` | `csv` | `csv`, `mysql` or `none`. See [ERP-ADAPTER.md](./ERP-ADAPTER.md). |
| `ERP_DIR`, `ERP_SQL_DIR`, `MYSQL_*` | | ERP source settings. |
| `APP_ENV` | | `production` stops demo accounts being created. |
| `REDIS_URL` | unset | Set to use Redis + a worker for background jobs (see *Background jobs*). |
| `NIGHTLY_AT` | `02:00` | Time the scheduler queues the nightly recompute. |
| `AUTH_ALLOW_HEADER_STUB` | off | Legacy prototype login. **Never set in a deployed environment.** |

Docker Compose also uses `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`.

## PostgreSQL

Use PostgreSQL 16 for anything real. Create a normal login role that owns the database, then migrate and seed:

```bash
createuser --pwprompt academic            # no --superuser; never grant BYPASSRLS
createdb --owner=academic academic
export DB_URL=postgresql+psycopg://academic:PASSWORD@localhost:5432/academic
make migrate
```

**Row-level security** (migration `0011`) makes the database itself refuse another school's rows in score, performance_record, prediction_record, recommendation, intervention, student_request, mark_draft and notification. Each web request and each background job tells the database which school it is working for (`app.school_id`, per transaction). A connection that has not said gets no rows at all. `make seed` and `scripts/run_pipeline` are tools that span schools and opt out explicitly. Superusers and `BYPASSRLS` roles ignore RLS, so if your isolation seems missing, check `select rolsuper, rolbypassrls from pg_roles where rolname = current_user;`.

Run the same tests on PostgreSQL with `make test-pg` (each test gets its own schema in the `academic_test` database).

## Background jobs (Redis + RQ)

Recompute after marks are published, ERP sync and the nightly run are jobs. With `REDIS_URL` set they go to Redis and a **worker process** runs them; without it they run on a thread inside the API (fine for one developer, not for production).

```bash
export REDIS_URL=redis://localhost:6379/0
python -m app.worker        # runs jobs; start one per CPU you want to give it
python -m app.scheduler     # queues the nightly full recompute of every school at NIGHTLY_AT (default 02:00, local time)
```

- A job that raises is **retried three times** (after 10 s, 60 s, 5 min). After that it sits in the **failed list** (RQ's dead-letter registry) with its error, for 14 days. **Jobs, sync and audit** shows it as failed; an admin can put it back with `POST /api/v1/jobs/{id}/retry`.
- `GET /health` reports `jobs: {queued, running, failed}`. A growing `queued` with `running: 0` means no worker is running; a non-zero `failed` needs looking at.
- If Redis is unreachable `/health` says `degraded` and queuing a job fails; the rest of the app keeps working.
- To inspect or empty the queue: `rq info --url $REDIS_URL`, `rq empty analytics --url $REDIS_URL`.

## Capacity

Measured on a laptop with PostgreSQL 16 (`python -m scripts.load_test --students 1000 --subjects 5`, a throwaway database): a full recompute of 1,000 students across 5 subjects (160,000 marks) takes about 140 s on one worker, roughly 0.14 s per student. It is CPU-bound in the analytics, not in the database, so more schools run in parallel by starting more workers. The nightly run recomputes each school as one job.

## Start, stop, check

```bash
make up        # whole stack in Docker: postgres, redis, mailpit, api, worker, scheduler, web
make logs
make down
```

Without Docker: `make setup && make seed && make api` and, in another terminal, `make web-install && make web`.

**Health:** `GET /api/v1/health` returns `{status, db, jobs:{queued, running}}`. `status` is `degraded` when the database is unreachable. Through the web app: `GET :3000/api/health`.

## Symptom: login shows "Request failed (500)"

The web app is up but the API is not reachable. Check that the API is running on port 8000 (`curl localhost:8000/api/v1/health`) and start it with `make api` or `make up`.

## Symptom: someone cannot log in

1. Five wrong passwords lock an account for 15 minutes. An admin can unlock it under **Users and access**.
2. Repeated login or forgot-password attempts from one address return 429 with `Retry-After: 60`; wait a minute.
3. The user may be deactivated. Admin: **Users and access**, Activate.
4. Lost password: the user uses **Forgot password**, or an admin uses **Force reset** and shares the link.

## Symptom: invitation or reset email never arrives

- With no `SMTP_HOST` set, nothing is sent; the link is in the API log. Search for the person's email.
- With SMTP set, check `SMTP_*` and `MAIL_FROM`, and that `WEB_URL` is the public address (otherwise the links point at localhost).
- Locally, Mailpit shows every message at http://localhost:8025.
- Fallback: an admin can use **Force reset** to get a link to hand over directly.

## Symptom: marks published but predictions did not change

1. Open **Jobs, sync and audit**. Look for a recompute job for the school; `failed` shows the error.
2. Confirm the sheet was published, not only saved as a draft. Drafts count for nothing.
3. Confirm each subject's topic weights total exactly 100%.
4. Trigger a recompute from the same page.

## ERP sync

Run from **Jobs, sync and audit**, or `POST /api/v1/sync`. It is read-only and recomputes only the students whose marks changed. If it says no ERP is connected, check `ERP_SOURCE`. Matching rules and troubleshooting are in [ERP-ADAPTER.md](./ERP-ADAPTER.md).

## Creating a school (platform owner)

Sign in as the platform owner and use `/platform`: name the school, choose a board template (copies the standard subjects and topics), and give the first admin's email. The admin receives an invitation.

## Database migrations

```bash
make migrate                       # apply all pending migrations
make revision m="describe change"  # create a new one after changing models
```

A test fails if the models and migrations disagree, so run `make test` before committing a model change. Back up before migrating a production database.

## Backups and restore

Scripts: [infra/backup/backup.sh](../infra/backup/backup.sh) and [infra/backup/restore.sh](../infra/backup/restore.sh). The restore was rehearsed once on this project (below).

**Use a dedicated backup role.** The app's role cannot read other schools' rows under row-level security, so `pg_dump` run as the app role *fails* (and leaves a partial file). Create a read-only role that is allowed past RLS, once:

```sql
CREATE ROLE academic_backup LOGIN PASSWORD '...' NOSUPERUSER BYPASSRLS;
GRANT pg_read_all_data TO academic_backup;
GRANT CONNECT ON DATABASE academic TO academic_backup;
```

**Back up** (run nightly from cron or your scheduler, e.g. `15 2 * * * BACKUP_DATABASE_URL=... /srv/academic/infra/backup/backup.sh`):

```bash
BACKUP_DATABASE_URL=postgresql://academic_backup:PASSWORD@db-host:5432/academic \
BACKUP_DIR=/var/backups/academic  BACKUP_KEEP_DAYS=14  infra/backup/backup.sh
# optional off-site copy to S3-compatible storage (aws CLI needed): BACKUP_S3_URI=s3://my-bucket/academic/
```

It writes `academic-<UTC time>.dump` plus a `.sha256`, checks the file can be read back and has the expected tables (otherwise it keeps nothing and exits non-zero), uploads it if `BACKUP_S3_URI` is set, and deletes local copies older than `BACKUP_KEEP_DAYS`. **Alert on a non-zero exit**, and keep a copy off the server.

**Restore** into a new, empty database (never over the live one):

```bash
createdb --owner=academic academic_restored
RESTORE_DATABASE_URL=postgresql://academic:PASSWORD@db-host:5432/academic_restored \
  infra/backup/restore.sh /var/backups/academic/academic-20261031T021500Z.dump
```

It verifies the checksum, refuses a database that already has tables, restores, and prints the migration version and row counts. To recover for real, stop the API and worker, point `DB_URL` at the restored database, run `make migrate` if the code is newer than the backup, and start them again. Row-level security policies come back with the data.

**Rehearsal (2026-10-31, laptop, PostgreSQL 16):** backed up the dev database (31 tables, 6,208 rows, 196 KB), restored into a fresh database, and compared every table's row count: identical. The restored database came back at migration `0011` with all 8 RLS policies, and the API read school 1's 2,680 marks from it while an unbound session saw none.

**Not yet exercised:** the S3 upload (needs a real bucket and the aws CLI), the cron schedule (no timer is installed on the dev machine), and a restore on a different machine or major PostgreSQL version. Rehearse the restore again on your real server before relying on it, and after any PostgreSQL upgrade.

## Docker Compose

`make up` starts: **postgres** (owner role `POSTGRES_USER`, plus the roles `academic_app` and `academic_backup` created on first start by `infra/postgres/init-roles.sh`), **redis**, **mailpit** (catches all email at `:8025`), **api** (runs `alembic upgrade head` as the owner, then serves as `academic_app`), **worker**, **scheduler** and **web**. The worker and scheduler wait for the API to be healthy, so migrations always run first.

- **Why two database roles.** PostgreSQL superusers ignore row-level security. The API, worker and scheduler connect as `academic_app`; only migrations (`MIGRATE_DB_URL`) use the owner.
- **Demo data:** `docker compose --env-file infra/.env -f infra/docker-compose.yml exec api python -m scripts.seed_demo`.
- **Ports:** change any with `POSTGRES_PORT`, `REDIS_PORT`, `MAIL_UI_PORT`, `SMTP_PORT`, `API_PORT`, `WEB_PORT` in `infra/.env`.
- **A Docker engine** is needed: Docker Desktop, or Colima (`colima start`).
- **Data lives in the `pgdata` volume.** `make down` keeps it; `docker compose ... down -v` deletes it.
- **Verified (2026-10-31, Colima on a Mac):** the stack builds and starts healthy; login through the web proxy works; a job queued by the API runs in the worker container; the invitation email reaches Mailpit; the API's role is not a superuser and sees no rows without a school; `backup.sh` works against the containerised database.

## Going live (one server, HTTPS)

1. A Linux server with Docker, and a DNS name pointing at it.
2. `cp infra/.env.example infra/.env` and set every secret (`openssl rand -base64 48` is fine), plus `SERVER_NAME=academic.myschool.org` and the mail settings `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`.
3. Get a certificate and put `fullchain.pem` and `privkey.pem` in `infra/certs/` (never commit them). With Let's Encrypt, for example: `certbot certonly --standalone -d academic.myschool.org` (stop anything on port 80 first), then copy `/etc/letsencrypt/live/academic.myschool.org/{fullchain,privkey}.pem` into `infra/certs/`. Renew every ~60 days and run `docker compose ... exec nginx nginx -s reload`.
4. `make up-prod`. Only nginx publishes ports (80, which redirects, and 443); PostgreSQL, Redis, the API and the web container are reachable only inside the Docker network. Cookies are marked secure and `APP_ENV=production` stops demo accounts being created.
5. A fresh database has no platform owner (the demo seed's `owner@demo.platform` must never be used in production). Create yours, then sign in and create schools at `/platform`:
   ```bash
   docker compose --env-file infra/.env -f infra/docker-compose.yml -f infra/docker-compose.prod.yml exec -it api \
     python -m scripts.create_owner --email you@myschool.org --name "Your Name"
   ```
   It asks for the password (10+ characters). Running it again for the same email resets that password and unlocks the account.
6. Set up the nightly backup ([Backups and restore](#backups-and-restore)).

**Verified (2026-10-31, locally, with a self-signed certificate on spare ports):** HTTP redirects to HTTPS; the page is served over HTTP/2 with HSTS, `nosniff`, `X-Frame-Options` and a referrer policy; login over HTTPS sets `Secure` cookies; PostgreSQL and the API are not reachable from outside. **Not verified:** issuing or renewing a real Let's Encrypt certificate (needs a public domain), outgoing mail through a real SMTP service, and running on a Linux server rather than a Mac.

## Security checklist before going live

- `JWT_SECRET` and database passwords are long, random and not the example values.
- `COOKIE_SECURE=1` and the site is served over HTTPS.
- `AUTH_ALLOW_HEADER_STUB` is unset and `APP_ENV=production`.
- `CORS_ORIGINS` lists only your web address.
- Demo accounts (`*@demo.school`, `owner@demo.platform`) do not exist.
- The API connects to PostgreSQL as an **ordinary role** (not a superuser, no `BYPASSRLS`): row-level security is skipped for those. See *PostgreSQL* below.
