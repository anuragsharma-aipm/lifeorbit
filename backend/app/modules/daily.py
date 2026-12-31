"""The daily rhythm: tasks, week commitments, check-ins, activities and calendar events."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import or_, select

from .. import models as m
from ..core.crud import crud, out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from ..core.safety import shows_distress
from . import calc

router = APIRouter()
TaskOut = out_schema(m.Task)
CheckinOut = out_schema(m.Checkin)
EventOut = out_schema(m.Event)


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    goal_id: uuid.UUID | None = None
    dimension_id: uuid.UUID | None = None
    scope: Literal["day", "week"] = "day"
    date: date
    top: bool = False
    minutes: int | None = Field(None, ge=1, le=1440)


def _task(me: Ctx, data: dict[str, Any], row: m.Task | None) -> None:
    scope = data.get("scope", row.scope if row else "day")
    day = data.get("date", row.date if row else me.today)
    if scope == "week":
        data["date"] = day = calc.monday(day)
    if row and "date" in data and data["date"] > row.date:
        row.times_moved += 1
    if data.get("top"):
        others = me.all(m.Task, m.Task.date == day, m.Task.scope == "day", m.Task.top.is_(True))
        if len([t for t in others if not row or t.id != row.id]) >= 3:
            raise ApiError(409, "three_priorities")


@router.post("/tasks/{id}/done", response_model=TaskOut, tags=["Daily"])
def toggle_task(me: Me, id: uuid.UUID, done: bool = True) -> Any:
    t = me.owned(m.Task, id)
    t.done_at = (t.done_at or m.now()) if done else None
    me.db.commit()
    return t


@router.post("/tasks/{id}/tomorrow", response_model=TaskOut, tags=["Daily"])
def move_task(me: Me, id: uuid.UUID) -> Any:
    t = me.owned(m.Task, id)
    step = timedelta(days=7) if t.scope == "week" else timedelta(days=1)
    base = calc.monday(me.today) if t.scope == "week" else me.today
    t.date, t.top, t.times_moved = max(t.date, base) + step, False, t.times_moved + 1
    me.db.commit()
    return t


router.include_router(crud(m.Task, TaskIn, "/tasks", "Daily", (m.Task.date, m.Task.created_at), _task))


# ---------------------------------------------------------------- check-ins


class CheckinPatch(BaseModel):
    mood: int | None = Field(None, ge=1, le=5)
    energy: int | None = Field(None, ge=1, le=5)
    sleep_hours: float | None = Field(None, ge=0, le=24)
    water_ml: int | None = Field(None, ge=0, le=15000)
    intention: str | None = Field(None, max_length=500)
    evening: dict[Literal["well", "learned", "struggled", "mattered", "grateful", "tomorrow"], str] | None = None
    start: bool = False
    close: bool = False


def checkin_for(me: Ctx, day: date) -> m.Checkin:
    row = me.db.scalar(select(m.Checkin).where(m.Checkin.user_id == me.user.id, m.Checkin.date == day))
    if row is None:
        row = m.Checkin(user_id=me.user.id, date=day)
        me.db.add(row)
    return row


@router.get("/checkins", response_model=list[CheckinOut], tags=["Wellness"])
def checkins(me: Me, days: int = 30) -> Any:
    since = me.today - timedelta(days=min(max(days, 1), 800))
    return me.all(m.Checkin, m.Checkin.date >= since, order=m.Checkin.date)


@router.patch("/checkins/{day}", tags=["Wellness"])
def check_in(me: Me, day: date, body: CheckinPatch) -> dict[str, Any]:
    if day > me.today:
        raise ApiError(422, "date_in_future")
    row = checkin_for(me, day)
    data = body.model_dump(exclude_unset=True, exclude={"start", "close"})
    evening = data.pop("evening", None)
    for k, v in data.items():
        setattr(row, k, v)
    if evening is not None:
        row.evening = {**(row.evening or {}), **{k: v[:2000] for k, v in evening.items()}}
    if body.start:
        row.started_at = row.started_at or m.now()
    if body.close:
        row.closed_at = m.now()
        grateful = (row.evening or {}).get("grateful", "").strip()
        if grateful and not me.all(m.JournalEntry, m.JournalEntry.date == day, m.JournalEntry.kind == "gratitude"):
            me.db.add(m.JournalEntry(user_id=me.user.id, date=day, kind="gratitude", body=grateful))
    me.db.commit()
    words = [body.intention, *(evening or {}).values()]
    return {**CheckinOut.model_validate(row).model_dump(), "support": shows_distress(*words)}


# ---------------------------------------------------------------- activities

ActivityKind = Literal["exercise", "learning", "reading", "work", "family", "social", "rest", "hobby", "service", "other"]


class ActivityIn(BaseModel):
    kind: ActivityKind
    title: str = Field("", max_length=160)
    dimension_id: uuid.UUID | None = None
    date: date
    hour: int | None = Field(None, ge=0, le=23)
    minutes: int = Field(ge=1, le=1440)
    distance_km: float | None = Field(None, ge=0, le=1000)


KIND_DIMENSION = {"exercise": "physical", "learning": "learning", "reading": "learning", "work": "career",
                  "family": "family", "social": "friendships", "rest": "mental", "hobby": "recreation",
                  "service": "community"}  # fmt: skip


def link_dimension(me: Ctx, data: dict[str, Any], row: m.Activity | None) -> None:
    if data.get("date") and data["date"] > me.today:
        raise ApiError(422, "date_in_future")
    if data.get("dimension_id") is None and row is None and data.get("kind") in KIND_DIMENSION:
        match = me.all(m.Dimension, m.Dimension.key == KIND_DIMENSION[data["kind"]], m.Dimension.archived.is_(False))
        data["dimension_id"] = match[0].id if match else None


router.include_router(crud(m.Activity, ActivityIn, "/activities", "Wellness",
                           (m.Activity.date.desc(), m.Activity.created_at.desc()), link_dimension))  # fmt: skip


# ---------------------------------------------------------------- calendar


class EventIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    starts_at: datetime
    ends_at: datetime | None = None
    all_day: bool = False
    category: Literal["general", "work", "family", "health", "learning", "finance", "date"] = "general"
    outdoor: bool = False
    countdown: bool = False
    location: str = Field("", max_length=200)
    dimension_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def order(self) -> "EventIn":
        for f in ("starts_at", "ends_at"):
            v = getattr(self, f)
            if v is not None and v.tzinfo is None:
                raise ValueError("timezone_required")
        if self.ends_at and self.ends_at < self.starts_at:
            raise ValueError("dates_reversed")
        return self


def _event(me: Ctx, data: dict[str, Any], row: m.Event | None) -> None:
    if row and row.subscription_id and set(data) - {"countdown", "outdoor"}:
        raise ApiError(409, "event_read_only")


def day_bounds(me: Ctx, start: date, end: date) -> tuple[datetime, datetime]:
    a = datetime.combine(start, time(), me.tz)
    return a.astimezone(UTC), datetime.combine(end + timedelta(days=1), time(), me.tz).astimezone(UTC)


def events_between(me: Ctx, start: date, end: date) -> list[m.Event]:
    a, b = day_bounds(me, start, end)
    return me.all(m.Event, m.Event.starts_at < b,
                  or_(m.Event.ends_at > a, m.Event.starts_at >= a), order=m.Event.starts_at)  # fmt: skip


@router.get("/events/range", response_model=list[EventOut], tags=["Calendar"])
def event_range(me: Me, start: date, end: date) -> Any:
    if (end - start).days > 400:
        raise ApiError(422, "range_too_long")
    return events_between(me, start, end)


router.include_router(crud(m.Event, EventIn, "/events", "Calendar", m.Event.starts_at, _event))


# ---------------------------------------------------------------- today


@router.get("/today", tags=["Daily"])
def today(me: Me) -> dict[str, Any]:
    """Everything the command centre shows, in one request."""
    from .goals import goal_view
    from .habits import overview
    from .insights import suggestions
    from .integrations import weather_view
    from .trackers import money_month

    day, week = me.today, calc.monday(me.today)
    tasks = me.all(
        m.Task, or_(m.Task.date == day, (m.Task.date < day) & (m.Task.date >= day - timedelta(days=14)) & m.Task.done_at.is_(None)),
        m.Task.scope == "day", order=(m.Task.top.desc(), m.Task.date, m.Task.created_at),
    )  # fmt: skip
    habits = overview(me)
    goals = [g for g in me.all(m.Goal, m.Goal.status == "active", m.Goal.kind != "direction", order=m.Goal.target_date)]
    checkins_ = me.all(m.Checkin, m.Checkin.date > day - timedelta(days=14), order=m.Checkin.date)
    milestones = me.all(m.Milestone, m.Milestone.done_on.is_(None), m.Milestone.due.is_not(None), order=m.Milestone.due, limit=5)
    titles = {g.id: g.title for g in me.all(m.Goal)}
    count = me.all(m.Event, m.Event.countdown.is_(True), m.Event.starts_at >= m.now() - timedelta(days=1), order=m.Event.starts_at, limit=3)
    acts = me.all(m.Activity, m.Activity.date > day - timedelta(days=7), order=m.Activity.date)
    hints = suggestions(me)
    news = me.all(m.FeedItem, order=m.FeedItem.published_at.desc().nulls_last(), limit=6)
    names = {s.id: s.name for s in me.all(m.Subscription)}
    runs = me.db.execute(
        select(m.AgentRun, m.Agent.name, m.Agent.avatar).join(m.Agent, m.Agent.id == m.AgentRun.agent_id)
        .where(m.AgentRun.user_id == me.user.id, m.AgentRun.status == "done", m.AgentRun.trigger != "test")
        .order_by(m.AgentRun.created_at.desc()).limit(4)
    ).all()  # fmt: skip
    latest = me.all(m.JournalEntry, order=(m.JournalEntry.date.desc(), m.JournalEntry.created_at.desc()), limit=1)
    thanks = me.all(m.JournalEntry, m.JournalEntry.kind == "gratitude", order=m.JournalEntry.date.desc(), limit=3)
    reading = me.all(m.LearningItem, m.LearningItem.status == "active", limit=5)
    finished = me.all(m.LearningItem, m.LearningItem.kind == "book", m.LearningItem.finished_on >= date(day.year, 1, 1))
    mine = next((c for c in checkins_ if c.date == day), None)
    return {
        "date": day,
        "hour": datetime.now(me.tz).hour,
        "checkin": CheckinOut.model_validate(mine) if mine else None,
        "checkins": [CheckinOut.model_validate(c) for c in checkins_],
        "tasks": [TaskOut.model_validate(t) for t in tasks],
        "week_tasks": [TaskOut.model_validate(t) for t in me.all(m.Task, m.Task.scope == "week", m.Task.date == week)],
        "habits": habits,
        "goals": [goal_view(me, g) for g in goals[:6]],
        "events": [EventOut.model_validate(e) for e in events_between(me, day, day + timedelta(days=6))],
        "milestones": [{"id": x.id, "title": x.title, "due": x.due, "goal_id": x.goal_id, "goal": titles.get(x.goal_id)} for x in milestones],
        "countdowns": [EventOut.model_validate(e) for e in count],
        "activity": [{"date": a.date, "kind": a.kind, "minutes": a.minutes} for a in acts],
        "suggestions": hints[:3],
        "next": next_action(tasks, habits, hints, mine, datetime.now(me.tz).hour),
        "news": [{"title": n.title, "url": n.url, "source": names.get(n.subscription_id), "published_at": n.published_at} for n in news],
        "has_feeds": any(s.kind == "rss" for s in me.all(m.Subscription)),
        "agent_runs": [{"id": r.id, "agent_id": r.agent_id, "agent": n, "avatar": a, "output": (r.output or "")[:600], "at": r.finished_at}
                       for r, n, a in runs],
        "journal": {"date": latest[0].date, "title": latest[0].title, "excerpt": latest[0].body[:160]} if latest else None,
        "gratitude": [{"date": t.date, "body": t.body[:200]} for t in thanks],
        "reading": [{"id": r.id, "title": r.title, "author": r.author, "kind": r.kind, "progress": r.progress, "total": r.total} for r in reading],
        "books_this_year": len(finished),
        "money": money_month(me),
        "weather": weather_view(me),
    }  # fmt: skip


def next_action(tasks: list[m.Task], habits: list[dict[str, Any]], hints: list[dict[str, Any]],
                checkin: m.Checkin | None, hour: int) -> dict[str, Any]:  # fmt: skip
    """One suggestion, by fixed rules, with the reason shown. Wellness comes before work."""
    if checkin and checkin.energy is not None and checkin.energy <= 2 and hour < 20:
        return {"key": "rest", "params": {}, "href": "/track"}
    if hour >= 19 and (checkin is None or checkin.closed_at is None):
        return {"key": "close_day", "params": {}, "href": "/today/close"}
    if checkin is None or checkin.started_at is None:
        return {"key": "start_day", "params": {}, "href": "/today/start"}
    top = [t for t in tasks if t.top and not t.done_at]
    if top:
        return {"key": "priority", "params": {"title": top[0].title}, "task_id": str(top[0].id), "href": "/today"}
    due = [h for h in habits if h["due_today"] and h["today"] is None]
    if due:
        h = due[0]
        return {"key": "habit_small" if h["minimum"] else "habit", "params": {"title": h["title"], "minimum": h["minimum"]},
                "habit_id": str(h["id"]), "href": "/habits"}  # fmt: skip
    open_ = [t for t in tasks if not t.done_at]
    if open_:
        return {"key": "task", "params": {"title": open_[0].title}, "task_id": str(open_[0].id), "href": "/today"}
    if hints:
        return {"key": "insight", "params": {}, "href": "/insights"}
    return {"key": "all_clear", "params": {}, "href": "/journal"}
