"""Guided demo with fictional people.

Each visit creates its own temporary account, so demo data never mixes with a real one. Demo accounts cannot sign
in again, send email or connect an AI provider, and the worker deletes them after a day.
"""

import random
import secrets
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from .. import models as m
from ..core.config import get_settings
from ..core.deps import Ctx, Db
from ..core.errors import ApiError
from ..core.i18n import tr
from ..core.security import client_ip, rate_limit
from .dashboards import apply_template
from .identity import create_account, start_session

router = APIRouter(prefix="/demo", tags=["Demo"])
T = tuple[str, str]  # English, Hindi

PERSONAS: dict[str, dict[str, Any]] = {
    "anurag": {
        "name": ("Anurag", "अनुराग"), "tz": "Europe/London", "currency": "GBP", "hours": 12, "template": "executive",
        "agents": ["orbit", "optimus", "energy", "ascend", "vital", "momentum"],
        "ratings": {"physical": (6, 8, 8), "mental": (6, 8, 7), "career": (7, 9, 9), "financial": (7, 8, 6), "family": (5, 9, 9),
                    "friendships": (5, 7, 5), "learning": (8, 9, 8), "spirituality": (6, 7, 5), "recreation": (4, 6, 4),
                    "community": (6, 7, 5), "discipline": (6, 8, 7), "environment": (7, 8, 4)},
        "goals": [
            (("Lead strategy with purpose, and be present at home", "उद्देश्य के साथ रणनीति का नेतृत्व करना और घर पर साथ रहना"), "vision", "career", "direction", 1800, {}),
            (("Progress towards a Head of Strategy role", "हेड ऑफ़ स्ट्रैटेजी की भूमिका की ओर बढ़ना"), "annual", "career", "milestone", 240,
             {"ms": [("Map the skills the role needs", "भूमिका के लिए ज़रूरी कौशल तय करना"), ("Lead one cross-team strategy project", "एक अंतर-टीम रणनीति परियोजना का नेतृत्व"), ("Ask two leaders for honest feedback", "दो वरिष्ठों से सच्ची राय लेना"), ("Prepare a portfolio of strategic work", "रणनीतिक काम का पोर्टफ़ोलियो बनाना")], "done": 2, "hours": 3}),
            (("Complete an AI governance certification", "एआई गवर्नेंस प्रमाणपत्र पूरा करना"), "quarterly", "learning", "numeric", 60, {"v": (0, 7, 12), "unit": ("modules", "मॉड्यूल"), "hours": 4}),
            (("Prepare for a 42 km charity walk", "42 किमी की चैरिटी वॉक की तैयारी"), "quarterly", "physical", "numeric", 75, {"v": (6, 19, 42), "unit": ("km", "किमी"), "hours": 4}),
            (("Publish a weekly newsletter", "हर हफ़्ते न्यूज़लेटर प्रकाशित करना"), "annual", "career", "numeric", 200, {"v": (0, 14, 48), "unit": ("issues", "अंक"), "hours": 2}),
            (("Read 24 books this year", "इस साल 24 किताबें पढ़ना"), "annual", "learning", "numeric", 180, {"v": (0, 11, 24), "unit": ("books", "किताबें"), "hours": 3}),
        ],
        "habits": [(("Evening reflection", "शाम का चिंतन"), "spirituality", range(7), .8, ("After I put the kettle on", "चाय चढ़ाने के बाद"), ("Write one sentence", "एक वाक्य लिखना")),
                   (("Walk", "टहलना"), "physical", (0, 2, 4, 5), .75, ("After lunch", "दोपहर के खाने के बाद"), ("Five minutes outside", "पाँच मिनट बाहर")),
                   (("Phone-free family dinner", "बिना फ़ोन परिवार के साथ खाना"), "family", (4, 5, 6), .5, ("When we sit down to eat", "खाने पर बैठते ही"), ("First ten minutes without a phone", "पहले दस मिनट बिना फ़ोन"))],
        "tasks": [("Draft the board strategy note", "बोर्ड के लिए रणनीति नोट तैयार करना"), ("Module 8: risk assessment", "मॉड्यूल 8: जोखिम मूल्यांकन"), ("Call Dad", "पापा को फ़ोन करना"), ("Outline this week's newsletter", "इस हफ़्ते के न्यूज़लेटर की रूपरेखा")],
        "week": [("Send newsletter issue 15", "न्यूज़लेटर अंक 15 भेजना"), ("Saturday morning with the children", "शनिवार की सुबह बच्चों के साथ")],
        "mix": {"work": 140, "learning": 45, "exercise": 40, "reading": 25, "family": 45}, "shift": True,
        "events": [(("Strategy offsite", "रणनीति बैठक"), 1, 9, "work", False), (("Training walk with Meera", "मीरा के साथ अभ्यास वॉक"), 2, 8, "health", True), (("School concert", "स्कूल का कार्यक्रम"), 4, 17, "family", False), (("Charity walk", "चैरिटी वॉक"), 75, 7, "date", True)],
        "books": [("The Coming Wave", "Mustafa Suleyman", 180, 352), ("Good Strategy Bad Strategy", "Richard Rumelt", 95, 336)],
        "budgets": {"food": 450, "leisure": 200, "learning": 150},
    },
    "priya": {
        "name": ("Priya", "प्रिया"), "tz": "Asia/Kolkata", "currency": "INR", "hours": 25, "template": "student", "agents": ["wisdom", "momentum"],
        "ratings": {"physical": (5, 7, 6), "mental": (5, 8, 8), "career": (4, 8, 8), "financial": (4, 6, 6), "family": (8, 8, 7), "friendships": (7, 8, 8),
                    "learning": (6, 9, 9), "spirituality": (5, 6, 3), "recreation": (6, 7, 5), "community": (4, 5, 3), "discipline": (4, 7, 7), "environment": (6, 7, 4)},
        "goals": [
            (("Complete my final examinations", "अंतिम परीक्षाएँ पूरी करना"), "quarterly", "learning", "milestone", 45, {"ms": [("Statistics revision", "सांख्यिकी की दोहराई"), ("Economics revision", "अर्थशास्त्र की दोहराई"), ("Two mock papers", "दो अभ्यास प्रश्नपत्र")], "done": 1, "hours": 14}),
            (("Build a portfolio with three projects", "तीन परियोजनाओं का पोर्टफ़ोलियो बनाना"), "annual", "career", "numeric", 150, {"v": (0, 1, 3), "unit": ("projects", "परियोजनाएँ"), "hours": 5}),
            (("Sleep at least seven hours", "कम से कम सात घंटे सोना"), "monthly", "physical", "maintenance", 60, {"v": (None, 7, 7), "unit": ("hours", "घंटे")}),
        ],
        "habits": [(("Revise for 40 minutes", "40 मिनट दोहराई"), "learning", (0, 1, 2, 3, 4, 5), .75, ("After breakfast", "नाश्ते के बाद"), ("Open the notes and read one page", "नोट्स खोलकर एक पन्ना पढ़ना")),
                   (("Screens off by 11", "11 बजे तक स्क्रीन बंद"), "physical", range(7), .55, ("When I brush my teeth", "दाँत साफ़ करते समय"), ("Phone out of reach", "फ़ोन दूर रखना"))],
        "tasks": [("Practise hypothesis tests", "परिकल्पना परीक्षण का अभ्यास"), ("Return library books", "लाइब्रेरी की किताबें लौटाना"), ("Message Kavya about Sunday", "रविवार के लिए काव्या को संदेश")],
        "week": [("Finish one mock paper", "एक अभ्यास प्रश्नपत्र पूरा करना")], "mix": {"learning": 110, "exercise": 20, "social": 40, "reading": 20}, "shift": False,
        "events": [(("Study group", "पढ़ाई समूह"), 1, 16, "learning", False), (("Statistics exam", "सांख्यिकी परीक्षा"), 21, 10, "date", False)],
        "books": [("Naked Statistics", "Charles Wheelan", 120, 282)], "budgets": {"food": 6000, "transport": 1500, "leisure": 2000},
    },
    "rajesh": {
        "name": ("Rajesh", "राजेश"), "tz": "Asia/Kolkata", "currency": "INR", "hours": 20, "template": "retirement", "agents": ["harmony", "vital"],
        "ratings": {"physical": (6, 8, 9), "mental": (7, 8, 7), "career": (6, 6, 1), "financial": (8, 8, 6), "family": (6, 9, 9), "friendships": (5, 8, 8),
                    "learning": (5, 7, 6), "spirituality": (8, 9, 8), "recreation": (6, 8, 7), "community": (4, 8, 8), "discipline": (7, 7, 5), "environment": (8, 8, 5)},
        "goals": [
            (("Walk 5 km comfortably", "आराम से 5 किमी चलना"), "quarterly", "physical", "numeric", 60, {"v": (1.5, 3.4, 5), "unit": ("km", "किमी"), "hours": 4}),
            (("Teach mathematics at the library", "लाइब्रेरी में गणित पढ़ाना"), "annual", "community", "milestone", 120, {"ms": [("Speak to the librarian", "लाइब्रेरियन से बात करना"), ("Prepare four lessons", "चार पाठ तैयार करना"), ("Hold the first class", "पहली कक्षा लेना")], "done": 1, "hours": 3}),
            (("Learn to edit family videos", "परिवार के वीडियो बनाना सीखना"), "quarterly", "learning", "binary", 80, {"hours": 2}),
        ],
        "habits": [(("Morning walk", "सुबह की सैर"), "physical", range(7), .85, ("After tea", "चाय के बाद"), ("To the gate and back", "गेट तक जाकर लौटना")),
                   (("Call one friend or relative", "एक मित्र या रिश्तेदार को फ़ोन"), "friendships", (1, 3, 5), .7, ("After the evening news", "शाम के समाचार के बाद"), ("Send a voice note", "एक वॉइस संदेश भेजना"))],
        "tasks": [("Water the garden", "बगीचे में पानी देना"), ("Collect the library form", "लाइब्रेरी का फ़ॉर्म लाना")], "week": [("Plan the first lesson", "पहले पाठ की तैयारी")],
        "mix": {"exercise": 40, "family": 40, "hobby": 40, "service": 20, "reading": 30}, "shift": False,
        "events": [(("Video call with grandchildren", "नाती-पोतों से वीडियो कॉल"), 2, 18, "family", False), (("Health check", "स्वास्थ्य जाँच"), 9, 11, "health", False)],
        "books": [("Malgudi Days", "R. K. Narayan", 140, 256)], "budgets": {"health": 4000, "giving": 2000},
    },
    "aisha": {
        "name": ("Aisha", "आयशा"), "tz": "Europe/London", "currency": "GBP", "hours": 6, "template": "family", "agents": ["harmony", "momentum"],
        "ratings": {"physical": (4, 7, 7), "mental": (4, 8, 9), "career": (6, 8, 7), "financial": (6, 7, 7), "family": (7, 9, 10), "friendships": (4, 6, 5),
                    "learning": (5, 7, 5), "spirituality": (6, 8, 7), "recreation": (2, 6, 7), "community": (4, 5, 2), "discipline": (5, 6, 5), "environment": (5, 7, 5)},
        "goals": [
            (("Protect one evening a week for rest", "हफ़्ते की एक शाम आराम के लिए रखना"), "quarterly", "mental", "maintenance", 80, {"v": (None, 1, 1), "unit": ("evenings", "शामें"), "hours": 2}),
            (("Finish the project management course", "प्रोजेक्ट मैनेजमेंट कोर्स पूरा करना"), "annual", "career", "numeric", 150, {"v": (0, 4, 16), "unit": ("lessons", "पाठ"), "hours": 3}),
            (("Paint again", "फिर से चित्र बनाना"), "quarterly", "recreation", "binary", 70, {"hours": 2}),
        ],
        "habits": [(("Ten quiet minutes", "दस शांत मिनट"), "mental", (0, 1, 2, 3, 4), .6, ("After the school run", "बच्चों को स्कूल छोड़ने के बाद"), ("Three slow breaths", "तीन धीमी साँसें")),
                   (("Bedtime story", "सोने से पहले कहानी"), "family", range(7), .9, ("After bath time", "नहाने के बाद"), ("One page", "एक पन्ना"))],
        "tasks": [("Reply to the school form", "स्कूल के फ़ॉर्म का जवाब"), ("Lesson 5 while the children are at swimming", "बच्चों की तैराकी के दौरान पाठ 5"), ("Order paints", "रंग मँगाना")],
        "week": [("One evening off, phone away", "एक शाम छुट्टी, फ़ोन दूर")], "mix": {"work": 120, "family": 90, "learning": 15, "exercise": 12}, "shift": False,
        "events": [(("Swimming lesson", "तैराकी की कक्षा"), 1, 16, "family", False), (("Parents' evening", "अभिभावक बैठक"), 6, 18, "family", False), (("Zara's birthday", "ज़ारा का जन्मदिन"), 24, 15, "date", False)],
        "books": [("Quiet", "Susan Cain", 60, 352)], "budgets": {"food": 520, "family": 200, "leisure": 80},
    },
    "seeker": {"name": ("Sam", "समर"), "tz": "Europe/London", "currency": "GBP", "hours": None, "template": "growth", "agents": [], "ratings": {}, "goals": [],
               "habits": [], "tasks": [], "week": [], "mix": {}, "shift": False, "events": [], "books": [], "budgets": {}},
}  # fmt: skip


class Start(BaseModel):
    persona: Literal["anurag", "priya", "rajesh", "aisha", "seeker"]
    locale: str = "en-GB"


@router.post("", status_code=201)
def start_demo(db: Db, body: Start, request: Request, response: Response) -> dict[str, Any]:
    if not get_settings().demo_enabled:
        raise ApiError(403, "demo_off")
    rate_limit(db, f"demo:{client_ip(request)}", 20, 3600)
    p = PERSONAS[body.persona]
    lang = 1 if body.locale == "hi-IN" else 0
    # The stored password is not a hash of anything, so no password can ever match it.
    user = create_account(db, f"{secrets.token_hex(8)}@demo.invalid", "!", demo=True, name=p["name"][lang], locale=body.locale, timezone=p["tz"])
    me = Ctx.load(db, user.id)
    seed(me, p, lang)
    start_session(db, user, request, response, hours=24)
    return {"ok": True, "go": "/goals/direction" if body.persona == "seeker" else "/today"}


def seed(me: Ctx, p: dict[str, Any], lang: int) -> None:
    rnd = random.Random(7)
    db, uid, today = me.db, me.user.id, me.today
    me.profile.currency, me.profile.weekly_hours = p["currency"], p["hours"]
    me.profile.onboarded_at = m.now()
    dims = {d.key: d for d in me.all(m.Dimension)}
    apply_template(me, p["template"])

    for ago in (95, 62, 33, 4) if p["ratings"] else ():
        a = m.Assessment(user_id=uid, date=today - timedelta(days=ago))
        db.add(a)
        db.flush()
        for i, (k, (now_, want, weight)) in enumerate(p["ratings"].items()):
            past = now_ if ago == 4 else max(1, min(10, now_ - ((i + ago) % 3 - (1 if k in ("family", "recreation") else 0))))
            dims[k].rating, dims[k].desired, dims[k].weight = now_, want, weight
            db.add(m.AssessmentRating(user_id=uid, assessment_id=a.id, dimension_id=dims[k].id, rating=past, desired=want, weight=weight))

    parent = None
    for title, level, dim, kind, due, x in p["goals"]:
        v = x.get("v", (None, None, None))
        g = m.Goal(user_id=uid, title=title[lang], level=level, dimension_id=dims[dim].id, kind=kind, baseline=v[0], current=v[1], target=v[2],
                   unit=x.get("unit", ("", ""))[lang], weekly_hours=x.get("hours"), start_date=today - timedelta(days=70),
                   target_date=today + timedelta(days=due), parent_id=parent, source="demo")  # fmt: skip
        db.add(g)
        db.flush()
        parent = g.id if kind == "direction" else parent
        for i, t in enumerate(x.get("ms", [])):
            db.add(m.Milestone(user_id=uid, goal_id=g.id, title=t[lang], position=i, due=today + timedelta(days=round(due * (i + 1) / len(x["ms"])) - (40 if i < x["done"] else 0)),
                               done_on=today - timedelta(days=20 - 9 * i) if i < x["done"] else None))  # fmt: skip
        if kind == "numeric":
            for i in range(6):
                value = round(v[0] + (v[1] - v[0]) * i / 5, 1)
                db.add(m.GoalUpdate(user_id=uid, goal_id=g.id, date=today - timedelta(days=65 - 13 * i), value=value))
        if kind == "maintenance":
            for i in range(12):
                db.add(m.GoalUpdate(user_id=uid, goal_id=g.id, date=today - timedelta(days=2 * i), value=v[2] + rnd.choice((0, 0, .5, -1))))

    away = {today - timedelta(days=n) for n in (38, 39, 40, 41)}  # a few days with nothing recorded, as in real life
    for n, (title, dim, days, rate, cue, small) in enumerate(p["habits"]):
        h = m.Habit(user_id=uid, title=title[lang], dimension_id=dims[dim].id, days=list(days), cue=cue[lang], minimum=small[lang],
                    start_date=today - timedelta(days=80), position=n)  # fmt: skip
        db.add(h)
        db.flush()
        for i in range(1, 81):
            d = today - timedelta(days=i)
            if d.weekday() not in days or d in away:
                continue
            slipping = p["shift"] and dim == "family" and i < 12
            roll = rnd.random()
            status = "missed" if slipping else "done" if roll < rate - .1 else "small" if roll < rate else "rest" if roll > .95 else "missed"
            db.add(m.HabitLog(user_id=uid, habit_id=h.id, date=d, status=status))

    if p["mix"]:
        for i in range(1, 91):
            d = today - timedelta(days=i)
            if d in away:
                continue
            sleep = round(max(4.5, min(9, rnd.gauss(6.9, .8))), 1)
            energy = max(1, min(5, round(sleep - 3.6 + rnd.gauss(0, .5))))
            db.add(m.Checkin(user_id=uid, date=d, sleep_hours=sleep, energy=energy, mood=max(1, min(5, round((energy + rnd.gauss(3.4, .8)) / 2))),
                             water_ml=rnd.choice((1250, 1500, 1750, 2000, 2250)), started_at=datetime.combine(d, time(8), UTC)))  # fmt: skip
            for kind, minutes in p["mix"].items():
                if kind == "work" and d.weekday() > 4 or rnd.random() < .35:
                    continue
                factor = 1.0
                if p["shift"] and i <= 14:
                    factor = 1.5 if kind == "work" else .3 if kind == "family" else 1
                hour = {"learning": rnd.choice((7, 7, 8, 9, 20)), "work": 10, "exercise": 13, "reading": rnd.choice((7, 8, 21)), "family": 18}.get(kind, 16)
                dim = {"work": "career", "learning": "learning", "exercise": "physical", "reading": "learning", "family": "family",
                       "social": "friendships", "hobby": "recreation", "service": "community"}[kind]  # fmt: skip
                db.add(m.Activity(user_id=uid, kind=kind, date=d, hour=hour, minutes=max(5, round(minutes * factor * rnd.uniform(.6, 1.4) / 5) * 5),
                                  dimension_id=dims[dim].id, distance_km=None))  # fmt: skip

    for i, t in enumerate(p["tasks"]):
        db.add(m.Task(user_id=uid, title=t[lang], date=today, top=i < 2, source="demo"))
        db.add(m.Task(user_id=uid, title=t[lang], date=today - timedelta(days=3 + i), done_at=m.now() - timedelta(days=3 + i), top=i < 2, source="demo"))
    monday = today - timedelta(days=today.weekday())
    db.add_all(m.Task(user_id=uid, title=t[lang], date=monday, scope="week", source="demo") for t in p["week"])
    for title, ahead, hour, cat, outdoor in p["events"]:
        begins = datetime.combine(today + timedelta(days=ahead), time(hour), me.tz)
        db.add(m.Event(user_id=uid, title=title[lang], starts_at=begins, ends_at=begins + timedelta(hours=2), category=cat, outdoor=outdoor, countdown=cat == "date"))
    for title, author, progress, total in p["books"]:
        db.add(m.LearningItem(user_id=uid, title=title, author=author, status="active", progress=progress, total=total))
    start = date(today.year, today.month, 1)
    for i, (cat, limit) in enumerate(p["budgets"].items()):
        db.add(m.Budget(user_id=uid, category=cat, monthly_limit=limit))
        for j in range(3):
            day = min(today, start + timedelta(days=2 + i * 3 + j * 6))
            db.add(m.Transaction(user_id=uid, date=day, category=cat, amount=round(limit * rnd.uniform(.12, .3), 2)))
    if p["mix"]:
        db.add(m.JournalEntry(user_id=uid, date=today - timedelta(days=2), kind="gratitude", body=tr(me.locale, "demo.gratitude")))
        db.add(m.JournalEntry(user_id=uid, date=today - timedelta(days=5), kind="journal", title=tr(me.locale, "demo.journal_title"), body=tr(me.locale, "demo.journal_body")))

    from .agent_runner import built_in, gather
    from .agents import AgentIn, from_template

    db.flush()
    for key in p["agents"]:
        spec = AgentIn(**from_template(key, me.locale))
        a = m.Agent(user_id=uid, id=uuid.uuid4(), **{**spec.model_dump(), "timezone": p["tz"], "use_ai": False, "status": "paused", "tested_at": m.now()})
        db.add(a)
        db.flush()
        if key in ("orbit", "vital", "harmony", "wisdom"):  # a real run of the built-in engine on the sample data
            db.add(m.AgentRun(user_id=uid, agent_id=a.id, trigger="manual", status="done", engine="built-in", scopes=a.scopes,
                              output=built_in(me, a, gather(me, a)), finished_at=m.now()))  # fmt: skip
    db.commit()
    if p["mix"]:
        from .reports import generate

        generate(me, "weekly", today - timedelta(days=7))
