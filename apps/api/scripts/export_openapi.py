"""Write docs/api/openapi.json and regenerate docs/API-REFERENCE.md from the app's OpenAPI schema.

Run with `make docs-api`. Needs no database.
"""
import json
import os
from collections import OrderedDict
from pathlib import Path

os.environ.setdefault("DB_URL", "sqlite://")

from app.main import app  # noqa: E402

DOCS = Path(__file__).resolve().parents[3] / "docs"

HEADER = """# API Reference

Generated from the running app's OpenAPI schema by `make docs-api`; do not edit by hand. The full machine-readable contract is [api/openapi.json](./api/openapi.json); a live, interactive version is at `/docs` on the API (port 8000 locally).

## Conventions

- **Base path:** `/api/v1`. The web app proxies `/api/*` to it, so browsers use `/api/...` on the web origin.
- **Auth:** `POST /auth/login` sets httpOnly `access_token` (15 min) and `refresh_token` (14 days) cookies. Writes made with cookies must send the CSRF header the web client sends. `POST /auth/refresh` rotates the refresh token; reusing an old one revokes the whole session.
- **Roles:** school_admin, teacher, student, parent, and the platform owner (super admin). Membership is re-checked on every request. Teachers see assigned classes only; parents see linked children only.
- **Errors:** JSON `{"detail": ...}` with 400/401/403/404/422 as appropriate. Login and forgot-password are rate limited (429 with `Retry-After`).
- **Request ID:** every response carries `X-Request-ID`; quote it when reporting a problem.
- **Computed numbers** name the `as_of` time and `config_version` they were computed with.
"""


def main():
    schema = app.openapi()
    (DOCS / "api").mkdir(parents=True, exist_ok=True)
    (DOCS / "api" / "openapi.json").write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n")
    groups = OrderedDict()
    for path, ops in sorted(schema["paths"].items()):
        if not path.startswith("/api/v1"):
            continue
        for method, op in ops.items():
            desc = (op.get("description") or "").strip().replace("\n", " ").replace("|", "\\|")
            groups.setdefault(path.split("/")[3], []).append((method.upper(), path[len("/api/v1"):], op.get("summary", ""), desc))
    out = [HEADER]
    for tag, rows in groups.items():
        out += ["## " + tag, "", "| Method | Path | What it does |", "|---|---|---|"]
        out += ["| %s | `%s` | %s%s |" % (m, p, s, " — " + d if d else "") for m, p, s, d in rows]
        out.append("")
    (DOCS / "API-REFERENCE.md").write_text("\n".join(out))
    print("%d endpoints in %d groups" % (sum(map(len, groups.values())), len(groups)))


if __name__ == "__main__":
    main()
