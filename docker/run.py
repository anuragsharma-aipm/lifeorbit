"""Starts one part of LifeOrbit, or all of it: run.py web | api | worker | migrate | all | reset-password EMAIL"""

import os
import signal
import subprocess
import sys
import time

env = os.environ
if os.getuid() == 0:  # some hosts mount /data as root
    data = env.get("DATA_DIR") or "/data"
    os.makedirs(data, exist_ok=True)
    for folder, _, files in os.walk(data):
        for path in [folder, *(os.path.join(folder, f) for f in files)]:
            os.lchown(path, 10001, 10001)
    os.setgroups([])
    os.setgid(10001)
    os.setuid(10001)
    env["HOME"] = "/home/lifeorbit"
# Hosts tell a container its own address in different ways. An https address makes the sign-in cookie secure-only.
if not env.get("PUBLIC_URL"):
    if env.get("RENDER_EXTERNAL_URL"):
        env["PUBLIC_URL"] = env["RENDER_EXTERNAL_URL"]
    elif env.get("RAILWAY_PUBLIC_DOMAIN"):
        env["PUBLIC_URL"] = f"https://{env['RAILWAY_PUBLIC_DOMAIN']}"
    else:
        env.pop("PUBLIC_URL", None)
for name in [k for k, v in env.items() if v == ""]:
    del env[name]  # an empty line in .env means "use the default"

BACKEND = "/app/backend"


def api(host: str) -> list[str]:
    return ["uvicorn", "app.main:app", "--host", host, "--port", "8000", "--no-access-log", "--timeout-graceful-shutdown", "10"]


def web() -> tuple[list[str], dict[str, str]]:
    return ["node", "/app/web/server.js"], {**env, "HOSTNAME": env.get("WEB_HOST", "0.0.0.0"), "PORT": env.get("PORT", "3000")}


def migrate() -> None:
    """Brings the database up to date. Waits a little for a database that is still starting."""
    for attempt in range(20):
        done = subprocess.run(["alembic", "upgrade", "head"], cwd=BACKEND, stderr=subprocess.PIPE, text=True)
        if done.returncode == 0:
            return
        starting = "OperationalError" in done.stderr or "could not connect" in done.stderr
        if not starting or attempt == 19:
            sys.exit(done.stderr)
        print("Waiting for the database", flush=True)
        time.sleep(3)


def become(cmd: list[str], cwd: str, environ: dict[str, str] | None = None) -> None:
    os.chdir(cwd)
    os.execvpe(cmd[0], cmd, environ or dict(env))


def run_all() -> None:
    migrate()
    cmd, web_env = web()
    parts = [
        subprocess.Popen(api("127.0.0.1"), cwd=BACKEND, env={**env, "WORKER_IN_API": "true"}),
        subprocess.Popen(cmd, cwd="/app/web", env={**web_env, "API_URL": "http://127.0.0.1:8000"}),
    ]

    def stop(*_: object) -> None:
        for p in parts:
            p.terminate()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    while all(p.poll() is None for p in parts):
        time.sleep(1)
    stop()  # if one part stops, stop the other too, and let the host restart the container
    sys.exit(max(abs(p.wait(timeout=30)) for p in parts))


match sys.argv[1:]:
    case ["web"]:
        become(*[web()[0], "/app/web", web()[1]])
    case ["api"]:
        become(api("0.0.0.0"), BACKEND)
    case ["worker"]:
        become(["python", "-m", "app.scheduling"], BACKEND)
    case ["migrate"]:
        migrate()
    case ["reset-password", email]:
        become(["python", "-m", "app.cli", "reset-password", email], BACKEND)
    case ["all"] | []:
        run_all()
    case _:
        sys.exit(__doc__)
