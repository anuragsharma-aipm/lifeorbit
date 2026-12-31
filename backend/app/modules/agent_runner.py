"""What an agent can see, and what happens when it runs.

Agents have no tools. The server collects only the data the person allowed, hands it over as text, and keeps the
answer. An agent therefore cannot send, buy, change or delete anything, whatever a model or a web page tells it to.
The strongest thing it can do is propose a task, which waits for the person to accept it.
"""

import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import select

from .. import models as m
from ..ai import gateway
from ..ai.adapters import ProviderError
from ..core.deps import Ctx
from ..core.errors import ApiError
from ..core.i18n import fmt_date, num, tr
from . import calc


@dataclass
class Section:
    scope: str
    lines: list[str]
    outside: bool = False  # came from the internet or from another agent, so it is treated as untrusted
    sources: list[dict[str, Any]] = field(default_factory=list)


Reader = Callable[[Ctx, m.Agent], Section]


def _goals(me: Ctx, a: m.Agent) -> Section:
    from .goals import progress

    out = []
    for g in me.all(m.Goal, m.Goal.status == "active", m.Goal.kind != "direction", order=m.Goal.target_date, limit=25):
        p = progress(me, g).percent
        line = f"{g.title}: {tr(me.locale, 'agent.progress', percent=num(p)) if p is not None else tr(me.locale, 'agent.no_progress')}"
        if g.target_date:
            line += f" · {tr(me.locale, 'agent.due', date=fmt_date(me.locale, g.target_date, True))}"
        out.append(line)
    return Section("goals", out)


def _tasks(me: Ctx, a: m.Agent) -> Section:
    week = calc.monday(me.today)
    rows = me.all(m.Task, m.Task.done_at.is_(None), ((m.Task.scope == "day") & m.Task.date.between(me.today - timedelta(days=7), me.today))
                  | ((m.Task.scope == "week") & (m.Task.date == week)), order=(m.Task.top.desc(), m.Task.date), limit=30)  # fmt: skip
    return Section("tasks", [t.title + (f" ({tr(me.locale, 'agent.this_week')})" if t.scope == "week" else f" ({tr(me.locale, 'agent.priority')})" if t.top else "") for t in rows])


def _habits(me: Ctx, a: m.Agent) -> Section:
    from .habits import overview

    out = []
    for h in overview(me, 28):
        if h["paused"]:
            out.append(tr(me.locale, "agent.habit_paused", title=h["title"]))
        elif h["consistency"] is None:
            out.append(tr(me.locale, "agent.habit_new", title=h["title"]))
        else:
            out.append(tr(me.locale, "agent.habit", title=h["title"], done=h["completed"], eligible=h["eligible"])
                       + (f" · {tr(me.locale, 'agent.minimum', text=h['minimum'])}" if h["minimum"] else ""))  # fmt: skip
    return Section("habits", out)


def _checkins(me: Ctx, a: m.Agent) -> Section:
    from .analytics import mean

    rows = me.all(m.Checkin, m.Checkin.date > me.today - timedelta(days=7))
    mood, energy = mean([c.mood for c in rows if c.mood]), mean([c.energy for c in rows if c.energy])
    out = []
    if mood is not None:
        out.append(tr(me.locale, "agent.mood", value=num(mood), n=len([c for c in rows if c.mood])))
    if energy is not None:
        out.append(tr(me.locale, "agent.energy", value=num(energy), n=len([c for c in rows if c.energy])))
    return Section("checkins", out)


def _sleep(me: Ctx, a: m.Agent) -> Section:
    from .analytics import mean

    rows = [c.sleep_hours for c in me.all(m.Checkin, m.Checkin.date > me.today - timedelta(days=7)) if c.sleep_hours is not None]
    old = [c.sleep_hours for c in me.all(m.Checkin, m.Checkin.date.between(me.today - timedelta(days=14), me.today - timedelta(days=7))) if c.sleep_hours is not None]
    if not rows:
        return Section("sleep", [])
    line = tr(me.locale, "agent.sleep", value=num(mean(rows)), n=len(rows))
    return Section("sleep", [line + (f" · {tr(me.locale, 'agent.before', value=num(mean(old)))}" if old else "")])


def _activity(me: Ctx, a: m.Agent) -> Section:
    totals: dict[str, int] = {}
    for x in me.all(m.Activity, m.Activity.date > me.today - timedelta(days=7)):
        totals[x.kind] = totals.get(x.kind, 0) + x.minutes
    return Section("activity", [tr(me.locale, "agent.minutes", kind=tr(me.locale, f"kinds.{k}"), n=v) for k, v in sorted(totals.items(), key=lambda i: -i[1])])


def _orbit(me: Ctx, a: m.Agent) -> Section:
    from .life import dimension_name

    dims = [d for d in me.all(m.Dimension, m.Dimension.archived.is_(False), order=m.Dimension.position) if d.rating]
    dims.sort(key=lambda d: -((d.desired or d.rating or 0) - (d.rating or 0)) * d.weight)
    return Section("orbit", [tr(me.locale, "agent.area", name=dimension_name(me.locale, d), rating=d.rating, desired=d.desired or "–", weight=d.weight) for d in dims])


def _events(me: Ctx, a: m.Agent) -> Section:
    from .daily import events_between

    out = []
    for e in events_between(me, me.today, me.today + timedelta(days=13))[:30]:
        local = e.starts_at.astimezone(me.tz)
        out.append(f"{fmt_date(me.locale, local.date())}{'' if e.all_day else local.strftime(', %H:%M')}: {e.title}")
    # Invitations are written by other people, so calendar text is outside content.
    return Section("events", out, outside=True)


def _finance(me: Ctx, a: m.Agent) -> Section:
    from .trackers import money_month

    x = money_month(me)
    if not x["spent"] and not x["income"] and not x["budgets"]:
        return Section("finance", [])
    out = [tr(me.locale, "agent.money", spent=f"{x['spent']:,.2f}", income=f"{x['income']:,.2f}", currency=x["currency"])]
    out += [tr(me.locale, "agent.budget", category=tr(me.locale, f"money.{b['category']}"), spent=f"{b['spent']:,.2f}", limit=f"{b['limit']:,.2f}") for b in x["budgets"]]
    return Section("finance", out)


def _learning(me: Ctx, a: m.Agent) -> Section:
    rows = me.all(m.LearningItem, m.LearningItem.status == "active", limit=20)
    return Section("learning", [r.title + (f" · {r.author}" if r.author else "") + (f" ({r.progress}/{r.total})" if r.total else "") for r in rows])


def _journal(me: Ctx, a: m.Agent) -> Section:
    rows = me.all(m.JournalEntry, m.JournalEntry.date > me.today - timedelta(days=14), order=m.JournalEntry.date.desc(), limit=10)
    return Section("journal", [f"{fmt_date(me.locale, r.date)}: {(r.title + '. ') if r.title else ''}{r.body[:1200]}" for r in rows])


def _weather(me: Ctx, a: m.Agent) -> Section:
    from .integrations import cached_forecast

    w = cached_forecast(me)
    if not w or not me.profile.location:
        return Section("weather", [])
    d = w["days"][0]
    return Section("weather", [tr(me.locale, "agent.weather", place=me.profile.location["name"], low=round(d["low"]), high=round(d["high"]), rain=d["rain"] or 0)])


def matches(item: m.FeedItem, keywords: list[str]) -> bool:
    text = f"{item.title} {item.summary}"
    return not keywords or any(re.search(rf"(?<!\w){re.escape(k.strip())}(?!\w)", text, re.I) for k in keywords if k.strip())


def _news(me: Ctx, a: m.Agent) -> Section:
    subs = {s.id: s for s in me.all(m.Subscription, m.Subscription.kind == "rss") if not a.feed_ids or str(s.id) in a.feed_ids}
    since = m.now() - timedelta(days=8 if a.schedule.get("type") != "monthly" else 32)
    rows = me.all(m.FeedItem, m.FeedItem.subscription_id.in_(subs), m.FeedItem.published_at >= since, order=m.FeedItem.published_at.desc(), limit=300)
    picked = [r for r in rows if matches(r, a.keywords)][:12]
    sources = [{"n": i, "title": r.title, "url": r.url, "source": subs[r.subscription_id].name,
                "published_at": r.published_at.isoformat() if r.published_at else None} for i, r in enumerate(picked, 1)]  # fmt: skip
    lines = [f"[{i}] {r.title} ({subs[r.subscription_id].name}, {fmt_date(me.locale, r.published_at.date(), True) if r.published_at else '–'})"
             + (f": {r.summary[:500]}" if r.summary else "") for i, r in enumerate(picked, 1)]  # fmt: skip
    return Section("news", lines, outside=True, sources=sources)


def _agent_updates(me: Ctx, a: m.Agent) -> Section:
    rows = me.db.execute(
        select(m.AgentRun, m.Agent.name).join(m.Agent, m.Agent.id == m.AgentRun.agent_id)
        .where(m.AgentRun.user_id == me.user.id, m.AgentRun.agent_id != a.id, m.AgentRun.status == "done", m.AgentRun.trigger != "test",
               m.AgentRun.created_at >= m.now() - timedelta(days=2)).order_by(m.AgentRun.created_at.desc()).limit(12)
    ).all()  # fmt: skip
    seen: set[str] = set()
    out = []
    for r, name in rows:
        # An update inherits the limits of what it was made from: journal-based text needs journal permission here too.
        if name in seen or ("journal" in r.scopes and "journal" not in a.scopes):
            continue
        seen.add(name)
        out.append(f"{name}: {re.sub(r'\s+', ' ', re.sub(r'[#*_>]', '', r.output or ''))[:700]}")
    return Section("agent_updates", out, outside=True)


READERS: dict[str, Reader] = {
    "goals": _goals, "tasks": _tasks, "habits": _habits, "events": _events, "checkins": _checkins, "sleep": _sleep,
    "activity": _activity, "orbit": _orbit, "learning": _learning, "finance": _finance, "weather": _weather, "news": _news,
    "agent_updates": _agent_updates, "journal": _journal,
}  # fmt: skip


def gather(me: Ctx, a: m.Agent) -> list[Section]:
    return [READERS[s](me, a) for s in READERS if s in a.scopes]


# ---------------------------------------------------------------- prompt


FORMATS = {
    "briefing": "A short briefing: one opening sentence, then two to four short sections with headings.",
    "bullets": "A single list of short bullet points.",
    "detailed": "A fuller note with headings, reasoning and clear next steps.",
    "reflection": "One observation, then open questions, one per line.",
}


def system_prompt(me: Ctx, a: m.Agent) -> str:
    parts = [
        f"You are {a.name}, one of the person's assistants. Your purpose: {a.purpose}",
        f"Your manner: {a.personality or 'calm and clear'}. Preferred coaching style: {me.profile.coaching_style}.",
        f"Instructions from the person:\n{a.instructions}",
        f"Format: Markdown. {FORMATS[a.output_format]} At most {a.max_words} words.",
        "Refer to news items by their number, like [2]. Do not write web addresses, because the app adds the links itself.",
        f"You may read only: {', '.join(a.scopes) or 'nothing'}. You cannot send messages, buy anything or change records, so never say that you have.",
    ]
    extra = []
    if a.may_propose:
        extra.append('"tasks": up to 3 objects {"title": string, "date": "YYYY-MM-DD"} that the person could accept')
    if a.memory:
        extra.append('"memories": up to 2 short lasting facts worth remembering next time (never health details or anything about other people)')
    if extra:
        parts.append("After the text you may add one fenced code block marked lifeorbit that holds a JSON object with " + " and ".join(extra) + ". Leave it out when it would not help.")
    return "\n\n".join(parts)


def user_prompt(me: Ctx, a: m.Agent, sections: list[Section], memories: list[str]) -> str:
    now = datetime.now(me.tz)
    out = [f"It is {now.strftime('%A %d %B %Y, %H:%M')} in {me.profile.timezone}. The person is called {me.profile.preferred_name or 'not given'}."]
    if a.knowledge:
        out.append(f"## Background notes from the person\n{a.knowledge}")
    if memories:
        out.append("## What you remembered from earlier\n" + "\n".join(f"- {x}" for x in memories))
    for s in sections:
        body = "\n".join(f"- {x}" for x in s.lines) if s.lines else "(nothing recorded)"
        out.append(f"## {s.scope}\n{gateway.untrusted(s.scope, body) if s.outside else body}")
    out.append("Now write the update.")
    return "\n\n".join(out)


def split_extras(text: str, today: date) -> tuple[str, list[dict[str, Any]], list[str]]:
    found = re.search(r"```lifeorbit\s*(\{.*?\})\s*```", text, re.S)
    if not found:
        return text.strip(), [], []
    body = (text[: found.start()] + text[found.end() :]).strip()
    try:
        data = json.loads(found.group(1))
    except ValueError:
        return body, [], []
    tasks = []
    for t in (data.get("tasks") or [])[:3]:
        if isinstance(t, dict) and str(t.get("title", "")).strip():
            try:
                day = max(date.fromisoformat(str(t.get("date"))), today)
            except ValueError:
                day = today
            tasks.append({"type": "task", "title": str(t["title"]).strip()[:200], "date": day.isoformat(), "state": "pending"})
    return body, tasks, [str(x).strip()[:300] for x in (data.get("memories") or [])[:2] if str(x).strip()]


def clean_output(text: str) -> str:
    """Removes images and web addresses. A model cannot be trusted to supply a link, so only collected sources are linked."""
    text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\((?!#)[^)]*\)", r"\1", text)
    return re.sub(r"<?https?://[^\s)>]+>?", "", text)


def built_in(me: Ctx, a: m.Agent, sections: list[Section]) -> str:
    """A briefing written by fixed rules, for people who use no AI. It reports, and does not interpret."""
    name = me.profile.preferred_name
    out = [tr(me.locale, "agent.intro_named" if name else "agent.intro", name=name, date=fmt_date(me.locale, me.today, True))]
    for s in sections:
        out.append(f"## {tr(me.locale, f'scopes.{s.scope}')}")
        lines = [re.sub(r"(\)): .*$", r"\1", x) for x in s.lines] if s.scope == "news" else s.lines
        out.append("\n".join(f"- {x}" for x in lines[:8]) if lines else tr(me.locale, "agent.nothing"))
    return "\n\n".join(out)


# ---------------------------------------------------------------- running


def execute(me: Ctx, run: m.AgentRun, *, last_attempt: bool = True) -> None:
    """Fills in a run. Raises ProviderError for a temporary failure when another attempt is allowed."""
    a = me.db.get(m.Agent, run.agent_id)
    assert a is not None
    run.status = "running"
    run.scopes = list(a.scopes)
    me.db.commit()
    sections = gather(me, a)
    run.sources = [x for s in sections for x in s.sources]
    use_ai = a.use_ai and gateway.choose(me, "agents", a) is not None
    try:
        if not use_ai:
            run.engine, run.output = "built-in", built_in(me, a, sections)
        else:
            memories = [x.content for x in me.all(m.AgentMemory, m.AgentMemory.agent_id == a.id, order=m.AgentMemory.created_at)]
            categories = [s.scope for s in sections if s.lines] + (["notes"] if a.knowledge else []) + (["memories"] if memories else [])
            messages = [{"role": "user", "content": user_prompt(me, a, sections, memories)}]
            reply, provider = gateway.complete(me, "agents", system_prompt(me, a), messages, categories, a)
            body, tasks, facts = split_extras(reply.text, me.today)
            run.engine = f"{provider.name} · {reply.model}"[:300]
            run.output = clean_output(body)
            run.proposals = tasks if a.may_propose else []
            run.tokens_in, run.tokens_out = reply.tokens_in, reply.tokens_out
            run.cost = gateway.estimate(provider, reply.tokens_in, reply.tokens_out)
            if a.memory and run.trigger != "test":
                me.db.add_all(m.AgentMemory(user_id=me.user.id, agent_id=a.id, content=f) for f in facts if f not in memories)
        run.status, run.error, run.error_detail = "done", None, None
    except ProviderError as e:
        run.error, run.error_detail = e.code, e.detail
        if e.retryable and not last_attempt:
            run.status = "queued"
            me.db.commit()
            raise
        run.status = "failed"
    except ApiError as e:
        run.status, run.error, run.error_detail = "failed", e.code, None
    run.finished_at = m.now()
    if run.trigger == "test" and run.status == "done":
        a.tested_at = m.now()
    me.db.commit()
    if run.trigger == "schedule":
        from .notifications import notify

        key = "agent_done" if run.status == "done" else "agent_failed"
        if a.notify_app or run.status == "failed":
            notify(me, key, {"agent": a.name}, f"/team/{a.id}", dedupe=f"run:{run.id}")
        if a.notify_email and run.status == "done":
            from .notifications import send_email

            links = "\n".join(f"[{s['n']}] {s['title']} — {s['url']}" for s in run.sources)
            send_email(me, tr(me.locale, "email.agent_subject", agent=a.name), f"{run.output}\n\n{links}".strip())
        me.db.commit()


def next_run(schedule: dict[str, Any], tz: str, after: datetime) -> datetime | None:
    """The next local time that fits, worked out in the agent's own timezone so clock changes are handled."""
    if schedule.get("type") not in ("daily", "weekly", "monthly"):
        return None
    zone = ZoneInfo(tz)
    hour, minute = (int(x) for x in str(schedule.get("time", "07:00")).split(":"))
    local = after.astimezone(zone)
    for i in range(0, 63):
        day = local.date() + timedelta(days=i)
        if schedule["type"] == "weekly" and day.weekday() not in schedule.get("days", [0]):
            continue
        if schedule["type"] == "monthly" and day.day != min(int(schedule.get("day", 1)), 28):
            continue
        # Through UTC and back, so a time skipped by a clock change moves to a real one.
        candidate = datetime.combine(day, time(hour, minute), zone).astimezone(UTC)
        if candidate > after:
            return candidate
    return None
