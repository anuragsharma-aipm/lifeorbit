import uuid
from dataclasses import asdict
from datetime import date, timedelta
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from .. import models as m
from ..core.crud import apply, out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from . import calc

Day = date  # a field called `date` would otherwise hide the type
router = APIRouter(prefix="/goals", tags=["Goals"])
GoalOut = out_schema(m.Goal)
MilestoneOut = out_schema(m.Milestone)
UpdateOut = out_schema(m.GoalUpdate)

LEVELS = ["purpose", "vision", "annual", "quarterly", "monthly", "weekly"]


class GoalIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    level: Literal["purpose", "vision", "annual", "quarterly", "monthly", "weekly"] = "quarterly"
    parent_id: uuid.UUID | None = None
    dimension_id: uuid.UUID | None = None
    motivation: str = Field("", max_length=4000)
    kind: Literal["numeric", "binary", "milestone", "maintenance", "direction"] = "binary"
    baseline: float | None = None
    current: float | None = None
    target: float | None = None
    unit: str = Field("", max_length=30)
    maintain: Literal["at_least", "at_most"] = "at_least"
    measurement: str = Field("", max_length=2000)
    start_date: date | None = None
    target_date: date | None = None
    resources: str = Field("", max_length=4000)
    weekly_hours: float | None = Field(None, ge=0, le=112)
    dependencies: list[uuid.UUID] = Field(default=[], max_length=20)
    obstacles: str = Field("", max_length=4000)
    minimum_action: str = Field("", max_length=1000)
    review_frequency: Literal["daily", "weekly", "monthly", "quarterly"] = "weekly"
    recovery_plan: str = Field("", max_length=4000)
    status: Literal["proposed", "active", "paused", "completed", "archived"] = "active"

    @model_validator(mode="after")
    def dates_in_order(self) -> "GoalIn":
        if self.start_date and self.target_date and self.target_date < self.start_date:
            raise ValueError("dates_reversed")
        if self.kind in ("numeric", "maintenance") and self.target is None:
            raise ValueError("target_required")
        return self


def progress(me: Ctx, g: m.Goal, milestones: list[m.Milestone] | None = None) -> calc.Progress:
    if g.kind == "direction":
        return calc.Progress(None, None, "direction")
    if g.kind == "numeric":
        return calc.numeric_progress(g.baseline, g.current, g.target)
    if g.kind == "milestone":
        ms = me.all(m.Milestone, m.Milestone.goal_id == g.id) if milestones is None else milestones
        return calc.milestone_progress(sum(1 for x in ms if x.done_on), len(ms))
    if g.kind == "maintenance":
        rows = me.all(m.GoalUpdate, m.GoalUpdate.goal_id == g.id, m.GoalUpdate.date > me.today - timedelta(days=30))
        return calc.maintenance_progress([r.value for r in rows if r.value is not None], g.target, g.maintain)
    return calc.binary_progress(g.status == "completed")


def goal_view(me: Ctx, g: m.Goal) -> dict[str, Any]:
    return {**GoalOut.model_validate(g).model_dump(), "progress": asdict(progress(me, g))}


def check_links(me: Ctx, data: dict[str, Any], row: m.Goal | None) -> None:
    for dep in data.get("dependencies") or []:
        me.owned(m.Goal, dep)
    if "dependencies" in data:
        data["dependencies"] = [str(d) for d in data["dependencies"] or []]
    goals = {g.id: g for g in me.all(m.Goal)}
    if row is None:
        return
    # Neither the hierarchy nor the dependencies may loop.
    parent = data.get("parent_id")
    while parent:
        if parent == row.id:
            raise ApiError(422, "goal_loop")
        parent = goals[parent].parent_id if parent in goals else None
    stack, seen = [uuid.UUID(d) for d in data.get("dependencies", [])], set()
    while stack:
        x = stack.pop()
        if x == row.id:
            raise ApiError(422, "goal_loop")
        if x not in seen and x in goals:
            seen.add(x)
            stack += [uuid.UUID(d) for d in goals[x].dependencies]


def set_status(me: Ctx, g: m.Goal, status: str) -> None:
    g.completed_at = (g.completed_at or m.now()) if status == "completed" else None
    g.status = status


@router.get("")
def list_goals(me: Me) -> list[dict[str, Any]]:
    return [goal_view(me, g) for g in me.all(m.Goal, order=m.Goal.created_at)]


@router.post("", status_code=201)
def create_goal(me: Me, body: GoalIn) -> dict[str, Any]:
    data = body.model_dump()
    check_links(me, data, None)
    row = m.Goal(user_id=me.user.id)
    apply(me, row, data)
    if row.start_date is None:
        row.start_date = me.today
    if row.kind == "numeric" and row.current is None:
        row.current = row.baseline if row.baseline is not None else 0.0
    set_status(me, row, row.status)
    me.db.add(row)
    me.db.flush()
    if row.kind == "numeric":
        me.db.add(m.GoalUpdate(user_id=me.user.id, goal_id=row.id, date=me.today, value=row.current))
    me.db.commit()
    return goal_view(me, row)


@router.get("/check")
def check_plan(me: Me) -> dict[str, Any]:
    """Looks for a workload that does not fit, and for goals that compete for the same time."""
    active = me.all(m.Goal, m.Goal.status == "active")
    hours = sum(g.weekly_hours or 0 for g in active)
    available = me.profile.weekly_hours
    blocked = []
    by_id = {str(g.id): g for g in me.all(m.Goal)}
    for g in active:
        waiting = [by_id[d].title for d in g.dependencies if d in by_id and by_id[d].status != "completed"]
        if waiting:
            blocked.append({"goal": g.title, "id": g.id, "waiting_for": waiting})
    soon = [g for g in active if g.weekly_hours and g.target_date and g.target_date <= me.today + timedelta(days=42)]
    competing = []
    if available is not None and sum(g.weekly_hours or 0 for g in soon) > available and len(soon) > 1:
        competing = [{"id": g.id, "title": g.title, "weekly_hours": g.weekly_hours} for g in soon]
    return {"planned_hours": round(hours, 1), "available_hours": available,
            "over": available is not None and hours > available, "blocked": blocked, "competing": competing,
            "without_estimate": sum(1 for g in active if g.weekly_hours is None and g.kind != "direction")}  # fmt: skip


@router.get("/{id}")
def get_goal(me: Me, id: uuid.UUID) -> dict[str, Any]:
    g = me.owned(m.Goal, id)
    updates = me.all(m.GoalUpdate, m.GoalUpdate.goal_id == g.id, order=(m.GoalUpdate.date, m.GoalUpdate.created_at))
    points = [(u.date, u.value) for u in updates if u.value is not None]
    forecast = calc.projected_finish(points, g.target) if g.kind == "numeric" and g.target is not None else None
    ms = me.all(m.Milestone, m.Milestone.goal_id == g.id, order=(m.Milestone.position, m.Milestone.created_at))
    tasks = me.all(m.Task, m.Task.goal_id == g.id, order=m.Task.date.desc(), limit=30)
    return {
        **goal_view(me, g),
        "updates": [UpdateOut.model_validate(u) for u in updates],
        "milestones": [MilestoneOut.model_validate(x) for x in ms],
        "tasks": [{"id": t.id, "title": t.title, "date": t.date, "done": t.done_at is not None} for t in tasks],
        "habits": [{"id": h.id, "title": h.title} for h in me.all(m.Habit, m.Habit.goal_id == g.id)],
        "projected_finish": forecast,
    }


@router.patch("/{id}")
def update_goal(me: Me, id: uuid.UUID, body: dict[str, Any]) -> dict[str, Any]:
    row = me.owned(m.Goal, id)
    merged = {k: getattr(row, k) for k in GoalIn.model_fields}
    unknown = set(body) - set(merged)
    if unknown:
        raise ApiError(422, "unknown_field", field=sorted(unknown)[0])
    checked = GoalIn.model_validate({**merged, **body}).model_dump()
    data = {k: checked[k] for k in body}
    check_links(me, data, row)
    status = data.pop("status", None)
    if data.get("current") is not None and data["current"] != row.current:
        me.db.add(m.GoalUpdate(user_id=me.user.id, goal_id=row.id, date=me.today, value=data["current"]))
    apply(me, row, data)
    if status:
        set_status(me, row, status)
    me.db.commit()
    return goal_view(me, row)


@router.delete("/{id}", status_code=204)
def delete_goal(me: Me, id: uuid.UUID) -> None:
    row = me.owned(m.Goal, id)
    for g in me.all(m.Goal):
        if str(row.id) in g.dependencies:
            g.dependencies = [d for d in g.dependencies if d != str(row.id)]
    me.db.delete(row)
    me.db.commit()


class ProgressIn(BaseModel):
    value: float | None = None
    note: str = Field("", max_length=2000)
    date: Day | None = None


@router.post("/{id}/updates", status_code=201)
def log_progress(me: Me, id: uuid.UUID, body: ProgressIn) -> dict[str, Any]:
    g = me.owned(m.Goal, id)
    day = min(body.date or me.today, me.today)
    me.db.add(m.GoalUpdate(user_id=me.user.id, goal_id=g.id, date=day, value=body.value, note=body.note))
    me.db.flush()
    if body.value is not None:
        latest = me.db.scalar(
            select(m.GoalUpdate)
            .where(m.GoalUpdate.goal_id == g.id, m.GoalUpdate.value.is_not(None))
            .order_by(m.GoalUpdate.date.desc(), m.GoalUpdate.created_at.desc())
        )
        g.current = latest.value if latest else body.value
    me.db.commit()
    return get_goal(me, id)


class MilestoneIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    due: date | None = None


class MilestonePatch(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=200)
    due: date | None = None
    done: bool | None = None


@router.post("/{id}/milestones", status_code=201)
def add_milestone(me: Me, id: uuid.UUID, body: MilestoneIn) -> dict[str, Any]:
    g = me.owned(m.Goal, id)
    n = len(me.all(m.Milestone, m.Milestone.goal_id == g.id))
    me.db.add(m.Milestone(user_id=me.user.id, goal_id=g.id, position=n, **body.model_dump()))
    me.db.commit()
    return get_goal(me, id)


@router.patch("/{id}/milestones/{mid}")
def change_milestone(me: Me, id: uuid.UUID, mid: uuid.UUID, body: MilestonePatch) -> dict[str, Any]:
    row = me.owned(m.Milestone, mid)
    data = body.model_dump(exclude_unset=True)
    if "done" in data:
        row.done_on = (row.done_on or me.today) if data.pop("done") else None
    for k, v in data.items():
        if v is not None or k == "due":
            setattr(row, k, v)
    me.db.commit()
    return get_goal(me, id)


@router.delete("/{id}/milestones/{mid}")
def delete_milestone(me: Me, id: uuid.UUID, mid: uuid.UUID) -> dict[str, Any]:
    me.db.delete(me.owned(m.Milestone, mid))
    me.db.commit()
    return get_goal(me, id)
