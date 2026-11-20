# Monorepo helpers. API lives in apps/api, web in apps/web, containers in infra/.
PYTHON ?= python3
VENV   := $(CURDIR)/.venv
PY     := $(VENV)/bin/python
API_PORT ?= 8000
WEB_PORT ?= 3000
COMPOSE := docker compose -f infra/docker-compose.yml --env-file infra/.env

PG_TEST_URL ?= postgresql+psycopg://academic:academic-dev@localhost:5432/academic_test

.PHONY: setup seed test test-pg e2e stress stress-pg pilot api web web-install web-test lint up up-prod down logs migrate revision clean docs-api school250

setup:                      ## python venv + API dependencies
	$(PYTHON) -m venv $(VENV)
	$(PY) -m pip install --upgrade pip
	$(PY) -m pip install -r apps/api/requirements-dev.txt

seed:                       ## demo data (SQLite unless DB_URL is set)
	cd apps/api && $(PY) -m scripts.seed_demo --reset

test:                       ## API tests
	cd apps/api && $(PY) -m pytest -q

stress:                     ## stress test: a messy throwaway school, every endpoint called, any server error reported
	rm -f /tmp/messy.db && cd apps/api && DB_URL=sqlite:////tmp/messy.db ../../.venv/bin/python -m scripts.messy_school

pilot:                      ## load the synthetic pilot class into data/pilot.db and run the blind prediction test
	cd apps/api && PYTHONPATH=. ../../.venv/bin/python -m scripts.load_pilot --reset

stress-pg:                  ## the same stress test on PostgreSQL with row-level security on (fresh database academic_stress, real migrations)
	psql -d postgres -qc "drop database if exists academic_stress" -c "create database academic_stress owner academic"
	cd apps/api && export DB_URL=postgresql+psycopg://academic:academic-dev@localhost/academic_stress && ../../.venv/bin/python -m alembic upgrade head >/dev/null && ../../.venv/bin/python -m scripts.messy_school

e2e:                        ## browser tests (Playwright + the installed Chrome) against a throwaway copy of the app on :8788/:3188
	./scripts/e2e.sh

test-pg:                    ## the same API tests on PostgreSQL (each test gets its own schema); see docs/RUNBOOKS.md
	cd apps/api && TEST_DB_URL=$(PG_TEST_URL) $(PY) -m pytest -q

api:                        ## API with reload on :8000 (legacy UI also served at /)
	cd apps/api && AUTH_ALLOW_HEADER_STUB=1 $(PY) -m uvicorn app.main:app --reload --port $(API_PORT)   # the stub only keeps the v1 prototype page working; the new app uses real logins

docs-api:                    ## regenerate docs/API-REFERENCE.md and docs/api/openapi.json
	cd apps/api && $(PY) -m scripts.export_openapi

web-install:
	cd apps/web && npm install

web:                        ## Next.js dev server on :3000
	cd apps/web && npm run dev -- --port $(WEB_PORT)

web-test:
	cd apps/web && npm test

lint:
	cd apps/web && npm run lint

up:                         ## whole stack in Docker (Docker Desktop, or Colima: `colima start`)
	$(COMPOSE) up --build -d

up-prod:                    ## production overlay: nginx + TLS, nothing else published (see docs/RUNBOOKS.md, Going live)
	$(COMPOSE) -f infra/docker-compose.prod.yml up --build -d

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f --tail=100

migrate:                    ## apply database migrations
	cd apps/api && $(PY) -m alembic upgrade head

revision:                   ## new migration from model changes: make revision m="add users"
	cd apps/api && $(PY) -m alembic revision --autogenerate -m "$(m)"

clean:
	rm -f apps/api/analytics.db

school250:
	cd apps/api && PYTHONPATH=. ../../.venv/bin/python -m scripts.school250 load --reset
