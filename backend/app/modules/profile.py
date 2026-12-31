from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from .. import models as m
from ..core import i18n
from ..core.deps import Me
from ..core.errors import ApiError
from .dashboards import apply_template

router = APIRouter(prefix="/profile", tags=["Preferences"])


def valid_locale(v: str) -> str:
    return v if v in i18n.available() else i18n.DEFAULT


def valid_timezone(v: str) -> str:
    try:
        ZoneInfo(v)
        return v
    except Exception:
        return "UTC"


class ProfilePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    preferred_name: str | None = Field(None, max_length=80)
    locale: str | None = None
    timezone: str | None = None
    country: str | None = Field(None, max_length=2)
    currency: str | None = Field(None, pattern="^[A-Z]{3}$")
    theme: str | None = Field(None, pattern="^(system|light|dark)$")
    text_size: str | None = Field(None, pattern="^(normal|large)$")
    reduced_motion: bool | None = None
    detail_level: str | None = Field(None, pattern="^(calm|full)$")
    coaching_style: str | None = Field(None, pattern="^(gentle|direct|curious|structured)$")
    weekly_hours: float | None = Field(None, ge=0, le=112)
    water_goal_ml: int | None = Field(None, ge=250, le=8000)
    about: dict[str, str | list[str]] | None = None
    balance_note: str | None = Field(None, max_length=2000)
    notify: dict[str, bool] | None = None
    reviews: dict[str, bool] | None = None
    retention: dict[str, int] | None = None
    backup: dict[str, bool | int] | None = None


def view(me: Me) -> dict[str, Any]:
    p = me.profile
    data = {c: getattr(p, c) for c in ProfilePatch.model_fields}
    return {**data, "location": p.location, "onboarded": p.onboarded_at is not None, "today": me.today,
            "user": {"id": me.user.id, "email": "" if me.user.is_demo else me.user.email, "role": me.user.role,
                     "is_demo": me.user.is_demo, "totp_enabled": me.user.totp_enabled}}  # fmt: skip


@router.get("")
def get_profile(me: Me) -> dict[str, Any]:
    return view(me)


@router.patch("")
def update_profile(me: Me, body: ProfilePatch) -> dict[str, Any]:
    data = body.model_dump(exclude_unset=True)
    if "locale" in data and valid_locale(data["locale"]) != data["locale"]:
        raise ApiError(422, "unknown_language")
    if "timezone" in data and valid_timezone(data["timezone"]) != data["timezone"]:
        raise ApiError(422, "unknown_timezone")
    if data.get("about") and len(str(data["about"])) > 20000:
        raise ApiError(422, "too_long")
    for k, v in data.items():
        if v is None and k not in ("weekly_hours", "balance_note", "about"):
            continue
        old = getattr(me.profile, k)
        setattr(me.profile, k, {**old, **v} if isinstance(v, dict) and isinstance(old, dict) else v)
    me.db.commit()
    return view(me)


class Rating(BaseModel):
    dimension_id: str
    rating: int | None = Field(None, ge=1, le=10)
    desired: int | None = Field(None, ge=1, le=10)
    weight: int = Field(5, ge=0, le=10)


class Onboarding(BaseModel):
    mode: str = Field(pattern="^(quick|guided|advanced)$")
    changes: list[str] = Field(default=[], max_length=11)
    ratings: list[Rating] = Field(default=[], max_length=40)
    template: str = "balanced"


@router.post("/onboarding")
def finish_onboarding(me: Me, body: Onboarding) -> dict[str, Any]:
    """Everything chosen here can be changed later on its own screen."""
    from .life import record_assessment

    about = dict(me.profile.about or {})
    about["changes"] = body.changes
    me.profile.about = about
    if body.ratings:
        rated = []
        for r in body.ratings:
            dim = me.owned(m.Dimension, r.dimension_id)
            dim.weight, dim.desired = r.weight, r.desired or dim.desired
            if r.rating:
                dim.rating = r.rating
                rated.append((dim, None))
        if rated:
            record_assessment(me, rated, None)
    apply_template(me, body.template)
    me.profile.onboarded_at = me.profile.onboarded_at or m.now()
    me.db.commit()
    return view(me)
