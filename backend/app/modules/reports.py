"""My Weekly Life Review and My Personal Board Meeting.

The figures and lists come from the person's records. If AI is configured and wanted, it adds one summary paragraph,
which is stored and labelled separately from the facts.
"""

import json
import re
import uuid
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import models as m
from ..ai import gateway
from ..ai.adapters import ProviderError
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from ..core.i18n import fmt_date, num, tr
from . import calc
from .analytics import bounds, summary
from .goals import progress
from .life import dimension_name

router = APIRouter(prefix="/reports", tags=["Reviews"])
Kind = Literal["weekly", "monthly"]


def build(me: Ctx, kind: str, start: date, end: date) -> dict[str, Any]:
    loc = me.locale
    now_ = summary(me, start, end)
    prev = summary(me, *bounds("week" if kind == "weekly" else "month", start - timedelta(days=1)))
    checks = me.all(m.Checkin, m.Checkin.date.between(start, end), order=m.Checkin.date)
    tasks = me.all(m.Task, m.Task.date.between(start, end), order=m.Task.date)
    goals = me.all(m.Goal, m.Goal.status.in_(("active", "completed", "paused")), order=m.Goal.target_date)
    done_ms = me.all(m.Milestone, m.Milestone.done_on.between(start, end))
    dims = me.all(m.Dimension, m.Dimension.archived.is_(False))
    minutes = {d["id"]: d["minutes"] for d in now_["minutes"]["by_dimension"]}

    achievements = [tr(loc, "report.milestone_reached", title=x.title) for x in done_ms]
    achievements += [tr(loc, "report.goal_completed", title=g.title) for g in goals
                     if g.completed_at and start <= g.completed_at.astimezone(me.tz).date() <= end]  # fmt: skip
    achievements += [t.title for t in tasks if t.done_at and (t.top or t.scope == "week")][:8]
    evening = [(c.date, c.evening or {}) for c in checks]

    def said(key: str, n: int) -> list[str]:
        return [f"{fmt_date(loc, d)}: {e[key].strip()}" for d, e in evening if e.get(key, "").strip()][:n]

    def change(a: float | None, b: float | None) -> str:
        return tr(loc, "report.before", value=num(b)) if a is not None and b is not None else ""

    def fact(label: str, value: float | None, before: float | None, unit: str = "") -> str | None:
        return None if value is None else f"{tr(loc, label)}: {num(value)}{unit}{change(value, before)}"

    wellness = [x for x in (
        fact("report.mood", now_["mood"], prev["mood"], "/5"), fact("report.energy", now_["energy"], prev["energy"], "/5"),
        fact("report.sleep", now_["sleep"], prev["sleep"], f" {tr(loc, 'report.hours')}"),
        fact("report.movement", now_["minutes"]["by_kind"].get("exercise"), prev["minutes"]["by_kind"].get("exercise"), f" {tr(loc, 'report.minutes')}"),
        fact("report.habits", now_["habits"]["percent"], prev["habits"]["percent"], "%"),
    ) if x]  # fmt: skip
    attention = [tr(loc, "report.attention_line", name=dimension_name(loc, d), rating=d.rating, desired=d.desired)
                 for d in sorted(dims, key=lambda d: -d.weight) if d.rating and d.desired and d.weight >= 6
                 and d.desired - d.rating >= 2 and minutes.get(d.id, 0) < 60][:4]  # fmt: skip
    missed = [t.title for t in tasks if not t.done_at and (t.top or t.scope == "week")][:8]
    risks = []
    for g in goals:
        if g.status == "active" and g.target_date and g.target_date <= end + timedelta(days=30):
            p = progress(me, g).percent
            if p is not None and p < 70:
                risks.append(tr(loc, "report.risk_line", title=g.title, percent=num(p), date=fmt_date(loc, g.target_date, True)))
    hours = sum(g.weekly_hours or 0 for g in goals if g.status == "active")
    if me.profile.weekly_hours is not None and hours > me.profile.weekly_hours:
        risks.append(tr(loc, "report.overload", need=num(hours), have=num(me.profile.weekly_hours)))
    recs = []
    if attention:
        recs.append(tr(loc, "report.rec_attention"))
    if missed:
        recs.append(tr(loc, "report.rec_smaller"))
    if now_["sleep"] is not None and now_["sleep"] < 7:
        recs.append(tr(loc, "report.rec_sleep"))
    if not recs:
        recs.append(tr(loc, "report.rec_keep"))
    upcoming = [m_.title for m_ in me.all(m.Milestone, m.Milestone.done_on.is_(None), m.Milestone.due.between(end, end + timedelta(days=14)), order=m.Milestone.due)]
    h = now_["habits"]
    c = now_["commitments"]
    parts = [tr(loc, "report.sum_checkins", n=now_["checkins"])]
    if h["eligible"]:
        parts.append(tr(loc, "report.sum_habits", done=h["completed"], eligible=h["eligible"]))
    if c["total"]:
        parts.append(tr(loc, "report.sum_commitments", done=c["done"], total=c["total"]))
    if now_["index"] is not None:
        parts.append(tr(loc, "report.sum_index", index=num(now_["index"])))
    sections = [
        ("summary", [" ".join(parts)]),
        ("achievements", achievements[:10]),
        ("moments", said("well", 5) + said("grateful", 3)),
        ("goals", [f"{g.title}: {num(p)}%" for g in goals if g.status == "active" and (p := progress(me, g).percent) is not None][:12]),
        ("wellness", wellness),
        ("attention", attention),
        ("missed", missed),
        ("lessons", said("learned", 5) + said("tomorrow", 2)),
        ("risks", risks),
        ("recommendations", recs),
    ]
    if kind == "monthly":
        top = sorted(now_["minutes"]["by_dimension"], key=lambda d: -d["minutes"])
        total = now_["minutes"]["total"]
        names = {d.id: dimension_name(loc, d) for d in dims}
        spread = [tr(loc, "report.time_line", name=names.get(d["id"], tr(loc, "report.unlinked")), hours=num(round(d["minutes"] / 60, 1)),
                     percent=round(d["minutes"] / total * 100)) for d in top[:8]] if total else []  # fmt: skip
        sections.insert(5, ("time", spread))
    return {"kind": kind, "sections": [{"key": k, "lines": v} for k, v in sections], "suggested_priorities": (missed + upcoming)[:3],
            "figures": json.loads(json.dumps(now_, default=str)), "ai_summary": None, "ai_engine": None}  # fmt: skip


def generate(me: Ctx, kind: str, day: date, *, with_ai: bool = False) -> m.Report:
    start, end = bounds("week" if kind == "weekly" else "month", day)
    content = build(me, kind, start, end)
    if with_ai and gateway.choose(me, "reviews"):
        facts = "\n".join(f"{tr('en-GB', 'report.s_' + s['key'])}:\n" + "\n".join(f"- {x}" for x in s["lines"]) for s in content["sections"] if s["lines"])
        ask = "Write a warm, honest summary of this review in at most 120 words. Mention what went well, one tension, and one question worth thinking about. No headings."
        try:
            reply, provider = gateway.complete(me, "reviews", ask, [{"role": "user", "content": facts}], ["goals", "tasks", "checkins", "reflections"])
            content["ai_summary"], content["ai_engine"] = reply.text.strip(), f"{provider.name} · {reply.model}"
        except ProviderError as e:
            raise ApiError(502, e.code, detail=e.detail) from e
    row = me.db.scalar(select(m.Report).where(m.Report.user_id == me.user.id, m.Report.kind == kind, m.Report.start == start))
    if row is None:
        row = m.Report(user_id=me.user.id, kind=kind, start=start, end=end, locale=me.locale, content=content, notes={})
        me.db.add(row)
    else:  # the person's own notes are kept when the figures are refreshed
        row.content, row.locale, row.end = content, me.locale, end
    me.db.commit()
    return row


def view(r: m.Report) -> dict[str, Any]:
    return {"id": r.id, "kind": r.kind, "start": r.start, "end": r.end, "locale": r.locale, "content": r.content, "notes": r.notes or {}, "created_at": r.created_at}


@router.get("")
def list_reports(me: Me) -> list[dict[str, Any]]:
    return [view(r) for r in me.all(m.Report, order=(m.Report.start.desc(), m.Report.kind), limit=60)]


class Make(BaseModel):
    kind: Kind
    on: date | None = None
    ai: bool = False


@router.post("", status_code=201)
def create(me: Me, body: Make) -> dict[str, Any]:
    if body.on and body.on > me.today:
        raise ApiError(422, "date_in_future")
    return view(generate(me, body.kind, body.on or me.today, with_ai=body.ai))


@router.get("/{id}")
def get_report(me: Me, id: uuid.UUID) -> dict[str, Any]:
    return view(me.owned(m.Report, id))


NOTE_KEYS = ["priority1", "priority2", "priority3", "continue", "stop", "start", "decisions", "opportunities", "resources", "changes", "thoughts"]


class Notes(BaseModel):
    notes: dict[str, str] = Field(max_length=20)


@router.patch("/{id}")
def save_notes(me: Me, id: uuid.UUID, body: Notes) -> dict[str, Any]:
    r = me.owned(m.Report, id)
    r.notes = {**(r.notes or {}), **{k: v[:4000] for k, v in body.notes.items() if k in NOTE_KEYS}}
    me.db.commit()
    return view(r)


@router.post("/{id}/plan-week")
def plan_week(me: Me, id: uuid.UUID) -> dict[str, int]:
    """Turns the three chosen priorities into next week's commitments, once."""
    r = me.owned(m.Report, id)
    week = calc.monday(r.end + timedelta(days=1)) if r.kind == "weekly" else calc.monday(me.today) + timedelta(days=7)
    week = max(week, calc.monday(me.today))
    have = {t.title for t in me.all(m.Task, m.Task.scope == "week", m.Task.date == week)}
    wanted = [(r.notes or {}).get(f"priority{i}", "").strip()[:200] for i in (1, 2, 3)]
    new = [t for t in dict.fromkeys(wanted) if t and t not in have]
    me.db.add_all(m.Task(user_id=me.user.id, title=t, scope="week", date=week, source="review") for t in new)
    me.db.commit()
    return {"added": len(new)}


@router.delete("/{id}", status_code=204)
def delete(me: Me, id: uuid.UUID) -> None:
    me.db.delete(me.owned(m.Report, id))
    me.db.commit()


# ---------------------------------------------------------------- export


def as_markdown(r: m.Report) -> str:
    loc = r.locale
    out = [f"# {tr(loc, f'report.title_{r.kind}')}", f"{fmt_date(loc, r.start, True)} – {fmt_date(loc, r.end, True)}"]
    if r.content.get("ai_summary"):
        out += [f"## {tr(loc, 'report.s_ai')}", r.content["ai_summary"], tr(loc, "report.ai_note", engine=r.content["ai_engine"])]
    for s in r.content["sections"]:
        out.append(f"## {tr(loc, 'report.s_' + s['key'])}")
        if s["key"] == "summary":
            out += s["lines"]
        else:
            out.append("\n".join(f"- {x}" for x in s["lines"]) if s["lines"] else tr(loc, "report.none"))
    notes = r.notes or {}
    chosen = [notes[f"priority{i}"] for i in (1, 2, 3) if notes.get(f"priority{i}", "").strip()]
    if chosen:
        out += [f"## {tr(loc, 'report.n_priorities')}", "\n".join(f"{i}. {x}" for i, x in enumerate(chosen, 1))]
    for k in NOTE_KEYS[3:]:
        if notes.get(k, "").strip():
            out += [f"## {tr(loc, 'report.n_' + k)}", notes[k].strip()]
    out.append(tr(loc, "report.footer"))
    return "\n\n".join(out) + "\n"


FONTS = Path(__file__).parent.parent / "fonts"


def as_pdf(markdown: str, title: str) -> bytes:
    from fpdf import FPDF
    from fpdf.enums import XPos, YPos

    class Page(FPDF):
        def footer(self) -> None:
            self.set_y(-14)
            self.set_font("Sans", size=8)
            self.set_text_color(120, 125, 140)
            self.cell(0, 6, f"LifeOrbit · {self.page_no()}", align="C")

    pdf = Page(format="A4")
    pdf.set_title(title)
    pdf.set_margins(22, 22, 22)
    pdf.set_auto_page_break(True, 20)
    for family, file in (("Sans", "NotoSans-Regular.ttf"), ("Deva", "NotoSansDevanagari-Regular.ttf")):
        pdf.add_font(family, fname=str(FONTS / file))
    pdf.set_fallback_fonts(["Deva"], exact_match=False)
    pdf.set_text_shaping(True)  # joins Devanagari letters correctly
    pdf.add_page()

    def write(text: str, size: float, colour: tuple[int, int, int], height: float, indent: float = 0, after: float = 0) -> None:
        pdf.set_font("Sans", size=size)
        pdf.set_text_color(*colour)
        pdf.set_x(22 + indent)
        pdf.multi_cell(0, height, text, new_x=XPos.LMARGIN, new_y=YPos.NEXT, align="L")
        pdf.ln(after)

    ink, indigo = (28, 33, 48), (79, 70, 229)
    for block in markdown.split("\n\n"):
        if block.startswith("# "):
            write(block[2:], 21, ink, 10, after=1)
        elif block.startswith("## "):
            if pdf.get_y() > 255:
                pdf.add_page()
            pdf.ln(3)
            write(block[3:], 13, indigo, 7, after=1)
        else:
            for line in block.splitlines():
                bullet = line.startswith("- ")
                write(("•  " + line[2:]) if bullet else line, 10.5, ink, 6, indent=2 if bullet else 0, after=0.8)
    buf = BytesIO()
    pdf.output(buf)
    return buf.getvalue()


@router.get("/{id}/export/{fmt}")
def export(me: Me, id: uuid.UUID, fmt: Literal["pdf", "md", "json"]) -> Response:
    r = me.owned(m.Report, id)
    name = f"lifeorbit-{r.kind}-{r.start}.{fmt}"
    head = {"Content-Disposition": f'attachment; filename="{name}"'}
    if fmt == "json":
        body = json.dumps({"format": "lifeorbit.report/v1", **view(r)}, default=str, ensure_ascii=False, indent=2)
        return Response(body, media_type="application/json", headers=head)
    text = as_markdown(r)
    if fmt == "md":
        return Response(text, media_type="text/markdown; charset=utf-8", headers=head)
    clean = re.sub(r"[\U00010000-\U0010ffff]", "", text)  # emoji have no glyph in the bundled fonts
    return Response(as_pdf(clean, tr(r.locale, f"report.title_{r.kind}")), media_type="application/pdf", headers=head)
