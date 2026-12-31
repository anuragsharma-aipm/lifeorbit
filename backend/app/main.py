import logging
import threading
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError

from . import __version__
from .core.config import get_settings
from .core.errors import ApiError
from .modules import (
    admin,
    agents,
    analytics,
    daily,
    dashboards,
    data,
    demo,
    direction,
    goals,
    habits,
    identity,
    insights,
    integrations,
    life,
    notifications,
    profile,
    providers,
    reports,
    trackers,
)

log = logging.getLogger("lifeorbit")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    get_settings().master_key()  # stop at start-up, not on the first request, if the key is unusable
    if not get_settings().worker_in_api:
        yield
        return
    from .scheduling import run

    stop = threading.Event()
    worker = threading.Thread(target=run, args=(stop,), name="worker")
    worker.start()
    yield
    stop.set()
    worker.join()


app = FastAPI(
    title="LifeOrbit API",
    version=__version__,
    description="Sign in with POST /api/v1/auth/login. Requests that change something also need the header `X-LifeOrbit: 1`.",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
    lifespan=lifespan,
)
for part in (identity, demo, profile, dashboards, life, goals, habits, daily, trackers, direction, analytics, insights, reports,
             providers, agents, integrations, notifications, data, admin):  # fmt: skip
    app.include_router(part.router, prefix="/api/v1")


@app.middleware("http")
async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    # A page on another site cannot add this header without permission, which the API never gives. With the
    # SameSite cookie, this stops forged requests.
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("x-lifeorbit") != "1":
        return fail(403, "missing_header")
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


def fail(status: int, code: str, /, **params: Any) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "params": params}}, status_code=status)


@app.exception_handler(ApiError)
def api_error(_: Request, e: ApiError) -> JSONResponse:
    return fail(e.status, e.code, **e.params)


def _fields(errors: Any) -> list[dict[str, str]]:
    # Only the place and the kind of problem. The value is left out, because it may be private.
    return [{"field": ".".join(str(x) for x in e["loc"] if x != "body"), "type": e["type"],
             "reason": str(e.get("ctx", {}).get("error", "")) if e["type"] == "value_error" else ""} for e in errors]  # fmt: skip


@app.exception_handler(RequestValidationError)
def request_invalid(_: Request, e: RequestValidationError) -> JSONResponse:
    return fail(422, "invalid", fields=_fields(e.errors()))


@app.exception_handler(ValidationError)
def model_invalid(_: Request, e: ValidationError) -> JSONResponse:
    return fail(422, "invalid", fields=_fields(e.errors()))


@app.exception_handler(IntegrityError)
def conflict(_: Request, e: IntegrityError) -> JSONResponse:
    log.warning("Conflict: %s", type(e.orig).__name__)
    return fail(409, "conflict")


@app.get("/api/health", include_in_schema=False)
def health() -> dict[str, str]:
    return {"status": "ok"}
