"""Student Academic Intelligence & Final Exam Prediction: the analytics service.

Run:  uvicorn app.main:app --reload --port 8000     (interactive docs at /docs)
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api import academics, admin, auth, classes, curriculum, interventions, marks, notifications, people, platform, settings, setup, students, workspace
from app.db import get_engine, init_db
from app.audit_middleware import AuditMiddleware
from app.commit_middleware import CommitBeforeResponse
from app.deps import Ctx, get_ctx
from app.rate_limit_middleware import RateLimitMiddleware
from app.request_id_middleware import RequestIDMiddleware
from app.security_headers_middleware import CORSMiddleware, SecurityHeadersMiddleware, cors_origins

@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db(get_engine())
    yield


app = FastAPI(title="Academic Intelligence", version="0.1.0", lifespan=lifespan,
              description="Explainable student analytics: performance, trend, priority areas, final-exam prediction ranges, recommendations and the reassessment loop.")


app.add_middleware(CommitBeforeResponse)       # added first = innermost: it commits before the audit middleware and the client see the response
app.add_middleware(AuditMiddleware)
app.add_middleware(RequestIDMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"],
)


@app.get("/health", tags=["admin"])
def health():
    from app.db import get_engine
    from sqlalchemy import text
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    from app.services.jobs import get_runner
    runner = get_runner()
    try:
        jobs = runner.counts()
    except Exception:       # Redis unreachable: the API is up but jobs cannot be queued
        return {"status": "degraded", "db": db_ok, "jobs": None}
    return {"status": "ok" if db_ok else "degraded", "db": db_ok, "jobs": jobs}


@app.get("/me", tags=["admin"])
def me(ctx: Ctx = Depends(get_ctx)):
    return dict(school_id=ctx.school_id, role=ctx.role, user=ctx.user, student_id=ctx.student_id)


ROUTERS = (students.router, classes.router, interventions.router, admin.router, setup.router)
v1 = APIRouter(prefix="/api/v1")
v1.include_router(auth.router)
v1.include_router(academics.router)
v1.include_router(curriculum.router)
v1.include_router(marks.router)
v1.include_router(people.router)
v1.include_router(workspace.router)
v1.include_router(settings.router)
v1.include_router(notifications.router)
v1.include_router(platform.router)        # platform owner only; not mounted at the legacy root
# accounts exist only under the versioned API           # the product API: the Next.js app reaches it as /api/* (see apps/web/next.config.ts)
for r in ROUTERS:
    v1.include_router(r)
    app.include_router(r)                  # legacy root paths, used by the v1 prototype UI until it is retired


@v1.get("/health", tags=["admin"])
def health_v1():
    return {"status": "ok"}


app.include_router(v1)

WEB = Path(__file__).resolve().parent.parent / "legacy_web"   # the v1 prototype UI, served until the Next.js app replaces it
if WEB.is_dir():
    app.mount("/static", StaticFiles(directory=WEB), name="static")

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(WEB / "index.html")
