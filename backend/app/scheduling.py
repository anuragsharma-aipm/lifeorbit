"""The background worker: a durable queue and a clock, both kept in PostgreSQL.

Run with `python -m app.scheduling`. Several workers can run at once.
* A job is claimed with SKIP LOCKED and a lease, so two workers never take the same one, and a job whose worker
  died is picked up again when the lease ends.
* A scheduled run has a unique (agent, time) key in the database, so it cannot be created twice.
"""

import logging
import signal
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from . import models as m
from .ai.adapters import ProviderError
from .core.config import get_settings
from .core.db import session_factory
from .core.deps import Ctx

log = logging.getLogger("lifeorbit.worker")
LEASE = timedelta(minutes=15)
MAX_ATTEMPTS = 3


def enqueue(db: Session, kind: str, payload: dict[str, Any], dedupe: str | None = None, run_at: datetime | None = None) -> None:
    q = insert(m.Job).values(kind=kind, payload=payload, dedupe=dedupe, run_at=run_at or m.now(), status="queued", attempts=0)
    db.execute(q.on_conflict_do_nothing(index_elements=["dedupe"]))


# ---------------------------------------------------------------- jobs


def agent_run(db: Session, payload: dict[str, Any], last: bool) -> None:
    from .modules.agent_runner import execute

    run = db.get(m.AgentRun, _uuid(payload["run_id"]))
    if run is None or run.status in ("done", "failed"):
        return
    me = Ctx.load(db, run.user_id)
    if run.trigger == "schedule":
        refresh_sources(me)
    execute(me, run, last_attempt=last)


def refresh_sources(me: Ctx) -> None:
    from .core.errors import ApiError
    from .modules.integrations import fetch_weather, try_sync

    for s in me.all(m.Subscription):
        if s.last_ok_at is None or m.now() - s.last_ok_at > timedelta(minutes=30):
            try_sync(me, s)
    cache = me.profile.weather_cache
    if me.profile.location and (not cache or m.now() - datetime.fromisoformat(cache["fetched_at"]) > timedelta(hours=1)):
        try:
            fetch_weather(me)
        except ApiError:
            pass  # the old forecast expires by itself, and the screen says it is unavailable
        me.db.commit()


def sources(db: Session, payload: dict[str, Any], last: bool) -> None:
    refresh_sources(Ctx.load(db, payload["user_id"]))


def report(db: Session, payload: dict[str, Any], last: bool) -> None:
    from datetime import date

    from .modules.notifications import notify
    from .modules.reports import generate

    me = Ctx.load(db, payload["user_id"])
    row = generate(me, payload["kind"], date.fromisoformat(payload["on"]))
    notify(me, f"report_{payload['kind']}", {}, f"/reviews/{row.id}", dedupe=f"report:{row.id}")
    db.commit()


def backup(db: Session, payload: dict[str, Any], last: bool) -> None:
    from .modules.data import write_backup

    write_backup(Ctx.load(db, payload["user_id"]))


JOBS: dict[str, Callable[[Session, dict[str, Any], bool], None]] = {
    "agent_run": agent_run, "sources": sources, "report": report, "backup": backup,
}  # fmt: skip


def _uuid(v: str) -> Any:
    import uuid

    return uuid.UUID(v)


def claim(db: Session) -> m.Job | None:
    now = m.now()
    job = db.scalar(
        select(m.Job)
        .where(m.Job.run_at <= now, or_(m.Job.status == "queued", (m.Job.status == "running") & (m.Job.locked_until < now)))
        .order_by(m.Job.run_at).limit(1).with_for_update(skip_locked=True)
    )  # fmt: skip
    if job:
        job.status, job.locked_until, job.attempts = "running", now + LEASE, job.attempts + 1
    db.commit()
    return job


def work_once(factory: Callable[[], Session]) -> bool:
    """Runs one job. Returns False when there is nothing to do."""
    with factory() as db:
        job = claim(db)
        if job is None:
            return False
        job_id, attempts = job.id, job.attempts
        error: Exception | None = None
        try:
            if attempts > MAX_ATTEMPTS:
                raise RuntimeError("The worker stopped while running this job")
            JOBS[job.kind](db, job.payload, attempts >= MAX_ATTEMPTS)
        except Exception as e:
            db.rollback()
            error = e
            if not isinstance(e, ProviderError):
                log.exception("Job %s failed", job_id)
    with factory() as db:
        job = db.get(m.Job, job_id)
        if job is None:
            return True
        if error is None:
            job.status, job.finished_at, job.error = "done", m.now(), None
        elif attempts >= MAX_ATTEMPTS:
            job.status, job.finished_at, job.error = "failed", m.now(), f"{type(error).__name__}: {error}"[:500]
            if job.kind == "agent_run":
                run = db.get(m.AgentRun, _uuid(job.payload["run_id"]))
                if run and run.status != "done":
                    run.status, run.error, run.finished_at = "failed", run.error or "internal", m.now()
        else:
            job.status, job.error = "queued", f"{type(error).__name__}: {error}"[:500]
            job.run_at = m.now() + timedelta(seconds=20 * 4 ** (attempts - 1))
        db.commit()
    return True


# ---------------------------------------------------------------- clock


def tick(db: Session, now: datetime | None = None) -> None:
    """Turns due schedules into jobs. Safe to call at any time and from several workers."""
    now = now or datetime.now(UTC)
    due_agents(db, now)
    routines(db, now)
    db.merge(m.WorkerHeartbeat(id=1, at=m.now()))
    db.commit()


def due_agents(db: Session, now: datetime) -> None:
    from .modules.agent_runner import next_run

    rows = db.scalars(select(m.Agent).where(m.Agent.status == "active", m.Agent.next_run_at <= now).with_for_update(skip_locked=True)).all()
    for a in rows:
        planned = a.next_run_at
        assert planned is not None
        # After a long stop, run once now instead of once for every time that was missed.
        a.next_run_at = next_run(a.schedule, a.timezone, max(now, planned))
        if now - planned > timedelta(hours=12) and a.schedule.get("type") == "daily":
            continue
        import uuid

        run_id = uuid.uuid4()
        made = db.execute(
            insert(m.AgentRun).values(id=run_id, user_id=a.user_id, agent_id=a.id, trigger="schedule", scheduled_for=planned, created_at=now,
                                      status="queued", scopes=[], sources=[], tokens_in=0, tokens_out=0)
            .on_conflict_do_nothing(index_elements=["agent_id", "scheduled_for"]).returning(m.AgentRun.id)
        ).scalar()  # fmt: skip
        if made:
            enqueue(db, "agent_run", {"run_id": str(run_id)}, dedupe=f"run:{run_id}", run_at=now)
    db.commit()


def routines(db: Session, now: datetime) -> None:
    """Reviews, backups, source refresh and clean-up, worked out in each person's own timezone."""
    for user in db.scalars(select(m.User).where(m.User.is_active)):
        me = Ctx.load(db, user.id)
        local = now.astimezone(me.tz)
        uid, day = str(user.id), local.date()
        if me.all(m.Subscription, limit=1) or me.profile.location:
            enqueue(db, "sources", {"user_id": uid}, dedupe=f"sources:{uid}:{now.strftime('%Y%m%d%H')}", run_at=now)
        if user.is_demo:
            continue
        r = me.profile.reviews or {}
        if r.get("weekly") and day.weekday() == 6 and local.hour >= 17:
            enqueue(db, "report", {"user_id": uid, "kind": "weekly", "on": day.isoformat()}, dedupe=f"weekly:{uid}:{day}", run_at=now)
        if r.get("monthly") and day.day == 1 and local.hour >= 8:
            last_month = day - timedelta(days=1)
            enqueue(db, "report", {"user_id": uid, "kind": "monthly", "on": last_month.isoformat()}, dedupe=f"monthly:{uid}:{day}", run_at=now)
        b = me.profile.backup or {}
        if b.get("enabled") and local.hour >= 2:
            enqueue(db, "backup", {"user_id": uid}, dedupe=f"backup:{uid}:{day}", run_at=now)
        if local.hour == 3:
            clean_up(me, now)
    db.execute(delete(m.Job).where(m.Job.finished_at < now - timedelta(days=30)))
    db.execute(delete(m.UserSession).where(m.UserSession.expires_at < now))
    db.execute(delete(m.RateHit).where(m.RateHit.at < now - timedelta(days=1)))
    db.execute(delete(m.User).where(m.User.is_demo, m.User.created_at < now - timedelta(hours=24)))
    db.commit()


def clean_up(me: Ctx, now: datetime) -> None:
    """Applies the retention periods chosen in the Privacy Centre. Nothing is deleted unless one was chosen."""
    keep = me.profile.retention or {}
    for key, model, column in (
        ("agent_runs", m.AgentRun, m.AgentRun.created_at),
        ("notifications", m.Notification, m.Notification.created_at),
        ("ai_usage", m.AIUsage, m.AIUsage.created_at),
        ("journal", m.JournalEntry, m.JournalEntry.created_at),
        ("audit", m.AuditLog, m.AuditLog.at),
    ):
        days = int(keep.get(key) or 0)
        if days > 0:
            me.db.execute(delete(model).where(model.user_id == me.user.id, column < now - timedelta(days=days)))
    me.db.execute(delete(m.FeedItem).where(m.FeedItem.user_id == me.user.id, m.FeedItem.created_at < now - timedelta(days=60)))


def main() -> None:
    get_settings().master_key()
    stop = threading.Event()
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, lambda *_: stop.set())
    run(stop)


def run(stop: threading.Event) -> None:
    """Works through the queue and the schedules until `stop` is set."""
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # its messages would include private calendar addresses
    factory = session_factory()

    def loop() -> None:
        while not stop.is_set():
            try:
                busy = work_once(factory)
            except Exception:
                log.exception("Worker error")
                busy = False
            if not busy:
                stop.wait(1.5)

    threads = [threading.Thread(target=loop, daemon=True) for _ in range(3)]
    for t in threads:
        t.start()
    log.info("LifeOrbit worker started")
    while not stop.is_set():
        try:
            with factory() as db:
                tick(db)
        except Exception:
            log.exception("Scheduler error")
        stop.wait(20)
    for t in threads:
        t.join(timeout=10)


if __name__ == "__main__":
    main()
