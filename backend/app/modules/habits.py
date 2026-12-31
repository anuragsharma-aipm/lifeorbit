import uuid
from datetime import date, timedelta
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, union

from .. import models as m
from ..core.crud import crud, out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from . import calc

HabitOut = out_schema(m.Habit)


class HabitIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    dimension_id: uuid.UUID | None = None
    goal_id: uuid.UUID | None = None
    cue: str = Field("", max_length=200)
    minimum: str = Field("", max_length=200)
    schedule: Literal["days", "weekly"] = "days"
    days: list[int] = Field(default=[0, 1, 2, 3, 4, 5, 6], min_length=1, max_length=7)
    times_per_week: int = Field(3, ge=1, le=7)
    start_date: date | None = None
    archived: bool = False
    position: int = 0

    @field_validator("days")
    @classmethod
    def weekdays(cls, v: list[int]) -> list[int]:
        if not set(v) <= set(range(7)):
            raise ValueError("invalid_day")
        return sorted(set(v))


def _prepare(me: Ctx, data: dict[str, Any], row: m.Habit | None) -> None:
    if row is None and data.get("start_date") is None:
        data["start_date"] = me.today
    if row is not None and data.get("start_date", 0) is None:
        data.pop("start_date")


router = APIRouter(tags=["Habits"])


def active_days(me: Ctx, since: date) -> set[date]:
    """Days on which anything was recorded. This separates "not done" from "not recorded"."""
    u = me.user.id
    q = union(
        select(m.HabitLog.date).where(m.HabitLog.user_id == u, m.HabitLog.date >= since),
        select(m.Checkin.date).where(m.Checkin.user_id == u, m.Checkin.date >= since),
        select(m.Activity.date).where(m.Activity.user_id == u, m.Activity.date >= since),
        select(m.JournalEntry.date).where(m.JournalEntry.user_id == u, m.JournalEntry.date >= since),
    )
    return set(me.db.scalars(q))


def consistency(me: Ctx, h: m.Habit, start: date, end: date, active: set[date] | None = None) -> calc.Consistency:
    start = max(start, h.start_date)
    logs = {x.date: x.status for x in me.all(m.HabitLog, m.HabitLog.habit_id == h.id, m.HabitLog.date.between(start, end))}
    pauses: list[tuple[date, date | None]] = [(p.start, p.end) for p in me.all(m.HabitPause, m.HabitPause.habit_id == h.id)]
    if h.paused_from:
        pauses.append((h.paused_from, h.paused_until))
    return calc.habit_consistency(
        schedule=h.schedule, days=h.days, times_per_week=h.times_per_week, start=start, end=end, today=me.today,
        logs=logs, pauses=pauses, active_days=active_days(me, start) if active is None else active,
    )  # fmt: skip


def is_paused(h: m.Habit, day: date) -> bool:
    return bool(h.paused_from and h.paused_from <= day and (h.paused_until is None or day <= h.paused_until))


def habit_view(me: Ctx, h: m.Habit, days: int = 28, active: set[date] | None = None) -> dict[str, Any]:
    c = consistency(me, h, me.today - timedelta(days=days - 1), me.today, active)
    week = calc.monday(me.today)
    done_week = me.db.scalar(
        select(func.count()).select_from(m.HabitLog)
        .where(m.HabitLog.habit_id == h.id, m.HabitLog.date.between(week, me.today), m.HabitLog.status.in_(("done", "small")))
    )  # fmt: skip
    paused = is_paused(h, me.today)
    due = not paused and (me.today.weekday() in h.days if h.schedule == "days" else (done_week or 0) < h.times_per_week)
    today_log = next((d["status"] for d in c.days if d["date"] == me.today.isoformat() and d["status"] != "open"), None)
    return {**HabitOut.model_validate(h).model_dump(), "consistency": c.percent, "completed": c.completed,
            "eligible": c.eligible, "unknown": c.unknown, "rest": c.rest, "days_log": c.days, "done_this_week": done_week,
            "due_today": due or today_log in ("done", "small"), "paused": paused,
            "today": None if today_log == "paused" else today_log}  # fmt: skip


@router.get("/habits/overview")
def overview(me: Me, days: int = 28) -> list[dict[str, Any]]:
    days = max(7, min(days, 366))
    active = active_days(me, me.today - timedelta(days=days))
    rows = me.all(m.Habit, m.Habit.archived.is_(False), order=(m.Habit.position, m.Habit.created_at))
    return [habit_view(me, h, days, active) for h in rows]


class LogIn(BaseModel):
    date: date
    status: Literal["done", "small", "missed", "rest"] | None
    note: str = Field("", max_length=300)


@router.put("/habits/{id}/log")
def log(me: Me, id: uuid.UUID, body: LogIn) -> dict[str, Any]:
    """Records one day. A status of null clears it."""
    h = me.owned(m.Habit, id)
    if body.date > me.today:
        raise ApiError(422, "date_in_future")
    row = me.db.scalar(select(m.HabitLog).where(m.HabitLog.habit_id == h.id, m.HabitLog.date == body.date))
    if body.status is None:
        if row:
            me.db.delete(row)
    elif row:
        row.status, row.note = body.status, body.note or row.note
    else:
        me.db.add(m.HabitLog(user_id=me.user.id, habit_id=h.id, date=body.date, status=body.status, note=body.note))
    if body.date < h.start_date:
        h.start_date = body.date
    me.db.commit()
    return habit_view(me, h)


class PauseIn(BaseModel):
    until: date | None = None


@router.post("/habits/{id}/pause")
def pause(me: Me, id: uuid.UUID, body: PauseIn) -> dict[str, Any]:
    h = me.owned(m.Habit, id)
    h.paused_from, h.paused_until = h.paused_from or me.today, body.until
    me.db.commit()
    return habit_view(me, h)


@router.post("/habits/{id}/resume")
def resume(me: Me, id: uuid.UUID) -> dict[str, Any]:
    h = me.owned(m.Habit, id)
    if h.paused_from and h.paused_from < me.today:
        end = min(h.paused_until or me.today, me.today - timedelta(days=1))
        me.db.add(m.HabitPause(user_id=me.user.id, habit_id=h.id, start=h.paused_from, end=end))
    h.paused_from = h.paused_until = None
    me.db.commit()
    return habit_view(me, h)


router.include_router(crud(m.Habit, HabitIn, "/habits", "Habits", (m.Habit.position, m.Habit.created_at), _prepare))
