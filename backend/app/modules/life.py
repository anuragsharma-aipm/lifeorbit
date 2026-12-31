"""My LifeOrbit: life areas, how satisfied the person is with each, and how that has changed."""

import uuid
from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import models as m
from ..core import i18n
from ..core.crud import out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from . import calc

router = APIRouter(prefix="/life", tags=["Life assessments"])
DimensionOut = out_schema(m.Dimension)


class DimensionIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field("", max_length=500)
    weight: int = Field(5, ge=0, le=10)
    desired: int | None = Field(None, ge=1, le=10)


class DimensionPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    description: str | None = Field(None, max_length=500)
    weight: int | None = Field(None, ge=0, le=10)
    desired: int | None = Field(None, ge=1, le=10)
    archived: bool | None = None


def dimension_name(locale: str, d: m.Dimension) -> str:
    return d.name or i18n.tr(locale, f"dimensions.{d.key}")


def rated(rows: list[Any]) -> list[calc.Rated]:
    return [calc.Rated(r.rating, r.desired, r.weight) for r in rows]


def record_assessment(me: Ctx, items: list[tuple[m.Dimension, str | None]], note: str | None) -> m.Assessment:
    """One assessment per day. Rating again on the same day updates it, so history stays readable."""
    row = me.db.scalar(select(m.Assessment).where(m.Assessment.user_id == me.user.id, m.Assessment.date == me.today))
    if row is None:
        row = m.Assessment(user_id=me.user.id, date=me.today)
        me.db.add(row)
        me.db.flush()
    row.note = note or row.note
    old = {r.dimension_id: r for r in me.all(m.AssessmentRating, m.AssessmentRating.assessment_id == row.id)}
    for d, reflection in items:
        r = old.get(d.id) or m.AssessmentRating(user_id=me.user.id, assessment_id=row.id, dimension_id=d.id)
        r.rating, r.desired, r.weight = d.rating, d.desired, d.weight
        r.reflection = reflection or r.reflection
        me.db.add(r)
    return row


def snapshot(me: Ctx, on: date) -> dict[uuid.UUID, m.AssessmentRating]:
    """The most recent rating of each life area on or before a date."""
    q = (
        select(m.AssessmentRating)
        .join(m.Assessment, m.Assessment.id == m.AssessmentRating.assessment_id)
        .where(m.Assessment.user_id == me.user.id, m.Assessment.date <= on)
        .order_by(m.Assessment.date)
    )
    return {r.dimension_id: r for r in me.db.scalars(q)}


@router.get("")
def orbit(me: Me) -> dict[str, Any]:
    dims = me.all(m.Dimension, m.Dimension.archived.is_(False), order=(m.Dimension.position, m.Dimension.created_at))
    assessments = me.all(m.Assessment, order=m.Assessment.date)
    compare = {}
    days = {"month": 30, "quarter": 91}
    points = {k: me.today - timedelta(days=v) for k, v in days.items()}
    if len(assessments) > 1:
        points["previous"] = assessments[-2].date
    for name, day in points.items():
        snap = snapshot(me, day)
        if snap:
            compare[name] = {"date": day, "ratings": {str(k): v.rating for k, v in snap.items()},
                             "index": calc.satisfaction_index(rated(list(snap.values())))}  # fmt: skip
    r = rated(dims)
    return {
        "dimensions": [DimensionOut.model_validate(d) for d in dims],
        "index": calc.satisfaction_index(r),
        "gap": calc.alignment_gap(r),
        "compare": compare,
        "last_assessed": assessments[-1].date if assessments else None,
    }


@router.get("/dimensions/archived", response_model=list[DimensionOut])
def archived(me: Me) -> Any:
    return me.all(m.Dimension, m.Dimension.archived.is_(True))


@router.post("/dimensions", response_model=DimensionOut, status_code=201)
def add_dimension(me: Me, body: DimensionIn) -> Any:
    active = me.all(m.Dimension, m.Dimension.archived.is_(False))
    if len(active) >= 20:
        raise ApiError(409, "too_many_dimensions", max=20)
    row = m.Dimension(user_id=me.user.id, position=max((d.position for d in active), default=0) + 1, **body.model_dump())
    me.db.add(row)
    me.db.commit()
    return row


@router.patch("/dimensions/{id}", response_model=DimensionOut)
def change_dimension(me: Me, id: uuid.UUID, body: DimensionPatch) -> Any:
    row = me.owned(m.Dimension, id)
    if body.archived and len(me.all(m.Dimension, m.Dimension.archived.is_(False))) <= 3:
        raise ApiError(409, "too_few_dimensions", min=3)
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None or k == "desired":
            setattr(row, k, v)
    me.db.commit()
    return row


@router.delete("/dimensions/{id}", status_code=204)
def delete_dimension(me: Me, id: uuid.UUID) -> None:
    """Permanent, including its ratings. Goals and habits stay, without a life area."""
    me.db.delete(me.owned(m.Dimension, id))
    me.db.commit()


class RatingIn(BaseModel):
    dimension_id: uuid.UUID
    rating: int = Field(ge=1, le=10)
    desired: int | None = Field(None, ge=1, le=10)
    weight: int | None = Field(None, ge=0, le=10)
    reflection: str | None = Field(None, max_length=4000)


class AssessmentIn(BaseModel):
    ratings: list[RatingIn] = Field(min_length=1, max_length=40)
    note: str | None = Field(None, max_length=4000)


@router.post("/assessments", status_code=201)
def assess(me: Me, body: AssessmentIn) -> dict[str, Any]:
    from ..core.safety import shows_distress

    items = []
    for r in body.ratings:
        d = me.owned(m.Dimension, r.dimension_id)
        d.rating = r.rating
        d.desired = r.desired if r.desired is not None else d.desired
        d.weight = r.weight if r.weight is not None else d.weight
        items.append((d, r.reflection))
    record_assessment(me, items, body.note)
    me.db.commit()
    text = " ".join([body.note or "", *(r.reflection or "" for r in body.ratings)])
    return {**orbit(me), "support": shows_distress(text)}


@router.get("/history")
def history(me: Me) -> dict[str, Any]:
    """Index and ratings after each assessment. Areas not re-rated keep their last known value."""
    rows = me.db.execute(
        select(m.Assessment.date, m.AssessmentRating)
        .join(m.AssessmentRating, m.AssessmentRating.assessment_id == m.Assessment.id)
        .where(m.Assessment.user_id == me.user.id)
        .order_by(m.Assessment.date)
    ).all()
    latest: dict[uuid.UUID, m.AssessmentRating] = {}
    points: dict[date, dict[str, Any]] = {}
    for day, r in rows:
        latest[r.dimension_id] = r
        values = rated(list(latest.values()))
        points[day] = {"date": day, "index": calc.satisfaction_index(values), "gap": calc.alignment_gap(values),
                       "ratings": {str(k): v.rating for k, v in latest.items()}}  # fmt: skip
    return {"points": list(points.values())}


@router.get("/dimensions/{id}")
def workspace(me: Me, id: uuid.UUID) -> dict[str, Any]:
    from .goals import goal_view
    from .habits import habit_view
    from .insights import suggestions

    d = me.owned(m.Dimension, id)
    rows = me.db.execute(
        select(m.Assessment.date, m.AssessmentRating)
        .join(m.AssessmentRating, m.AssessmentRating.assessment_id == m.Assessment.id)
        .where(m.AssessmentRating.dimension_id == d.id, m.Assessment.user_id == me.user.id)
        .order_by(m.Assessment.date)
    ).all()
    since = me.today - timedelta(days=90)
    acts = me.all(m.Activity, m.Activity.dimension_id == d.id, m.Activity.date >= since, order=m.Activity.date.desc())
    goals = me.all(m.Goal, m.Goal.dimension_id == d.id, order=m.Goal.created_at)
    return {
        "dimension": DimensionOut.model_validate(d),
        "history": [{"date": day, "rating": r.rating, "desired": r.desired, "reflection": r.reflection} for day, r in rows],
        "goals": [goal_view(me, g) for g in goals if g.status != "archived"],
        "habits": [habit_view(me, h) for h in me.all(m.Habit, m.Habit.dimension_id == d.id, m.Habit.archived.is_(False))],
        "minutes_90": sum(a.minutes for a in acts),
        "suggestions": [s for s in suggestions(me) if s.get("dimension_id") == str(d.id)],
    }
