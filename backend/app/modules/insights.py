"""Observations from what the person has actually logged.

Each rule needs a stated minimum of data, returns the evidence it used, and says what kind of claim it makes:
`calculation` (arithmetic), `pattern` (two things happened together, which does not show cause) or `forecast`.
The web app turns the key and the values into a sentence, so the wording is translated and never invented.
"""

import uuid
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import models as m
from ..core.deps import Ctx, Me
from . import calc
from .habits import active_days, consistency, is_paused

router = APIRouter(prefix="/insights", tags=["Insights"])


def item(key: str, sig: str, basis: str, params: dict[str, Any], evidence: dict[str, Any], href: str,
         *, apply: dict[str, Any] | None = None, dimension_id: Any = None) -> dict[str, Any]:  # fmt: skip
    return {"key": key, "signature": f"{key}:{sig}", "basis": basis, "params": params, "evidence": evidence,
            "href": href, "apply": apply, "dimension_id": str(dimension_id) if dimension_id else None}  # fmt: skip


def dim_ref(d: m.Dimension) -> dict[str, Any]:
    return {"key": d.key, "name": d.name}


def workload(me: Ctx) -> list[dict[str, Any]]:
    have = me.profile.weekly_hours
    goals = me.all(m.Goal, m.Goal.status == "active", m.Goal.weekly_hours.is_not(None))
    need = round(sum(g.weekly_hours or 0 for g in goals), 1)
    if have is None or need <= have:
        return []
    return [item("workload", f"{need}/{have}", "calculation", {"need": need, "have": have},
                 {"goals": [{"title": g.title, "hours": g.weekly_hours} for g in goals]}, "/goals")]  # fmt: skip


def restart(me: Ctx) -> list[dict[str, Any]]:
    out = []
    start = me.today - timedelta(days=28)
    active = active_days(me, start)
    for h in me.all(m.Habit, m.Habit.archived.is_(False), m.Habit.schedule == "days"):
        if is_paused(h, me.today):
            continue
        known = [d for d in consistency(me, h, start, me.today, active).days if d["status"] in ("done", "small", "missed")]
        last = known[-3:]
        if len(last) == 3 and all(d["status"] == "missed" for d in last):
            title = h.minimum or h.title
            out.append(item("restart", f"{h.id}:{last[0]['date']}", "calculation",
                            {"habit": h.title, "minimum": h.minimum, "has_minimum": bool(h.minimum)},
                            {"dates": [d["date"] for d in last]}, "/habits",
                            apply={"type": "task", "title": title, "dimension_id": str(h.dimension_id) if h.dimension_id else None},
                            dimension_id=h.dimension_id))  # fmt: skip
    return out


def pace(me: Ctx) -> list[dict[str, Any]]:
    out = []
    for g in me.all(m.Goal, m.Goal.status == "active", m.Goal.kind == "numeric", m.Goal.target_date.is_not(None)):
        rows = me.all(m.GoalUpdate, m.GoalUpdate.goal_id == g.id, m.GoalUpdate.value.is_not(None), order=m.GoalUpdate.date)
        points = [(u.date, float(u.value)) for u in rows if u.value is not None]
        if g.target is None or g.target_date is None or len(points) < 3 or (points[-1][0] - points[0][0]).days < 7:
            continue
        if (calc.numeric_progress(g.baseline, g.current, g.target).raw or 0) >= 100:
            continue
        finish = calc.projected_finish(points, g.target)
        if finish is None or finish > g.target_date + timedelta(days=3):
            out.append(item("pace" if finish else "pace_flat", f"{g.id}:{points[-1][0]}", "forecast",
                            {"goal": g.title, "target_date": g.target_date.isoformat(),
                             "finish": finish.isoformat() if finish else None},
                            {"entries": len(points), "from": points[0][0].isoformat(), "to": points[-1][0].isoformat(),
                             "current": points[-1][1], "target": g.target, "unit": g.unit},
                            f"/goals/{g.id}", dimension_id=g.dimension_id))  # fmt: skip
    return out


def best_time(me: Ctx) -> list[dict[str, Any]]:
    acts = me.all(m.Activity, m.Activity.kind.in_(("learning", "reading")), m.Activity.hour.is_not(None),
                  m.Activity.date >= me.today - timedelta(days=60))  # fmt: skip
    if len(acts) < 8:
        return []
    parts: dict[str, int] = defaultdict(int)
    for a in acts:
        h = a.hour or 0
        parts["morning" if 4 <= h < 12 else "afternoon" if h < 17 and h >= 12 else "evening"] += 1
    part, n = max(parts.items(), key=lambda x: x[1])
    if n / len(acts) < 0.6:
        return []
    return [item("best_time", part, "pattern", {"part": part, "count": n, "total": len(acts)},
                 {"parts": dict(parts), "days": 60}, "/calendar")]  # fmt: skip


def shifts(me: Ctx) -> list[dict[str, Any]]:
    """Time moving away from one area while another grows: the last 14 days against the 14 before."""
    now_: dict[Any, int] = defaultdict(int)
    before: dict[Any, int] = defaultdict(int)
    for a in me.all(m.Activity, m.Activity.date > me.today - timedelta(days=28), m.Activity.dimension_id.is_not(None)):
        (now_ if a.date > me.today - timedelta(days=14) else before)[a.dimension_id] += a.minutes
    dims = {d.id: d for d in me.all(m.Dimension, m.Dimension.archived.is_(False))}
    up = [k for k in now_ if k in dims and before[k] >= 60 and now_[k] >= before[k] * 1.25]
    down = [k for k in before if k in dims and before[k] >= 60 and now_[k] <= before[k] * 0.7 and dims[k].weight >= 6]
    if not up or not down:
        return []
    a = max(up, key=lambda k: now_[k] - before[k])
    b = max(down, key=lambda k: (before[k] - now_[k]) * dims[k].weight)
    return [item("shift", f"{b}:{calc.monday(me.today)}", "calculation", {"up": dim_ref(dims[a]), "down": dim_ref(dims[b])},
                 {"up_before": before[a], "up_now": now_[a], "down_before": before[b], "down_now": now_[b]},
                 f"/orbit/{b}", dimension_id=b)]  # fmt: skip


def sleep_energy(me: Ctx) -> list[dict[str, Any]]:
    rows = [c for c in me.all(m.Checkin, m.Checkin.date > me.today - timedelta(days=90)) if c.sleep_hours and c.energy]
    if len(rows) < 14:
        return []
    r = calc.pearson([c.sleep_hours or 0 for c in rows], [float(c.energy or 0) for c in rows])
    more = [c.energy or 0 for c in rows if (c.sleep_hours or 0) >= 7]
    less = [c.energy or 0 for c in rows if (c.sleep_hours or 0) < 7]
    if r is None or r < 0.4 or len(more) < 4 or len(less) < 4:
        return []
    a, b = round(sum(more) / len(more), 1), round(sum(less) / len(less), 1)
    return [item("sleep_energy", str(me.today.strftime("%Y-%m")), "pattern", {"more": a, "less": b},
                 {"days": len(rows), "long_nights": len(more), "short_nights": len(less), "correlation": round(r, 2)}, "/insights")]  # fmt: skip


def neglected(me: Ctx) -> list[dict[str, Any]]:
    out = []
    goals = {g.dimension_id for g in me.all(m.Goal, m.Goal.status == "active")}
    habits = {h.dimension_id for h in me.all(m.Habit, m.Habit.archived.is_(False))}
    for d in me.all(m.Dimension, m.Dimension.archived.is_(False), m.Dimension.weight >= 7):
        gap = (d.desired or 0) - (d.rating or 10)
        if gap >= 3 and d.id not in goals | habits:
            out.append(item("neglected", f"{d.id}:{d.rating}", "calculation", {"area": dim_ref(d), "rating": d.rating, "desired": d.desired},
                            {"weight": d.weight, "gap": gap}, f"/orbit/{d.id}", dimension_id=d.id))  # fmt: skip
    return out[:2]


def rain(me: Ctx) -> list[dict[str, Any]]:
    from .daily import events_between
    from .integrations import cached_forecast

    forecast = cached_forecast(me)
    if not forecast:
        return []
    out = []
    hours = {h["time"]: h for h in forecast["hours"]}
    for e in events_between(me, me.today, me.today + timedelta(days=1)):
        if not e.outdoor or e.all_day or e.starts_at < m.now():
            continue
        local = e.starts_at.astimezone(me.tz)
        slot = hours.get(local.strftime("%Y-%m-%dT%H:00"))
        if not slot or (slot["rain"] or 0) < 50:
            continue
        same_day = [h for t, h in hours.items() if t[:10] == local.date().isoformat() and 7 <= int(t[11:13]) <= 20
                    and datetime.fromisoformat(t).replace(tzinfo=me.tz) > datetime.now(me.tz)]  # fmt: skip
        better = min(same_day, key=lambda h: (h["rain"] or 0, abs(int(h["time"][11:13]) - local.hour)), default=None)
        drier = better["time"][11:16] if better and (better["rain"] or 0) + 20 <= slot["rain"] else None
        out.append(item("rain", str(e.id), "forecast", {"event": e.title, "time": local.strftime("%H:%M"), "chance": slot["rain"], "drier": drier},
                        {"source": "Open-Meteo", "fetched_at": forecast["fetched_at"]}, "/calendar"))  # fmt: skip
    return out


def moved_tasks(me: Ctx) -> list[dict[str, Any]]:
    rows = me.all(m.Task, m.Task.done_at.is_(None), m.Task.times_moved >= 3, order=m.Task.times_moved.desc(), limit=1)
    return [item("moved", f"{t.id}:{t.times_moved}", "calculation", {"task": t.title, "n": t.times_moved}, {}, "/today") for t in rows]


RULES = [rain, restart, workload, pace, neglected, shifts, moved_tasks, best_time, sleep_energy]


def suggestions(me: Ctx) -> list[dict[str, Any]]:
    decided = {d.signature for d in me.all(m.SuggestionDecision)}
    return [s for rule in RULES for s in rule(me) if s["signature"] not in decided]


@router.get("")
def list_suggestions(me: Me) -> list[dict[str, Any]]:
    return suggestions(me)


class Decision(BaseModel):
    signature: str = Field(max_length=200)
    decision: Literal["accepted", "rejected", "dismissed"]


@router.post("/decide")
def decide(me: Me, body: Decision) -> dict[str, Any]:
    """Accepting may add one task for today, and only when the suggestion said so. Everything else is a link."""
    found = next((s for s in suggestions(me) if s["signature"] == body.signature), None)
    created = None
    if body.decision == "accepted" and found and found["apply"]:
        a = found["apply"]
        task = m.Task(user_id=me.user.id, title=a["title"][:200], date=me.today, source="insight",
                      dimension_id=uuid.UUID(a["dimension_id"]) if a["dimension_id"] else None)  # fmt: skip
        me.db.add(task)
        me.db.flush()
        created = str(task.id)
    row = me.db.scalar(select(m.SuggestionDecision).where(m.SuggestionDecision.user_id == me.user.id, m.SuggestionDecision.signature == body.signature))
    if row:
        row.decision = body.decision
    elif found:
        me.db.add(m.SuggestionDecision(user_id=me.user.id, signature=body.signature, decision=body.decision))
    me.db.commit()
    return {"ok": True, "task_id": created}
