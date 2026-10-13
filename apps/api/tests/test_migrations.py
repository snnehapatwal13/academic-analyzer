"""The Alembic migrations must build exactly the schema the models describe (no drift between the two)."""
import os
import subprocess
import sys
from pathlib import Path

API = Path(__file__).resolve().parent.parent


def run(*args, db):
    env = dict(os.environ, DB_URL="sqlite:///" + db)
    return subprocess.run([sys.executable, "-m", "alembic", *args], cwd=API, env=env, capture_output=True, text=True)


def test_upgrade_head_matches_models(tmp_path):
    db = str(tmp_path / "m.db")
    up = run("upgrade", "head", db=db)
    assert up.returncode == 0, up.stderr
    chk = run("check", db=db)
    assert chk.returncode == 0 and "No new upgrade operations detected" in (chk.stdout + chk.stderr), chk.stdout + chk.stderr


def test_downgrade_to_base_is_clean(tmp_path):
    db = str(tmp_path / "m.db")
    assert run("upgrade", "head", db=db).returncode == 0
    assert run("downgrade", "base", db=db).returncode == 0
