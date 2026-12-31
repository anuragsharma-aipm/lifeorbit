from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Literal

from fastapi import APIRouter

from .. import models as m
from ..core.deps import Ctx, Me
from . import calc
from .goals import goal_view, progress
from .habits import active_days, consistency
from .life import rated, snapshot

router = APIRouter(prefix="/analytics", tags=["Analytics"])
Period = Literal["day", "week", "month", "quarter", "year"]


def bounds(period: str, day: date) -> tuple[date, date]:
    if period == "day":
        return day, day
    if period == "week":
        start = calc.monday(day)
        return start, start + timedelta(days=6)
    if period == "month":
        start = day.replace(day=1)
    elif period == "quarter":
        start = date(day.year, 3 * ((day.month - 1) // 3) + 1, 1)
    else:
        return date(day.year, 1, 1), date(day.year, 12, 31)
    nxt = (start + timedelta(days=32 if period == "month" else 95)).replace(day=1)
    return start, nxt - timedelta(days=1)


def mean(xs: list[float]) -> float | None:
    return round(sum(xs) / len(xs), 2) if xs else None


def summary(me: Ctx, start: date, end: date) -> dict[str, Any]:
    """Every figure comes with the counts it was made from, so the screen can show the working."""
    habits = me.all(m.Habit, m.Habit.start_date <= end)
    active = active_days(me, start)
    done = eligible = rest = unknown = recovered = missed = 0
    per_habit = []
    for h in habits:
        if h.archived:
            continue
        c = consistency(me, h, start, end, active)
        done, eligible = done + c.completed, eligible + c.eligible
        rest, unknown = rest + c.rest, unknown + c.unknown
        r, x = calc.recovery_rate(c.days)
        recovered, missed = recovered + r, missed + x
        per_habit.append({"id": h.id, "title": h.title, "percent": c.percent, "completed": c.completed, "eligible": c.eligible})

    week_tasks = me.all(m.Task, m.Task.scope == "week", m.Task.date.between(calc.monday(start), end))
    day_tasks = me.all(m.Task, m.Task.scope == "day", m.Task.date.between(start, min(end, me.today)))
    ms = me.all(m.Milestone, m.Milestone.done_on.between(start, end))
    due = me.all(m.Milestone, m.Milestone.due.between(start, end))
    checks = me.all(m.Checkin, m.Checkin.date.between(start, end), order=m.Checkin.date)
    acts = me.all(m.Activity, m.Activity.date.between(start, end))
    dims = {d.id: d for d in me.all(m.Dimension)}
    by_dim: dict[Any, int] = defaultdict(int)
    by_kind: dict[str, int] = defaultdict(int)
    for a in acts:
        by_dim[a.dimension_id] += a.minutes
        by_kind[a.kind] += a.minutes
    snap = list(snapshot(me, end).values())
    return {
        "start": start,
        "end": end,
        "habits": {"percent": round(done / eligible * 100, 1) if eligible else None, "completed": done, "eligible": eligible,
                   "rest": rest, "unknown": unknown, "each": per_habit},
        "recovery": {"percent": round(recovered / missed * 100, 1) if missed else None, "recovered": recovered, "missed": missed},
        "commitments": {"done": sum(1 for t in week_tasks if t.done_at), "total": len(week_tasks)},
        "tasks": {"done": sum(1 for t in day_tasks if t.done_at), "total": len(day_tasks)},
        "milestones": {"reached": len(ms), "due": len(due), "due_done": sum(1 for x in due if x.done_on)},
        "mood": mean([c.mood for c in checks if c.mood]),
        "energy": mean([c.energy for c in checks if c.energy]),
        "sleep": mean([c.sleep_hours for c in checks if c.sleep_hours is not None]),
        "checkins": len(checks),
        "minutes": {"total": sum(a.minutes for a in acts), "by_kind": dict(by_kind),
                    "by_dimension": [{"id": k, "key": dims[k].key if k in dims else None,
                                      "name": dims[k].name if k in dims else "", "minutes": v}
                                     for k, v in sorted(by_dim.items(), key=lambda x: -x[1])]},
        "index": calc.satisfaction_index(rated(snap)),
        "gap": calc.alignment_gap(rated(snap)),
    }  # fmt: skip


@router.get("/summary")
def get_summary(me: Me, period: Period = "month", on: date | None = None) -> dict[str, Any]:
    """Current period, with the previous one for comparison."""
    start, end = bounds(period, on or me.today)
    before = bounds(period, start - timedelta(days=1))
    return {"period": period, "current": summary(me, start, end), "previous": summary(me, *before)}


@router.get("/series")
def series(me: Me, days: int = 90) -> dict[str, Any]:
    """Daily values for charts. Missing days are absent, not zero."""
    days = max(7, min(days, 366))
    start = me.today - timedelta(days=days - 1)
    active = active_days(me, start)
    daily: dict[date, list[int]] = defaultdict(lambda: [0, 0])
    for h in me.all(m.Habit, m.Habit.archived.is_(False), m.Habit.schedule == "days"):
        for d in consistency(me, h, start, me.today, active).days:
            if d["status"] in ("done", "small", "missed"):
                slot = daily[date.fromisoformat(d["date"])]
                slot[0] += d["status"] != "missed"
                slot[1] += 1
    weeks: dict[date, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for a in me.all(m.Activity, m.Activity.date >= start):
        weeks[calc.monday(a.date)][a.kind] += a.minutes
    return {
        "heatmap": [{"date": k, "done": v[0], "eligible": v[1]} for k, v in sorted(daily.items())],
        "checkins": [{"date": c.date, "mood": c.mood, "energy": c.energy, "sleep": c.sleep_hours, "water": c.water_ml}
                     for c in me.all(m.Checkin, m.Checkin.date >= start, order=m.Checkin.date)],
        "weeks": [{"week": k, **v} for k, v in sorted(weeks.items())],
    }  # fmt: skip


@router.get("/goals")
def goal_analytics(me: Me) -> dict[str, Any]:
    goals = me.all(m.Goal, m.Goal.status.in_(("active", "paused", "completed")), order=m.Goal.target_date)
    ms = me.all(m.Milestone, order=m.Milestone.due)
    known = [p.percent for g in goals if g.status != "paused" and (p := progress(me, g)).percent is not None]
    return {
        "goals": [goal_view(me, g) for g in goals],
        "completed": sum(1 for g in goals if g.status == "completed"),
        "average": round(sum(known) / len(known), 1) if known else None,
        "counted": len(known),
        "milestones": [{"id": x.id, "goal_id": x.goal_id, "title": x.title, "due": x.due, "done_on": x.done_on} for x in ms],
    }
