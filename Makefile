PYTHON ?= python3
VENV   := .venv
PY     := $(VENV)/bin/python
PORT   ?= 8000
UI_PORT ?= 8501

.PHONY: setup seed test api ui run-all clean

setup:
	$(PYTHON) -m venv $(VENV)
	$(PY) -m pip install --upgrade pip
	$(PY) -m pip install -r requirements.txt

seed:
	$(PY) -m scripts.seed_demo --reset

test:
	$(PY) -m pytest -q

api:
	$(PY) -m uvicorn app.main:app --reload --port $(PORT)

ui: api   # the web UI is served by the API at http://localhost:$(PORT)/ once web/ exists (T11)

run-all: api

clean:
	rm -f analytics.db
