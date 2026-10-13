"""Student Academic Intelligence & Final Exam Prediction: the analytics service.

Run:  uvicorn app.main:app --reload --port 8000     (interactive docs at /docs)
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api import admin, classes, interventions, setup, students
from app.db import get_engine, init_db
from app.deps import Ctx, get_ctx

@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db(get_engine())
    yield


app = FastAPI(title="Academic Intelligence", version="0.1.0", lifespan=lifespan,
              description="Explainable student analytics: performance, trend, priority areas, final-exam prediction ranges, recommendations and the reassessment loop.")


@app.get("/health", tags=["admin"])
def health():
    return {"status": "ok"}


@app.get("/me", tags=["admin"])
def me(ctx: Ctx = Depends(get_ctx)):
    return dict(school_id=ctx.school_id, role=ctx.role, user=ctx.user, student_id=ctx.student_id)


for r in (students.router, classes.router, interventions.router, admin.router, setup.router):
    app.include_router(r)

WEB = Path(__file__).resolve().parent.parent / "web"
if WEB.is_dir():
    app.mount("/static", StaticFiles(directory=WEB), name="static")

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(WEB / "index.html")
