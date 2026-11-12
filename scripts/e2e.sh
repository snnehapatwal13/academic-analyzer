#!/usr/bin/env bash
# Run the browser tests (Playwright, using the Google Chrome installed on this machine) against a throwaway copy of the app:
# its own SQLite database seeded with the demo school, an API on :8788 and the web app on :3188 (override with E2E_API_PORT / E2E_WEB_PORT).
# It never touches your dev database or the ports you normally use, and cleans up after itself.
#
#   scripts/e2e.sh                  # everything
#   scripts/e2e.sh e2e/teacher      # a subset (anything Playwright accepts)
#   E2E_KEEP=1 scripts/e2e.sh       # leave the stack running afterwards (prints how to stop it)
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
api_port="${E2E_API_PORT:-8788}"
web_port="${E2E_WEB_PORT:-3188}"
tmp="$(mktemp -d)"
pids=()

for p in "$api_port" "$web_port"; do
  if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "e2e.sh: port $p is already in use; set E2E_API_PORT / E2E_WEB_PORT" >&2; exit 1; fi
done

cp "$root/apps/web/tsconfig.json" "$tmp/tsconfig.json.bak"        # `next build` with a custom distDir edits it
cleanup() {
  if [ -z "${E2E_KEEP:-}" ]; then
    for pid in "${pids[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done
    rm -rf "$root/apps/web/.next-e2e" "$root/apps/web/e2e/.auth"
  else
    echo "stack left running: kill ${pids[*]:-}  (api :$api_port, web :$web_port, data in $tmp)"
  fi
  cp "$tmp/tsconfig.json.bak" "$root/apps/web/tsconfig.json"
  [ -z "${E2E_KEEP:-}" ] && rm -rf "$tmp"
}
trap cleanup EXIT

py="${E2E_PYTHON:-$root/.venv/bin/python}"   # CI sets E2E_PYTHON to the runner's python
export DB_URL="sqlite:///$tmp/e2e.db" ERP_DIR="$tmp/erp" JWT_SECRET="e2e-secret-$(date +%s)-0123456789abcdef0123456789"
unset AUTH_ALLOW_HEADER_STUB

echo "== seeding the demo school"
( cd "$root/apps/api" && "$py" -m scripts.seed_demo --reset >/dev/null )

echo "== starting the API on :$api_port"
( cd "$root/apps/api" && exec "$py" -m uvicorn app.main:app --port "$api_port" >"$tmp/api.log" 2>&1 ) &
pids+=($!)

echo "== building the web app"
( cd "$root/apps/web" && API_URL="http://127.0.0.1:$api_port" NEXT_DIST_DIR=.next-e2e npm run build >"$tmp/build.log" 2>&1 ) || { tail -20 "$tmp/build.log"; exit 1; }
( cd "$root/apps/web" && API_URL="http://127.0.0.1:$api_port" NEXT_DIST_DIR=.next-e2e exec npx next start -p "$web_port" >"$tmp/web.log" 2>&1 ) &
pids+=($!)

for _ in $(seq 1 60); do
  curl -fs "http://127.0.0.1:$api_port/api/v1/health" >/dev/null 2>&1 && curl -fs "http://127.0.0.1:$web_port/login" >/dev/null 2>&1 && break
  sleep 1
done
curl -fs "http://127.0.0.1:$web_port/login" >/dev/null || { echo "web app did not start"; tail -20 "$tmp/web.log"; exit 1; }

echo "== running the browser tests"
cd "$root/apps/web"
E2E_URL="http://127.0.0.1:$web_port" npx playwright test "$@"
