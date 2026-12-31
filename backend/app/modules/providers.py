import uuid
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import models as m
from ..ai import gateway
from ..ai.adapters import PROVIDERS, ProviderError
from ..core.config import get_settings
from ..core.crud import out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from ..core.net import check_url

router = APIRouter(prefix="/ai", tags=["AI providers"])
Out = out_schema(m.AIProvider)


def view(p: m.AIProvider) -> dict[str, Any]:
    # The key itself is never returned, not even in part.
    return {**Out.model_validate(p).model_dump(), "has_key": bool(p.api_key), "local": gateway.is_local(p)}


class ProviderIn(BaseModel):
    type: str
    name: str = Field("", max_length=80)
    base_url: str = Field("", max_length=500)
    api_key: str | None = Field(None, max_length=2000)
    model: str = Field("", max_length=200)
    temperature: float | None = Field(None, ge=0, le=2)
    max_output_tokens: int = Field(4000, ge=256, le=64000)
    price_in: float | None = Field(None, ge=0, le=10000)
    price_out: float | None = Field(None, ge=0, le=10000)


class ProviderPatch(ProviderIn):
    type: str = ""


@router.get("/types")
def types(me: Me) -> list[dict[str, Any]]:
    return [{"type": k, "label": t.label, "base_url": t.base_url, "needs_key": t.needs_key, "url_editable": t.url_editable,
             "url_hint": t.url_hint, "example_model": t.example_model, "local": t.local, "key_url": t.key_url} for k, t in PROVIDERS.items()]  # fmt: skip


@router.get("/providers")
def list_providers(me: Me) -> list[dict[str, Any]]:
    return [view(p) for p in me.all(m.AIProvider, order=m.AIProvider.created_at)]


def _address(kind: str, url: str) -> str:
    t = PROVIDERS[kind]
    url = (url.strip() if t.url_editable else "") or t.base_url
    if not url:
        raise ApiError(422, "url_required")
    check_url(url, allow_private=get_settings().private_ai_allowed)
    return url.rstrip("/")


@router.post("/providers", status_code=201)
def add_provider(me: Me, body: ProviderIn) -> dict[str, Any]:
    if me.user.is_demo:
        raise ApiError(403, "not_in_demo")
    if body.type not in PROVIDERS:
        raise ApiError(422, "unknown_provider")
    t = PROVIDERS[body.type]
    if t.needs_key and not body.api_key:
        raise ApiError(422, "key_required")
    data = body.model_dump()
    data["base_url"] = _address(body.type, body.base_url)
    data["name"] = body.name.strip() or t.label
    row = m.AIProvider(user_id=me.user.id, **data)
    me.db.add(row)
    me.db.flush()
    s = gateway.ai_settings(me)
    if not s["default_provider"]:
        me.profile.ai = {**s, "default_provider": str(row.id)}
    me.audit("provider_added", name=row.name, host=row.base_url)
    me.db.commit()
    return view(row)


@router.patch("/providers/{id}")
def change_provider(me: Me, id: uuid.UUID, body: ProviderPatch) -> dict[str, Any]:
    row = me.owned(m.AIProvider, id)
    data = body.model_dump(exclude_unset=True, exclude={"type"})
    if "base_url" in data:
        data["base_url"] = _address(row.type, data["base_url"])
        if data["base_url"] != row.base_url and not data.get("api_key"):
            # Otherwise a stored key could be sent to an address it was never meant for.
            row.api_key = None
    if not data.get("api_key"):
        data.pop("api_key", None)
    for k, v in data.items():
        setattr(row, k, v)
    me.audit("provider_changed", name=row.name)
    me.db.commit()
    return view(row)


@router.delete("/providers/{id}", status_code=204)
def remove_provider(me: Me, id: uuid.UUID) -> None:
    row = me.owned(m.AIProvider, id)
    s = gateway.ai_settings(me)
    gone = str(row.id)
    s["routes"] = {k: v for k, v in s["routes"].items() if v.get("provider_id") != gone}
    for key in ("default_provider", "fallback_provider"):
        if s[key] == gone:
            s[key] = None
    me.profile.ai = s
    me.audit("provider_removed", name=row.name)
    me.db.delete(row)
    me.db.commit()


@router.get("/providers/{id}/models")
def list_models(me: Me, id: uuid.UUID) -> list[dict[str, Any]]:
    row = me.owned(m.AIProvider, id)
    try:
        found = PROVIDERS[row.type].adapter.models(gateway.connection(row))
    except ProviderError as e:
        raise ApiError(502, e.code, detail=e.detail) from e
    return [vars(x) for x in found if x.id][:500]


@router.post("/providers/{id}/test")
def test_provider(me: Me, id: uuid.UUID) -> dict[str, Any]:
    """Sends one short sentence with no personal data, and records what the provider says about the model."""
    row = me.owned(m.AIProvider, id)
    if not row.model:
        raise ApiError(409, "ai_model_needed", provider=row.name)
    adapter = PROVIDERS[row.type].adapter
    try:
        conn = gateway.connection(row)
        reply = adapter.chat(conn, "You are testing a connection.", [{"role": "user", "content": "Reply with the single word: ready"}])
        row.last_test = {"ok": True, "at": m.now().isoformat(), "model": reply.model, "tokens": reply.tokens_in + reply.tokens_out}
    except ProviderError as e:
        row.last_test = {"ok": False, "at": m.now().isoformat(), "code": e.code, "detail": e.detail}
        me.db.commit()
        return view(row)
    caps: dict[str, Any] = {"local": gateway.is_local(row)}
    try:
        info = next((x for x in adapter.models(conn) if x.id == row.model), None)
        if info:
            caps |= {**info.capabilities, "context": info.context}
            if row.price_in is None and info.price_in is not None:
                row.price_in, row.price_out = info.price_in, info.price_out
    except ProviderError:
        pass
    row.capabilities = caps
    me.db.commit()
    return view(row)


class AISettings(BaseModel):
    default_provider: str | None = None
    fallback_provider: str | None = None
    routes: dict[str, dict[str, str]] = {}
    local_only: bool = False
    journal_external: bool = False
    daily_limit: float | None = Field(None, ge=0)
    monthly_limit: float | None = Field(None, ge=0)


def _known(me: Ctx, id_: str | None) -> str | None:
    return str(me.owned(m.AIProvider, id_).id) if id_ else None


@router.get("/settings")
def get_ai_settings(me: Me) -> dict[str, Any]:
    return {**gateway.ai_settings(me), "purposes": gateway.PURPOSES, "usage": gateway.usage_summary(me),
            "configured": gateway.choose(me, "agents") is not None}  # fmt: skip


@router.put("/settings")
def put_ai_settings(me: Me, body: AISettings) -> dict[str, Any]:
    routes = {}
    for purpose, r in body.routes.items():
        if purpose not in gateway.PURPOSES:
            raise ApiError(422, "unknown_field", field=purpose)
        if r.get("provider_id"):
            routes[purpose] = {"provider_id": _known(me, r["provider_id"]), "model": str(r.get("model", ""))[:200]}
    old = gateway.ai_settings(me)
    new = {**body.model_dump(), "routes": routes, "default_provider": _known(me, body.default_provider),
           "fallback_provider": _known(me, body.fallback_provider)}  # fmt: skip
    for flag in ("local_only", "journal_external", "fallback_provider"):
        if old[flag] != new[flag]:
            me.audit("ai_consent_changed", setting=flag, value=bool(new[flag]))
    me.profile.ai = new
    me.db.commit()
    return get_ai_settings(me)


@router.get("/usage")
def usage(me: Me) -> list[dict[str, Any]]:
    rows = me.db.execute(
        select(m.AIUsage, m.Agent.name).outerjoin(m.Agent, m.Agent.id == m.AIUsage.agent_id)
        .where(m.AIUsage.user_id == me.user.id).order_by(m.AIUsage.created_at.desc()).limit(200)
    )  # fmt: skip
    return [{"at": u.created_at, "provider": u.provider_name, "destination": u.destination, "local": u.local, "model": u.model,
             "purpose": u.purpose, "agent": a, "categories": u.categories, "tokens_in": u.tokens_in, "tokens_out": u.tokens_out,
             "cost": u.cost, "ok": u.ok} for u, a in rows]  # fmt: skip
