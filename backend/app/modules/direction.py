"""Find My Direction: a conversation that ends in goals the person chooses.

Without AI it asks seven fixed questions and arranges the person's own words into a hierarchy. With AI it asks one
adaptive question at a time and drafts a fuller plan. In both cases nothing is created until the person approves it.
"""

import re
import uuid
from datetime import date, timedelta
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator

from .. import models as m
from ..ai import gateway
from ..ai.adapters import ProviderError
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from ..core.safety import shows_distress
from .goals import GoalIn
from .habits import HabitIn
from .life import dimension_name

router = APIRouter(prefix="/direction", tags=["Goal discovery"])

QUESTIONS = ["energy", "drain", "regret", "five_years", "responsibilities", "ninety_days", "this_week"]


class PlanGoal(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    level: Literal["purpose", "vision", "annual", "quarterly", "monthly", "weekly"]
    motivation: str = Field("", max_length=2000)
    dimension: str = Field("", max_length=80, description="Name of one of the listed life areas")
    kind: Literal["numeric", "binary", "milestone", "maintenance", "direction"] = "binary"
    baseline: float | None = None
    target: float | None = None
    unit: str = Field("", max_length=30)
    measurement: str = Field("", max_length=1000)
    target_date: date | None = None
    resources: str = Field("", max_length=1000)
    weekly_hours: float | None = Field(None, ge=0, le=80)
    obstacles: str = Field("", max_length=1000)
    minimum_action: str = Field("", max_length=500)
    review_frequency: Literal["daily", "weekly", "monthly", "quarterly"] = "weekly"
    recovery_plan: str = Field("", max_length=1000)
    milestones: list[str] = Field(default=[], max_length=8)
    depends_on: list[str] = Field(default=[], max_length=5, description="Titles of other goals in this plan")


class PlanHabit(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    cue: str = Field("", max_length=200, description="After or when something that already happens")
    minimum: str = Field("", max_length=200, description="A version that takes under two minutes")
    dimension: str = Field("", max_length=80)
    days: list[int] = [0, 1, 2, 3, 4, 5, 6]

    @field_validator("days")
    @classmethod
    def ok(cls, v: list[int]) -> list[int]:
        return sorted({d for d in v if 0 <= d <= 6}) or list(range(7))


class Plan(BaseModel):
    goals: list[PlanGoal] = Field(min_length=1, max_length=10)
    habits: list[PlanHabit] = Field(default=[], max_length=4)
    note: str = Field("", max_length=1500, description="Tensions between goals or a workload that looks unrealistic")


def view(s: m.DiscoverySession, support: bool = False) -> dict[str, Any]:
    answered = sum(1 for x in s.messages if x["role"] == "user")
    return {"id": s.id, "mode": s.mode, "status": s.status, "messages": s.messages, "answered": answered, "total": len(QUESTIONS),
            "ready": answered >= (2 if s.mode == "ai" else len(QUESTIONS)), "plan": s.plan, "support": support}  # fmt: skip


@router.get("")
def latest(me: Me) -> dict[str, Any] | None:
    rows = me.all(m.DiscoverySession, m.DiscoverySession.status == "open", order=m.DiscoverySession.created_at.desc(), limit=1)
    return view(rows[0]) if rows else None


class Start(BaseModel):
    ai: bool = False


def _guide(me: Ctx) -> str:
    dims = ", ".join(dimension_name(me.locale, d) for d in me.all(m.Dimension, m.Dimension.archived.is_(False), order=m.Dimension.position))
    about = {k: v for k, v in (me.profile.about or {}).items() if v}
    return f"""You guide a conversation called Find My Direction for someone who may not know what they want.
Today is {me.today}. Preferred name: {me.profile.preferred_name or "not given"}. Coaching style: {me.profile.coaching_style}. Hours free each week: {me.profile.weekly_hours or "not given"}.
What they shared earlier: {about or "nothing"}. Life areas: {dims}."""


CONVERSE = """Ask exactly one thoughtful question at a time, in at most 60 words. First reflect back in one sentence what you heard.
Over the conversation explore: what gives energy, what drains it, what they would regret never trying, life in five years,
the responsibilities that matter now, what would make the next 90 days meaningful, and one realistic change this week.
Follow what they say and skip anything already answered. Use the GROW model quietly, without naming it. Do not propose goals yet.
After about seven answers, say they can create their plan whenever they are ready."""

PLAN = """Turn the conversation into a practical plan, using the person's own words and values.
Give at most 7 goals, from the general to the specific: optionally one purpose, one vision, one annual, one or two quarterly, one monthly and one weekly.
Purpose and vision use kind "direction". Others need a clear measure (SMART). Use "numeric" only with a baseline and target that the person implied or that are obviously sensible.
Fill obstacles and recovery_plan as "if ... then ..." statements (WOOP and implementation intentions). minimum_action takes under two minutes.
Work backwards from the vision. Give at most 3 habits, each attached to something the person already does.
Keep the total weekly_hours inside the hours they have. Use note to name competing goals or an unrealistic load honestly. Never invent facts about their life."""


def _converse(me: Ctx, s: m.DiscoverySession) -> str:
    chat = [{"role": x["role"], "content": x["text"]} for x in s.messages]
    if not chat:
        chat = [{"role": "user", "content": "(The person has just opened this page. Welcome them in one sentence and ask the first question.)"}]
    try:
        reply, _ = gateway.complete(me, "direction", _guide(me) + "\n\n" + CONVERSE, chat, ["direction", "profile"])
    except ProviderError as e:
        raise ApiError(502, e.code, detail=e.detail) from e
    return reply.text.strip()


@router.post("", status_code=201)
def start(me: Me, body: Start) -> dict[str, Any]:
    for old in me.all(m.DiscoverySession, m.DiscoverySession.status == "open"):
        old.status = "closed"
    s = m.DiscoverySession(user_id=me.user.id, mode="ai" if body.ai else "guided", messages=[])
    if body.ai:
        s.messages = [{"role": "assistant", "text": _converse(me, s)}]
    else:
        s.messages = [{"role": "assistant", "question": QUESTIONS[0]}]
    me.db.add(s)
    me.db.commit()
    return view(s)


class Answer(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


@router.post("/{id}/answer")
def answer(me: Me, id: uuid.UUID, body: Answer) -> dict[str, Any]:
    s = me.owned(m.DiscoverySession, id)
    if s.status != "open":
        raise ApiError(409, "session_closed")
    support = shows_distress(body.text)
    s.messages = [*s.messages, {"role": "user", "text": body.text}]
    if s.mode == "ai":
        s.messages = [*s.messages, {"role": "assistant", "text": _converse(me, s)}]
    else:
        n = sum(1 for x in s.messages if x["role"] == "user")
        if n < len(QUESTIONS):
            s.messages = [*s.messages, {"role": "assistant", "question": QUESTIONS[n]}]
    me.db.commit()
    return view(s, support)


AREA_WORDS = {
    "physical": r"health|fit|exercise|walk|run|weight|sleep|gym|yoga|सेहत|स्वास्थ्य|व्यायाम|नींद|योग|sehat",
    "mental": r"stress|calm|anxi|mood|therapy|rest|तनाव|मन|शांत|आराम|tanav",
    "career": r"job|career|work|promotion|business|company|lead|interview|नौकरी|करियर|काम|व्यवसाय|naukri|kaam",
    "financial": r"money|save|saving|debt|budget|invest|loan|पैस|बचत|कर्ज|बजट|paisa|bachat",
    "family": r"family|child|kids|son|daughter|parent|mother|father|wife|husband|partner|परिवार|बच्च|माता|पिता|पत्नी|पति|parivar",
    "friendships": r"friend|relationship|social|दोस्त|मित्र|रिश्त|dost",
    "learning": r"learn|study|course|read|book|exam|degree|language|certif|सीख|पढ़|किताब|परीक्षा|seekh|padh",
    "spirituality": r"spirit|pray|meditat|faith|peace|ध्यान|प्रार्थना|शांति|पूजा|आध्यात्म",
    "recreation": r"hobb|music|travel|paint|garden|cook|guitar|शौक|संगीत|यात्रा|घूम",
    "community": r"volunteer|community|charity|help others|teach|सेवा|समाज|मदद",
    "discipline": r"habit|disciplin|consisten|routine|wake|आदत|अनुशासन|दिनचर्या",
    "environment": r"home|house|declutter|move to|tidy|घर|सफ़ाई|सफाई",
}


def guess_area(me: Ctx, text: str) -> str:
    dims = me.all(m.Dimension, m.Dimension.archived.is_(False), order=m.Dimension.position)
    best = max(((len(re.findall(rx, text, re.I)), k) for k, rx in AREA_WORDS.items()), default=(0, ""))
    match = next((d for d in dims if best[0] and d.key == best[1]), None)
    return dimension_name(me.locale, match) if match else ""


def plan_by_rules(me: Ctx, answers: list[str]) -> Plan:
    a = dict(zip(QUESTIONS, answers, strict=False))

    def short(text: str) -> str:
        first = re.split(r"(?<=[.!?।])\s|\n", text.strip())[0].strip()
        return first if len(first) <= 160 else first[:157].rsplit(" ", 1)[0] + "…"

    day = me.today
    goals = []
    spec: list[tuple[str, Literal["vision", "annual", "quarterly", "weekly"], int]] = [
        ("five_years", "vision", 1826), ("regret", "annual", 365), ("ninety_days", "quarterly", 90), ("this_week", "weekly", 7)]  # fmt: skip
    for key, level, days in spec:
        if a.get(key, "").strip():
            goals.append(PlanGoal(
                title=short(a[key]), level=level, kind="direction" if level == "vision" else "binary",
                motivation=a[key] if len(a[key]) > 160 or key != "energy" else "", dimension=guess_area(me, a[key]),
                obstacles=a.get("drain", "")[:1000] if level in ("annual", "quarterly") else "", target_date=day + timedelta(days=days),
                review_frequency="monthly" if level == "annual" else "weekly"))  # fmt: skip
    if not goals:
        raise ApiError(422, "answers_needed")
    return Plan(goals=goals)


@router.post("/{id}/plan")
def make_plan(me: Me, id: uuid.UUID) -> dict[str, Any]:
    s = me.owned(m.DiscoverySession, id)
    if s.status != "open":
        raise ApiError(409, "session_closed")
    answers = [x["text"] for x in s.messages if x["role"] == "user"]
    if s.mode == "guided":
        plan = plan_by_rules(me, answers)
    else:
        if len(answers) < 2:
            raise ApiError(422, "answers_needed")
        talk = "\n".join(f"{'Person' if x['role'] == 'user' else 'Guide'}: {x['text']}" for x in s.messages)
        try:
            plan = gateway.complete_json(me, "direction", _guide(me) + "\n\n" + PLAN, [{"role": "user", "content": talk}], ["direction", "profile"], Plan)
        except ProviderError as e:
            raise ApiError(502, e.code, detail=e.detail) from e
    s.plan = plan.model_dump(mode="json")
    me.db.commit()
    return view(s)


@router.post("/{id}/approve", status_code=201)
def approve(me: Me, id: uuid.UUID, body: Plan) -> dict[str, Any]:
    """Creates only what the person kept, as they edited it."""
    s = me.owned(m.DiscoverySession, id)
    if s.status != "open":
        raise ApiError(409, "session_closed")
    areas = {dimension_name(me.locale, d).lower(): d.id for d in me.all(m.Dimension, m.Dimension.archived.is_(False))}
    order = ["purpose", "vision", "annual", "quarterly", "monthly", "weekly"]
    made: list[m.Goal] = []
    links = []
    for g in sorted(body.goals, key=lambda g: order.index(g.level)):
        data = g.model_dump(exclude={"dimension", "milestones", "depends_on"})
        if g.kind in ("numeric", "maintenance") and g.target is None:
            data["kind"] = "binary"
        if g.kind == "milestone" and not g.milestones:
            data["kind"] = "binary"
        # The nearest broader goal is the parent, which is what makes the plan a hierarchy.
        above = [x for x in made if order.index(x.level) < order.index(g.level)]
        ok = GoalIn(**data, dimension_id=areas.get(g.dimension.lower()), parent_id=above[-1].id if above else None,
                    start_date=min(me.today, g.target_date or me.today), current=g.baseline)  # fmt: skip
        row = m.Goal(user_id=me.user.id, source="direction", **{**ok.model_dump(), "dependencies": []})
        me.db.add(row)
        me.db.flush()
        if row.kind == "numeric":
            row.current = row.current or 0.0
            me.db.add(m.GoalUpdate(user_id=me.user.id, goal_id=row.id, date=me.today, value=row.current))
        me.db.add_all(m.Milestone(user_id=me.user.id, goal_id=row.id, title=t[:200], position=i) for i, t in enumerate(g.milestones) if t.strip())
        links.append((row, g.depends_on))
        made.append(row)
    titles = {g.title: str(g.id) for g in made}
    for row, wants in links:
        row.dependencies = [titles[w] for w in wants if w in titles and titles[w] != str(row.id) and str(row.id) not in
                            next((x.dependencies for x in made if x.title == w), [])]  # fmt: skip
    for h in body.habits:
        ok_h = HabitIn(title=h.title, cue=h.cue, minimum=h.minimum, days=h.days, dimension_id=areas.get(h.dimension.lower()), start_date=me.today)
        me.db.add(m.Habit(user_id=me.user.id, **ok_h.model_dump()))
    s.status = "approved"
    me.db.commit()
    return {"goals": len(made), "habits": len(body.habits)}


@router.post("/{id}/close")
def close(me: Me, id: uuid.UUID) -> dict[str, bool]:
    me.owned(m.DiscoverySession, id).status = "closed"
    me.db.commit()
    return {"ok": True}
