"""Export, restore, backups and the Privacy Centre."""

import csv
import io
import json
import re
import uuid
from datetime import date, datetime
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Response, UploadFile
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import delete, func, inspect, select
from sqlalchemy.types import Date, DateTime, Uuid

from .. import __version__
from .. import models as m
from ..ai import gateway
from ..core.config import get_settings
from ..core.crypto import cipher
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from .identity import confirm_password
from .profile import valid_locale, valid_timezone

router = APIRouter(prefix="/data", tags=["Data and privacy"])
FORMAT = "lifeorbit.export/v1"

# Parents before children, so that restored links always have something to point at.
ORDER: list[type[m.Owned]] = [
    m.Dimension, m.Assessment, m.AssessmentRating, m.Goal, m.GoalUpdate, m.Milestone, m.Habit, m.HabitPause, m.HabitLog,
    m.Task, m.Checkin, m.Activity, m.Subscription, m.Event, m.JournalEntry, m.LearningItem, m.Transaction, m.Budget,
    m.Dashboard, m.SuggestionDecision, m.Report, m.DiscoverySession, m.AIProvider, m.Agent, m.AgentRun, m.AgentMemory,
    m.AIUsage, m.Notification, m.FeedItem,
]  # fmt: skip
SECRET = {"api_key"}
PROFILE_SKIP = {"user_id", "weather_cache"}


def dump(row: Any, skip: set[str]) -> dict[str, Any]:
    return {c.key: getattr(row, c.key) for c in inspect(type(row)).columns if c.key not in skip}


def export_data(me: Ctx) -> dict[str, Any]:
    return {
        "format": FORMAT,
        "app_version": __version__,
        "exported_at": m.now().isoformat(),
        "note": "API keys, passwords and two-factor secrets are never included.",
        "profile": dump(me.profile, PROFILE_SKIP),
        "tables": {t.__tablename__: [dump(r, {"user_id", *SECRET}) for r in me.all(t)] for t in ORDER},
    }


def to_json(data: dict[str, Any]) -> str:
    return json.dumps(data, default=str, ensure_ascii=False, indent=1)


@router.get("/export")
def export(me: Me) -> Response:
    me.audit("data_exported")
    body = to_json(export_data(me))
    me.db.commit()
    head = {"Content-Disposition": f'attachment; filename="lifeorbit-export-{me.today}.json"'}
    return Response(body, media_type="application/json", headers=head)


def _coerce(col: Any, v: Any) -> Any:
    if v is None:
        return None
    if isinstance(col.type, DateTime):
        return datetime.fromisoformat(v)
    if isinstance(col.type, Date):
        return date.fromisoformat(v)
    if isinstance(col.type, Uuid):
        return uuid.UUID(v)
    return v


def restore_data(me: Ctx, data: Any) -> dict[str, int]:
    """Replaces everything in this account with the contents of an export, or changes nothing if the file is not valid.

    Every record gets a new id, and every link must point at another record in the same file. A crafted file can
    therefore never reach a record that belongs to someone else.
    """
    if not isinstance(data, dict) or data.get("format") != FORMAT or not isinstance(data.get("tables"), dict):
        raise ApiError(422, "not_an_export")
    tables = data["tables"]
    ids: dict[str, str] = {}
    for t in ORDER:
        for r in tables.get(t.__tablename__) or []:
            ids[str(uuid.UUID(str(r["id"])))] = str(uuid.uuid4())

    def swap(v: Any) -> Any:
        if isinstance(v, str):
            return re.sub(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", lambda x: ids.get(x.group(), x.group()), v)
        if isinstance(v, list):
            return [swap(x) for x in v]
        return {k: swap(x) for k, x in v.items()} if isinstance(v, dict) else v

    for t in reversed(ORDER):
        me.db.execute(delete(t).where(t.user_id == me.user.id))
    counts = {}
    valid: dict[str, set[uuid.UUID]] = {}
    later: list[tuple[Any, uuid.UUID]] = []
    for t in ORDER:
        cols = {c.key: c for c in inspect(t).columns if c.key not in {"user_id", *SECRET}}
        rows = tables.get(t.__tablename__) or []
        valid[t.__tablename__] = {uuid.UUID(ids[str(r["id"])]) for r in rows}
        for r in rows:
            values = {k: _coerce(cols[k], swap(v)) for k, v in r.items() if k in cols}
            row = t(user_id=me.user.id)
            for k, v in values.items():
                fk = next(iter(cols[k].foreign_keys), None)
                if fk is not None and v is not None and v not in valid.get(fk.column.table.name, set()):
                    if not cols[k].nullable:
                        raise ApiError(422, "not_an_export")
                    v = None
                if t is m.Goal and k == "parent_id" and v is not None:
                    later.append((row, v))  # a parent may come later in the file
                    v = None
                setattr(row, k, v)
            if isinstance(row, m.Agent):
                # A restored agent waits for the person to look at it before it runs on its own.
                row.status, row.next_run_at = ("paused" if row.status == "active" else row.status), None
            me.db.add(row)
        me.db.flush()
        counts[t.__tablename__] = len(rows)
    for row, parent in later:
        row.parent_id = parent
    p = data.get("profile") or {}
    cols = {c.key: c for c in inspect(m.Profile).columns if c.key not in PROFILE_SKIP}
    for k, v in p.items():
        if k in cols and (v is not None or cols[k].nullable):
            setattr(me.profile, k, _coerce(cols[k], swap(v)))
    me.profile.locale, me.profile.timezone = valid_locale(me.profile.locale), valid_timezone(me.profile.timezone)
    s = gateway.ai_settings(me)
    known = {str(i) for i in valid["ai_providers"]}
    for key in ("default_provider", "fallback_provider"):
        s[key] = s[key] if s[key] in known else None
    s["routes"] = {k: v for k, v in s["routes"].items() if v.get("provider_id") in known}
    me.profile.ai = s
    me.audit("data_restored", records=sum(counts.values()))
    me.db.commit()
    return counts


def parse_and_restore(me: Ctx, raw: bytes) -> dict[str, int]:
    try:
        return restore_data(me, json.loads(raw))
    except ApiError:
        me.db.rollback()
        raise
    except Exception as e:  # any malformed content: undo everything, and say so plainly
        me.db.rollback()
        raise ApiError(422, "not_an_export") from e


@router.post("/restore")
async def restore(me: Me, file: UploadFile) -> dict[str, Any]:
    raw = await file.read(100_000_001)
    if len(raw) > 100_000_000:
        raise ApiError(413, "file_too_large")
    return {"restored": parse_and_restore(me, raw)}


# ---------------------------------------------------------------- CSV

CSV_TABLES: dict[str, tuple[type[m.Owned], list[str]]] = {
    "activities": (m.Activity, ["date", "kind", "title", "minutes", "hour", "distance_km"]),
    "transactions": (m.Transaction, ["date", "kind", "amount", "category", "note"]),
    "checkins": (m.Checkin, ["date", "mood", "energy", "sleep_hours", "water_ml"]),
    "learning": (m.LearningItem, ["kind", "title", "author", "status", "progress", "total", "finished_on"]),
    "tasks": (m.Task, ["date", "title", "scope", "top", "done_at"]),
}
CsvName = Literal["activities", "transactions", "checkins", "learning", "tasks"]


def safe_cell(v: Any) -> Any:
    """Stops a spreadsheet from running text as a formula."""
    return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t") else v


@router.get("/csv/{name}")
def csv_export(me: Me, name: CsvName) -> Response:
    model, fields = CSV_TABLES[name]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(fields)
    for r in me.all(model):
        w.writerow([safe_cell(getattr(r, f)) for f in fields])
    head = {"Content-Disposition": f'attachment; filename="lifeorbit-{name}.csv"'}
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8", headers=head)


@router.post("/csv/{name}")
async def csv_import(me: Me, name: Literal["activities", "transactions", "checkins", "learning"], file: UploadFile) -> dict[str, Any]:
    """Adds rows. The whole file is checked first, and nothing is saved if any row is wrong."""
    from .daily import ActivityIn, CheckinPatch, checkin_for, link_dimension
    from .trackers import LearningIn, TransactionIn

    raw = await file.read(5_000_001)
    if len(raw) > 5_000_000:
        raise ApiError(413, "file_too_large")
    try:
        rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
    except (UnicodeDecodeError, csv.Error) as e:
        raise ApiError(422, "not_a_csv") from e
    if not rows or len(rows) > 20000:
        raise ApiError(422, "not_a_csv")
    schema: dict[str, type[BaseModel]] = {"activities": ActivityIn, "transactions": TransactionIn, "checkins": CheckinPatch, "learning": LearningIn}
    model, fields = CSV_TABLES[name]
    checked = []
    for i, r in enumerate(rows, 2):
        data: dict[str, Any] = {k: v.strip().removeprefix("'") for k, v in r.items() if k in fields and v and v.strip()}
        try:
            day = date.fromisoformat(data["date"]) if name == "checkins" else None
            checked.append((day, schema[name].model_validate(data).model_dump(exclude_unset=True)))
        except (ValidationError, ValueError, KeyError) as e:
            raise ApiError(422, "csv_row", row=i) from e
    for day, data in checked:
        if day:
            row = checkin_for(me, day)
            me.db.flush()
        else:
            if name == "activities":
                link_dimension(me, data, None)
            row = model(user_id=me.user.id)
            me.db.add(row)
        for k, v in data.items():
            if k in fields or k == "dimension_id":
                setattr(row, k, v)
    me.db.commit()
    return {"added": len(checked)}


# ---------------------------------------------------------------- backups


def backup_dir(user_id: uuid.UUID) -> Path:
    return get_settings().data_dir / "backups" / str(user_id)


def write_backup(me: Ctx) -> str:
    """An encrypted export in the data volume. It can only be opened with this server's secret key."""
    folder = backup_dir(me.user.id)
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{m.now().strftime('%Y-%m-%dT%H%M%S')}.backup"
    tmp = folder / f".{name}.part"
    tmp.write_bytes(cipher().encrypt(to_json(export_data(me)).encode()))
    tmp.rename(folder / name)
    keep = int((me.profile.backup or {}).get("keep") or 14)
    for old in sorted(folder.glob("*.backup"))[:-keep]:
        old.unlink()
    return name


def delete_backups(user_id: uuid.UUID) -> None:
    folder = backup_dir(user_id)
    if folder.exists():
        for f in folder.iterdir():
            f.unlink()
        folder.rmdir()


def _backup_file(me: Ctx, name: str) -> Path:
    if not re.fullmatch(r"[\dT-]+\.backup", name):
        raise ApiError(404, "not_found")
    path = backup_dir(me.user.id) / name
    if not path.exists():
        raise ApiError(404, "not_found")
    return path


@router.get("/backups")
def backups(me: Me) -> list[dict[str, Any]]:
    folder = backup_dir(me.user.id)
    files = sorted(folder.glob("*.backup"), reverse=True) if folder.exists() else []
    return [{"name": f.name, "size": f.stat().st_size, "at": datetime.fromtimestamp(f.stat().st_mtime).astimezone()} for f in files]


@router.post("/backups", status_code=201)
def make_backup(me: Me) -> dict[str, str]:
    if me.user.is_demo:
        raise ApiError(403, "not_in_demo")
    name = write_backup(me)
    me.audit("backup_made")
    me.db.commit()
    return {"name": name}


@router.post("/backups/{name}/restore")
def restore_backup(me: Me, name: str) -> dict[str, Any]:
    return {"restored": parse_and_restore(me, cipher().decrypt(_backup_file(me, name).read_bytes()))}


@router.delete("/backups/{name}", status_code=204)
def delete_backup(me: Me, name: str) -> None:
    _backup_file(me, name).unlink()


# ---------------------------------------------------------------- privacy centre


@router.get("/privacy")
def privacy(me: Me) -> dict[str, Any]:
    def count(t: type[m.Owned]) -> int:
        return me.db.scalar(select(func.count()).select_from(t).where(t.user_id == me.user.id)) or 0

    groups: dict[str, list[type[m.Owned]]] = {
        "life": [m.Dimension, m.Assessment], "goals": [m.Goal, m.GoalUpdate, m.Milestone], "habits": [m.Habit, m.HabitLog],
        "daily": [m.Task, m.Checkin, m.Activity], "calendar": [m.Event], "journal": [m.JournalEntry], "learning": [m.LearningItem],
        "money": [m.Transaction, m.Budget], "conversations": [m.DiscoverySession], "reviews": [m.Report],
        "agents": [m.Agent, m.AgentRun, m.AgentMemory], "sources": [m.Subscription, m.FeedItem],
    }  # fmt: skip
    names = {a.id: a.name for a in me.all(m.Agent)}
    shared = me.db.execute(
        select(m.AIUsage.destination, m.AIUsage.provider_name, func.count(), func.max(m.AIUsage.created_at))
        .where(m.AIUsage.user_id == me.user.id, m.AIUsage.local.is_(False))
        .group_by(m.AIUsage.destination, m.AIUsage.provider_name)
    ).all()  # fmt: skip
    cats: dict[str, set[str]] = {}
    for u in me.all(m.AIUsage, m.AIUsage.local.is_(False)):
        cats.setdefault(u.destination, set()).update(u.categories)
    ai = gateway.ai_settings(me)
    return {
        "stored": [{"key": k, "count": sum(count(t) for t in ts)} for k, ts in groups.items()],
        "agents": [{"id": a.id, "name": a.name, "avatar": a.avatar, "status": a.status, "scopes": a.scopes} for a in me.all(m.Agent, order=m.Agent.created_at)],
        "memories": [{"id": x.id, "agent": names.get(x.agent_id), "content": x.content, "created_at": x.created_at} for x in me.all(m.AgentMemory)],
        "shared": [{"destination": d, "provider": p, "calls": n, "last": at, "categories": sorted(cats.get(d, set()))} for d, p, n, at in shared],
        "weather": bool(me.profile.location),
        "sources": [{"id": s.id, "name": s.name, "kind": s.kind} for s in me.all(m.Subscription)],
        "local_only": ai["local_only"], "journal_external": ai["journal_external"],
        "retention": me.profile.retention or {},
    }  # fmt: skip


@router.get("/audit")
def audit(me: Me) -> list[dict[str, Any]]:
    rows = me.db.scalars(select(m.AuditLog).where(m.AuditLog.user_id == me.user.id).order_by(m.AuditLog.at.desc()).limit(100))
    return [{"id": r.id, "action": r.action, "detail": r.detail, "at": r.at} for r in rows]


class Erase(BaseModel):
    password: str = Field(max_length=200)


@router.post("/erase")
def erase(me: Me, body: Erase) -> dict[str, bool]:
    """Deletes all personal records and backups, and keeps the account so the person can start again."""
    confirm_password(me, body.password)
    from .identity import DEFAULT_DIMENSIONS

    for t in reversed(ORDER):
        me.db.execute(delete(t).where(t.user_id == me.user.id))
    delete_backups(me.user.id)
    old = me.profile
    fresh = m.Profile(user_id=me.user.id, preferred_name=old.preferred_name, locale=old.locale, timezone=old.timezone)
    me.db.delete(old)
    me.db.flush()
    me.db.add(fresh)
    me.db.add_all(m.Dimension(user_id=me.user.id, key=k, position=i) for i, k in enumerate(DEFAULT_DIMENSIONS))
    me.audit("data_erased")
    me.db.commit()
    return {"ok": True}
