import uuid
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import update

from .. import models as m
from ..core.crud import out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError

router = APIRouter(prefix="/dashboards", tags=["Command centre"])

# Width in quarters of a row. Every widget can be resized by the user.
DEFAULT_SIZE = {
    "greeting": 4, "priorities": 2, "orbit": 2, "actions": 2, "goals": 2, "week": 2, "habits": 2, "consistency": 2,
    "activity": 2, "sleep": 2, "mood": 2, "hydration": 1, "weather": 1, "calendar": 2, "family": 2, "finance": 2,
    "learning": 1, "reading": 2, "journal": 1, "milestones": 2, "countdown": 1, "agents": 2, "news": 2,
    "reflection": 1, "gratitude": 1, "next": 2,
}  # fmt: skip

TEMPLATES = {
    "balanced": ["greeting", "next", "priorities", "orbit", "habits", "mood", "calendar", "reflection", "hydration"],
    "executive": ["greeting", "agents", "priorities", "calendar", "goals", "week", "news", "milestones", "family"],
    "student": ["greeting", "priorities", "learning", "reading", "calendar", "habits", "sleep", "finance", "countdown"],
    "entrepreneur": ["greeting", "next", "priorities", "goals", "finance", "week", "agents", "news", "mood"],
    "health": ["greeting", "habits", "activity", "sleep", "mood", "hydration", "weather", "consistency", "next"],
    "family": ["greeting", "family", "calendar", "actions", "countdown", "gratitude", "mood", "finance"],
    "growth": ["greeting", "next", "orbit", "goals", "habits", "learning", "journal", "reading", "reflection"],
    "retirement": ["greeting", "actions", "activity", "family", "calendar", "weather", "gratitude", "reading"],
    "minimalist": ["greeting", "priorities", "next"],
    "custom": ["greeting"],
}
Out = out_schema(m.Dashboard)


class Widget(BaseModel):
    type: str
    size: int = Field(2, ge=1, le=4)
    hidden: bool = False


class DashboardIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    widgets: list[Widget] = Field(max_length=40)


def template_widgets(key: str) -> list[dict[str, Any]]:
    return [{"type": w, "size": DEFAULT_SIZE[w], "hidden": False} for w in TEMPLATES[key]]


def apply_template(me: Ctx, key: str) -> m.Dashboard:
    if key not in TEMPLATES:
        raise ApiError(422, "unknown_template")
    row = m.Dashboard(user_id=me.user.id, name="", template=key, widgets=template_widgets(key))
    me.db.add(row)
    me.db.flush()
    activate(me, row)
    return row


def activate(me: Ctx, row: m.Dashboard) -> None:
    me.db.execute(update(m.Dashboard).where(m.Dashboard.user_id == me.user.id).values(active=False))
    row.active = True


def check(widgets: list[Widget]) -> list[dict[str, Any]]:
    kinds = [w.type for w in widgets]
    if len(set(kinds)) != len(kinds) or not set(kinds) <= set(DEFAULT_SIZE):
        raise ApiError(422, "unknown_widget")
    return [w.model_dump() for w in widgets]


@router.get("")
def list_dashboards(me: Me) -> dict[str, Any]:
    rows = me.all(m.Dashboard, order=m.Dashboard.created_at)
    if not any(r.active for r in rows):
        rows.append(apply_template(me, "balanced"))
        me.db.commit()
    return {"dashboards": [Out.model_validate(r) for r in rows], "widgets": DEFAULT_SIZE,
            "templates": {k: template_widgets(k) for k in TEMPLATES}}  # fmt: skip


@router.post("/from-template/{key}", response_model=Out, status_code=201)
def from_template(me: Me, key: str) -> Any:
    row = apply_template(me, key)
    me.db.commit()
    return row


@router.put("/{id}", response_model=Out)
def save(me: Me, id: uuid.UUID, body: DashboardIn) -> Any:
    row = me.owned(m.Dashboard, id)
    row.name, row.widgets = body.name, check(body.widgets)
    me.db.commit()
    return row


@router.post("/{id}/activate", response_model=Out)
def set_active(me: Me, id: uuid.UUID) -> Any:
    row = me.owned(m.Dashboard, id)
    activate(me, row)
    me.db.commit()
    return row


@router.delete("/{id}", status_code=204)
def delete(me: Me, id: uuid.UUID) -> None:
    me.db.delete(me.owned(m.Dashboard, id))
    me.db.commit()
