import json
import re
import uuid
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import distinct_on

from .. import models as m
from ..ai import gateway
from ..ai.adapters import ProviderError
from ..core.crud import out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from . import agent_runner as runner
from .profile import valid_timezone

router = APIRouter(prefix="/agents", tags=["AI agents"])
Out = out_schema(m.Agent)
RunOut = out_schema(m.AgentRun)
AVATARS = ["orbit", "chip", "bolt", "heart", "flame", "mountain", "home", "book", "compass", "coins", "star", "leaf"]
FORMAT = "lifeorbit.agent/v1"


class Schedule(BaseModel):
    type: Literal["manual", "daily", "weekly", "monthly"] = "manual"
    time: str = Field("07:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    days: list[int] = Field(default=[0], max_length=7)
    day: int = Field(1, ge=1, le=28)

    @field_validator("days")
    @classmethod
    def real_days(cls, v: list[int]) -> list[int]:
        if not v or not set(v) <= set(range(7)):
            raise ValueError("invalid_day")
        return sorted(set(v))


class AgentIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    avatar: str = "star"
    template: str | None = Field(None, max_length=30)
    purpose: str = Field("", max_length=500)
    personality: str = Field("", max_length=300)
    instructions: str = Field("", max_length=8000)
    knowledge: str | None = Field(None, max_length=20000)
    provider_id: uuid.UUID | None = None
    model: str = Field("", max_length=200)
    use_ai: bool = True
    scopes: list[str] = []
    feed_ids: list[str] = Field(default=[], max_length=50)
    keywords: list[str] = Field(default=[], max_length=30)
    schedule: Schedule = Schedule()
    timezone: str = ""
    output_format: Literal["briefing", "bullets", "detailed", "reflection"] = "briefing"
    max_words: int = Field(300, ge=50, le=2000)
    notify_app: bool = True
    notify_email: bool = False
    memory: bool = False
    may_propose: bool = False
    monthly_cost_limit: float | None = Field(None, ge=0)

    @field_validator("scopes")
    @classmethod
    def known_scopes(cls, v: list[str]) -> list[str]:
        return [s for s in runner.READERS if s in v]

    @field_validator("avatar")
    @classmethod
    def known_avatar(cls, v: str) -> str:
        return v if v in AVATARS else "star"

    @field_validator("keywords")
    @classmethod
    def tidy(cls, v: list[str]) -> list[str]:
        return [k.strip()[:60] for k in v if k.strip()]


@lru_cache
def templates() -> dict[str, dict[str, Any]]:
    folder = Path(__file__).parent.parent / "agent_templates"
    order = ["orbit", "optimus", "energy", "vital", "momentum", "ascend", "harmony", "wisdom", "compass", "prosper"]
    rows = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(folder.glob("*.json"))}
    return {k: rows[k] for k in [*order, *(k for k in rows if k not in order)] if k in rows}


def from_template(key: str, locale: str) -> dict[str, Any]:
    t = templates()[key]
    text = t["text"].get(locale) or t["text"]["en-GB"]
    return {**{k: t[k] for k in ("avatar", "scopes", "keywords", "schedule", "output_format", "max_words", "may_propose", "memory")}, **text, "template": key}


def view(me: Ctx, a: m.Agent, last: m.AgentRun | None = None) -> dict[str, Any]:
    choice = gateway.choose(me, "agents", a) if a.use_ai else None
    cost = gateway.spent(me, gateway.month_start(me), a)
    return {**Out.model_validate(a).model_dump(), "engine": {"provider": choice.provider.name, "model": choice.model,
            "local": gateway.is_local(choice.provider)} if choice else None, "cost_this_month": cost,
            "restricted": [s for s in runner.READERS if s not in a.scopes],
            "last_run": {"at": last.finished_at, "status": last.status, "trigger": last.trigger, "output": (last.output or "")[:400]} if last else None}  # fmt: skip


@router.get("")
def list_agents(me: Me) -> dict[str, Any]:
    rows = me.all(m.Agent, order=m.Agent.created_at)
    latest = {}
    newest = select(m.AgentRun).where(m.AgentRun.user_id == me.user.id).order_by(m.AgentRun.agent_id, m.AgentRun.created_at.desc())
    for r in me.db.scalars(newest.ext(distinct_on(m.AgentRun.agent_id))):
        latest[r.agent_id] = r
    return {"agents": [view(me, a, latest.get(a.id)) for a in rows],
            "templates": [from_template(k, me.locale) for k in templates()],
            "scopes": list(runner.READERS), "avatars": AVATARS}  # fmt: skip


def _save(me: Ctx, row: m.Agent, body: AgentIn) -> None:
    data = body.model_dump()
    if body.provider_id:
        me.owned(m.AIProvider, body.provider_id)
    for f in body.feed_ids:
        me.owned(m.Subscription, f)
    if body.notify_email and me.user.is_demo:
        raise ApiError(403, "not_in_demo")
    data["timezone"] = valid_timezone(body.timezone) if body.timezone else me.profile.timezone
    for k, v in data.items():
        setattr(row, k, v)
    row.next_run_at = runner.next_run(row.schedule, row.timezone, m.now()) if row.status == "active" else None


@router.post("", status_code=201)
def create_agent(me: Me, body: AgentIn) -> dict[str, Any]:
    row = m.Agent(user_id=me.user.id, status="draft")
    _save(me, row, body)
    me.db.add(row)
    me.db.flush()
    me.audit("agent_created", name=row.name, scopes=row.scopes)
    me.db.commit()
    return view(me, row)


@router.get("/{id}")
def get_agent(me: Me, id: uuid.UUID) -> dict[str, Any]:
    a = me.owned(m.Agent, id)
    runs = me.all(m.AgentRun, m.AgentRun.agent_id == a.id, order=m.AgentRun.created_at.desc(), limit=30)
    mem = me.all(m.AgentMemory, m.AgentMemory.agent_id == a.id, order=m.AgentMemory.created_at)
    return {**view(me, a, runs[0] if runs else None), "runs": [RunOut.model_validate(r) for r in runs],
            "memories": [{"id": x.id, "content": x.content, "created_at": x.created_at} for x in mem]}  # fmt: skip


@router.put("/{id}")
def update_agent(me: Me, id: uuid.UUID, body: AgentIn) -> dict[str, Any]:
    a = me.owned(m.Agent, id)
    added = set(body.scopes) - set(a.scopes)
    if added and a.tested_at:
        # New access means a new test before it may run by itself again.
        a.tested_at = None
        a.status = "draft"
    _save(me, a, body)
    me.audit("agent_changed", name=a.name, scopes=a.scopes)
    me.db.commit()
    return view(me, a)


class ScopesIn(BaseModel):
    scopes: list[str]


@router.post("/{id}/revoke")
def revoke(me: Me, id: uuid.UUID, body: ScopesIn) -> dict[str, Any]:
    """Takes permissions away. It cannot add any."""
    a = me.owned(m.Agent, id)
    a.scopes = [s for s in a.scopes if s not in body.scopes]
    me.audit("agent_access_revoked", name=a.name, scopes=body.scopes)
    me.db.commit()
    return view(me, a)


@router.post("/{id}/activate")
def activate(me: Me, id: uuid.UUID) -> dict[str, Any]:
    a = me.owned(m.Agent, id)
    if a.tested_at is None:
        raise ApiError(409, "agent_needs_test")
    a.status = "active"
    a.next_run_at = runner.next_run(a.schedule, a.timezone, m.now())
    me.audit("agent_activated", name=a.name)
    me.db.commit()
    return view(me, a)


@router.post("/{id}/pause")
def pause(me: Me, id: uuid.UUID) -> dict[str, Any]:
    a = me.owned(m.Agent, id)
    a.status, a.next_run_at = "paused", None
    me.audit("agent_paused", name=a.name)
    me.db.commit()
    return view(me, a)


@router.delete("/{id}", status_code=204)
def delete_agent(me: Me, id: uuid.UUID) -> None:
    a = me.owned(m.Agent, id)
    me.audit("agent_deleted", name=a.name)
    me.db.delete(a)
    me.db.commit()


@router.post("/{id}/run", status_code=202)
def run_now(me: Me, id: uuid.UUID, test: bool = False) -> dict[str, Any]:
    from ..scheduling import enqueue

    a = me.owned(m.Agent, id)
    waiting = me.all(m.AgentRun, m.AgentRun.agent_id == a.id, m.AgentRun.status.in_(("queued", "running")))
    if waiting:
        return {"run_id": waiting[0].id}
    recent = me.db.scalar(select(func.count()).select_from(m.AgentRun).where(
        m.AgentRun.user_id == me.user.id, m.AgentRun.trigger != "schedule",
        m.AgentRun.created_at > func.now() - func.make_interval(0, 0, 0, 0, 1)))  # fmt: skip
    if (recent or 0) >= 60:
        raise ApiError(429, "too_many_attempts", minutes=60)
    run = m.AgentRun(user_id=me.user.id, agent_id=a.id, trigger="test" if test else "manual")
    me.db.add(run)
    me.db.flush()
    enqueue(me.db, "agent_run", {"run_id": str(run.id)}, dedupe=f"run:{run.id}")
    me.db.commit()
    return {"run_id": run.id}


@router.get("/runs/{run_id}", response_model=RunOut)
def get_run(me: Me, run_id: uuid.UUID) -> Any:
    return me.owned(m.AgentRun, run_id)


class ProposalDecision(BaseModel):
    index: int = Field(ge=0, le=10)
    accept: bool


@router.post("/runs/{run_id}/proposals", response_model=RunOut)
def decide_proposal(me: Me, run_id: uuid.UUID, body: ProposalDecision) -> Any:
    """The only way anything an agent suggests becomes part of the person's plan."""
    run = me.owned(m.AgentRun, run_id)
    items = [dict(p) for p in run.proposals or []]
    if body.index >= len(items) or items[body.index]["state"] != "pending":
        raise ApiError(409, "already_decided")
    p = items[body.index]
    p["state"] = "accepted" if body.accept else "declined"
    if body.accept:
        me.db.add(m.Task(user_id=me.user.id, title=p["title"], date=max(date.fromisoformat(p["date"]), me.today), source="agent"))
    run.proposals = items
    me.db.commit()
    return run


class MemoryIn(BaseModel):
    content: str = Field(min_length=1, max_length=300)


@router.patch("/memories/{mid}")
def edit_memory(me: Me, mid: uuid.UUID, body: MemoryIn) -> dict[str, Any]:
    row = me.owned(m.AgentMemory, mid)
    row.content = body.content
    me.db.commit()
    return {"id": row.id, "content": row.content}


@router.delete("/memories/{mid}", status_code=204)
def delete_memory(me: Me, mid: uuid.UUID) -> None:
    me.db.delete(me.owned(m.AgentMemory, mid))
    me.db.commit()


# ---------------------------------------------------------------- estimate, builder, sharing


@router.post("/estimate")
def estimate(me: Me, body: AgentIn) -> dict[str, Any]:
    """Measures the prompt this agent would send today. Hindi needs about twice as many tokens per letter."""
    probe = m.Agent(id=uuid.uuid4(), user_id=me.user.id)
    for k, v in body.model_dump().items():
        setattr(probe, k, v)
    choice = gateway.choose(me, "agents", probe) if body.use_ai else None
    if choice is None:
        return {"engine": None, "tokens_in": 0, "tokens_out": 0, "per_run": 0.0, "per_month": 0.0}
    text = runner.system_prompt(me, probe) + runner.user_prompt(me, probe, runner.gather(me, probe), []) + gateway.BASE_RULES
    wide = sum(1 for c in text if ord(c) > 0x7F)
    tin = round((len(text) - wide) / 3.6 + wide / 1.6)
    tout = round(body.max_words * (4 if me.locale == "hi-IN" else 1.6)) + 400
    per_run = gateway.estimate(choice.provider, tin, tout)
    runs = {"manual": 4, "daily": 30, "weekly": 4.3 * len(body.schedule.days), "monthly": 1}[body.schedule.type]
    return {"engine": {"provider": choice.provider.name, "model": choice.model, "local": gateway.is_local(choice.provider)},
            "tokens_in": tin, "tokens_out": tout, "per_run": per_run, "per_month": None if per_run is None else round(per_run * runs, 4)}  # fmt: skip


class Describe(BaseModel):
    text: str = Field(min_length=5, max_length=2000)
    ai: bool = True


class Draft(BaseModel):
    name: str = Field(max_length=80)
    purpose: str = Field(max_length=500)
    personality: str = Field("", max_length=300)
    instructions: str = Field(max_length=8000)
    avatar: str = "star"
    scopes: list[str] = []
    keywords: list[str] = []
    schedule: Schedule = Schedule()
    output_format: Literal["briefing", "bullets", "detailed", "reflection"] = "briefing"
    max_words: int = Field(300, ge=50, le=2000)
    may_propose: bool = False


HINTS: dict[str, str] = {
    "news": r"news|monitor|announce|development|headline|industry|trend|publish|ख़बर|खबर|समाचार|khabar",
    "goals": r"\bgoals?\b|target|career|लक्ष्य|करियर|lakshya",
    "habits": r"habit|routine|disciplin|consisten|आदत|अनुशासन|दिनचर्या|aadat",
    "tasks": r"task|to-?do|priorit|commitment|plan my|काम|प्राथमिकता|kaam",
    "events": r"calendar|meeting|appointment|birthday|anniversar|event|schedule for|कैलेंडर|जन्मदिन|बैठक",
    "checkins": r"mood|energy|feel|stress|मन|मूड|ऊर्जा|तनाव",
    "sleep": r"sleep|नींद|neend",
    "activity": r"exercise|walk|run\b|steps|fitness|gym|workout|व्यायाम|कसरत|टहल|चलना",
    "learning": r"learn|course|stud(y|ies)|read|book|exam|quiz|certif|सीख|पढ़|किताब|परीक्षा|padh",
    "finance": r"money|budget|spend|expense|saving|financ|पैसे|पैसा|बजट|ख़र्च|खर्च|बचत|paisa|kharch",
    "orbit": r"balance|life area|wheel|values|purpose|संतुलन|मूल्य|उद्देश्य",
    "weather": r"weather|rain|forecast|मौसम|बारिश|mausam",
    "agent_updates": r"other agents|all my agents|consolidat|chief of staff|दूसरे एजेंट",
    # The journal is never picked from a description. The person has to add it themselves.
}
DAYS = [r"monday|सोमवार", r"tuesday|मंगलवार", r"wednesday|बुधवार", r"thursday|गुरुवार", r"friday|शुक्रवार", r"saturday|शनिवार", r"sunday|रविवार|इतवार"]


def draft_by_rules(text: str) -> Draft:
    low = text.lower()
    scopes = [s for s, rx in HINTS.items() if re.search(rx, low)]
    days = [i for i, rx in enumerate(DAYS) if re.search(rx, low)]
    clock = re.search(r"\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b", low) or re.search(r"\b([01]?\d|2[0-3]):([0-5]\d)()\b", low)
    when = "18:30" if re.search(r"evening|night|शाम|रात|shaam", low) else "07:00"
    if clock:
        hour = int(clock.group(1)) % 12 + (12 if clock.group(3) == "pm" else 0) if clock.group(3) else int(clock.group(1))
        when = f"{hour:02d}:{int(clock.group(2) or 0):02d}"
    if days:
        sched = Schedule(type="weekly", days=days, time=when)
    elif re.search(r"month|महीन|हर माह", low):
        sched = Schedule(type="monthly", time=when)
    elif re.search(r"week|हफ़्त|हफ्त|सप्ताह|hafte", low):
        sched = Schedule(type="weekly", days=[6], time=when)
    elif re.search(r"daily|every (day|morning|evening|night)|each (day|morning)|रोज़|रोज|हर (दिन|सुबह|शाम)|roz", low):
        sched = Schedule(type="daily", time=when)
    else:
        sched = Schedule()
    subject = re.search(r"(?:monitors?|tracks?|follows?|watch(?:es)?|about|on) (?:global |the |latest |major |important )*([\w &-]{1,39}?)(?: developments?| news| industry| announcements?| trends?|[,.]|$)", text, re.I)
    keywords = [subject.group(1).strip()] if subject and "news" in scopes and not re.match(r"my\b", subject.group(1), re.I) else []
    if keywords and keywords[0].lower() in ("ai", "artificial intelligence"):
        keywords = ["AI", "artificial intelligence"]
    minutes = re.search(r"(\d+|five|ten|two|three)[- ]minute", low)
    n = {"two": 2, "three": 3, "five": 5, "ten": 10}.get(minutes.group(1), 0) or int(minutes.group(1)) if minutes else 0
    words = max(80, min(1000, n * 130)) if n else 300
    name = (keywords[0].title() if keywords and len(keywords[0]) > 3 else keywords[0] if keywords else "")[:60]
    return Draft(name=name, purpose=text[:500], instructions=text, scopes=scopes, keywords=keywords, schedule=sched, max_words=words,
                 avatar="chip" if "news" in scopes else "leaf" if set(scopes) & {"sleep", "activity", "checkins"} else "star",
                 may_propose="tasks" in scopes)  # fmt: skip


@router.post("/draft")
def draft(me: Me, body: Describe) -> dict[str, Any]:
    """Turns a description into a proposal. Nothing is created until the person saves it."""
    if body.ai and gateway.choose(me, "builder"):
        system = f"""Turn the person's description into the configuration of a LifeOrbit agent.
Scopes it may read (choose the fewest that work): {", ".join(s for s in runner.READERS if s != "journal")}.
"news" reads feeds the person subscribes to. Agents cannot browse the web, send messages or act.
Avatars: {", ".join(AVATARS)}. Weekdays are numbered from 0 for Monday. Write name, purpose, personality and instructions in the person's language."""
        try:
            d = gateway.complete_json(me, "builder", system, [{"role": "user", "content": body.text}], ["description"], Draft)
            d.scopes = [s for s in d.scopes if s != "journal"]
            return {"method": "ai", "draft": AgentIn(**d.model_dump())}
        except ProviderError as e:
            raise ApiError(502, e.code, detail=e.detail) from e
    d = draft_by_rules(body.text)
    from ..core.i18n import tr

    d.name = d.name or tr(me.locale, "agent.default_name")
    return {"method": "rules", "draft": AgentIn(**d.model_dump())}


@router.get("/{id}/export")
def export_agent(me: Me, id: uuid.UUID) -> dict[str, Any]:
    """A file that is safe to share: no provider, keys, notes, feeds, memories or history."""
    a = me.owned(m.Agent, id)
    keep = ("avatar", "scopes", "keywords", "schedule", "output_format", "max_words", "may_propose", "memory")
    text = {k: getattr(a, k) for k in ("name", "purpose", "personality", "instructions")}
    key = re.sub(r"[^a-z0-9]+", "-", a.name.lower()).strip("-") or "agent"
    return {"format": FORMAT, "key": key, **{k: getattr(a, k) for k in keep}, "text": {me.locale: text}}


@router.post("/import", status_code=201)
def import_agent(me: Me, body: dict[str, Any]) -> dict[str, Any]:
    if body.get("format") != FORMAT or not isinstance(body.get("text"), dict) or not body["text"]:
        raise ApiError(422, "not_an_agent_file")
    text = body["text"].get(me.locale) or next(iter(body["text"].values()))
    if not isinstance(text, dict):
        raise ApiError(422, "not_an_agent_file")
    data = {k: body[k] for k in ("avatar", "scopes", "keywords", "schedule", "output_format", "max_words", "may_propose", "memory") if k in body}
    # A shared file may ask for the journal, but only the person can grant that.
    data["scopes"] = [s for s in data.get("scopes", []) if s != "journal"]
    agent = AgentIn(**data, **{k: text.get(k, "") for k in ("name", "purpose", "personality", "instructions")})
    return create_agent(me, agent)
