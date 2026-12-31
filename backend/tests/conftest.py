import json
import os
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest

os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql://lifeorbit:dev@localhost:5432/lifeorbit_test")
os.environ["SECRET_KEY"] = "test-key-" + "x" * 40
os.environ["DATA_DIR"] = "/tmp/lifeorbit-test-data"
os.environ["EDITION"] = "community"
os.environ["ALLOW_PRIVATE_AI_ENDPOINTS"] = "true"
os.environ["RATE_LIMIT_ENABLED"] = "false"

from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from alembic import command  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.db import engine, session_factory  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def schema() -> None:
    with engine().begin() as c:
        c.execute(text("drop schema public cascade; create schema public"))
    command.upgrade(Config("alembic.ini"), "head")


@pytest.fixture(autouse=True)
def clean() -> Iterator[None]:
    yield
    with engine().begin() as c:
        c.execute(text("truncate users, jobs, rate_hits, worker_heartbeat, audit_logs cascade"))


@pytest.fixture
def settings():
    s = get_settings()
    before = s.model_copy()
    yield s
    for k in type(s).model_fields:
        setattr(s, k, getattr(before, k))


@pytest.fixture
def db():
    with session_factory()() as s:
        yield s


class Person:
    """A signed-in account."""

    def __init__(self, email: str = "a@example.com", locale: str = "en-GB", tz: str = "Europe/London") -> None:
        self.http = TestClient(app, headers={"X-LifeOrbit": "1"})
        self.password = "correct horse battery"
        r = self.http.post("/api/v1/auth/register", json={"email": email, "password": self.password, "name": "Asha", "locale": locale, "timezone": tz})
        assert r.status_code == 201, r.text

    def call(self, method: str, path: str, body: Any = None, expect: int | None = None) -> Any:
        r = self.http.request(method, f"/api/v1{path}", json=body)
        if expect is None:
            assert r.status_code < 300, f"{method} {path}: {r.status_code} {r.text[:500]}"
        else:
            assert r.status_code == expect, f"{method} {path}: {r.status_code} {r.text[:500]}"
        return r.json() if r.content and "json" in r.headers.get("content-type", "") else r

    def get(self, path: str, expect: int | None = None) -> Any:
        return self.call("GET", path, expect=expect)

    def post(self, path: str, body: Any = None, expect: int | None = None) -> Any:
        return self.call("POST", path, body or {}, expect)

    def dim(self, key: str) -> str:
        return next(d["id"] for d in self.get("/life")["dimensions"] if d["key"] == key)

    @property
    def today(self) -> str:
        return self.get("/profile")["today"]


@pytest.fixture
def me() -> Person:
    return Person()


@pytest.fixture
def other(me: Person) -> Person:
    return Person("b@example.com")


class Fake:
    """Stands in for AI providers, feeds and weather. Each reply uses the provider's documented format."""

    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.reply = "Hello from the model."
        self.replies: list[str] = []
        self.status = 200
        self.files: dict[str, tuple[str, bytes]] = {}
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a: Any) -> None:
                pass

            def send(self, body: bytes, kind: str = "application/json", status: int = 200) -> None:
                self.send_response(status)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self) -> None:
                path = self.path.split("?")[0]
                fake.requests.append({"path": self.path, "headers": dict(self.headers), "body": None})
                if path in fake.files:
                    kind, body = fake.files[path]
                    return self.send(body, kind)
                if path == "/v1/models":
                    return self.send(json.dumps({"data": [{"id": "test-model", "context_length": 8000, "pricing": {"prompt": "0.000001", "completion": "0.000002"},
                                                           "supported_parameters": ["tools"], "display_name": "Test", "type": "model", "created_at": "2026-01-01T00:00:00Z"}],
                                                 "has_more": False, "first_id": None, "last_id": None}).encode())
                if path == "/api/tags":
                    return self.send(b'{"models": [{"name": "llama"}]}')
                self.send(b"{}", status=404)

            def do_POST(self) -> None:
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                fake.requests.append({"path": self.path, "headers": dict(self.headers), "body": body})
                if self.path == "/api/show":
                    return self.send(json.dumps({"capabilities": ["completion", "tools"], "model_info": {"llama.context_length": 131072}}).encode())
                if fake.status != 200:
                    return self.send(b'{"error": {"message": "no"}}', status=fake.status)
                text = fake.replies.pop(0) if fake.replies else fake.reply
                if self.path.endswith("/chat/completions"):
                    d: Any = {"model": body["model"], "choices": [{"message": {"content": text}, "finish_reason": "stop"}], "usage": {"prompt_tokens": 1000, "completion_tokens": 500}}
                elif self.path.endswith("/v1/messages"):
                    d = {"id": "m", "type": "message", "role": "assistant", "model": body["model"], "stop_reason": "end_turn", "stop_sequence": None,
                         "content": [{"type": "thinking", "thinking": "", "signature": "x"}, {"type": "text", "text": text}], "usage": {"input_tokens": 1000, "output_tokens": 500}}
                elif ":generateContent" in self.path:
                    d = {"candidates": [{"content": {"parts": [{"text": text}]}}], "usageMetadata": {"promptTokenCount": 1000, "candidatesTokenCount": 500}}
                elif self.path.endswith("/converse"):
                    d = {"output": {"message": {"role": "assistant", "content": [{"text": text}]}}, "usage": {"inputTokens": 1000, "outputTokens": 500}}
                else:
                    d = {"model": body["model"], "message": {"content": text}, "prompt_eval_count": 1000, "eval_count": 500}
                self.send(json.dumps(d).encode())

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    @property
    def last(self) -> dict[str, Any]:
        return next(r for r in reversed(self.requests) if r["body"] and self.path_is_chat(r["path"]))

    @staticmethod
    def path_is_chat(p: str) -> bool:
        return p != "/api/show"


@pytest.fixture
def fake() -> Iterator[Fake]:
    f = Fake()
    yield f
    f.server.shutdown()


def add_ai(p: Person, fake: Fake, kind: str = "custom", **extra: Any) -> dict[str, Any]:
    path = {"custom": "/v1", "azure": "/v1", "lmstudio": "/v1", "huggingface": "/v1"}.get(kind, "")
    return p.post("/ai/providers", {"type": kind, "name": kind, "base_url": fake.url + path, "api_key": "sk-secret-123", "model": "test-model", **extra})


def run_worker(times: int = 10) -> None:
    from app.scheduling import work_once

    for _ in range(times):
        if not work_once(session_factory()):
            return
