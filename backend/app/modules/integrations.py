"""Connections to outside services. All are optional, and each shows its real state."""

import hashlib
import html
import re
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal

import feedparser
import httpx
import icalendar
import recurring_ical_events
from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import delete, select

from .. import models as m
from ..core.config import get_settings
from ..core.crud import out_schema
from ..core.deps import Ctx, Me
from ..core.errors import ApiError
from ..core.net import safe_get

router = APIRouter(prefix="/integrations", tags=["Integrations"])
SubOut = out_schema(m.Subscription, "url")

SOON = ["microsoft_todo", "google_tasks", "notion", "todoist", "github", "telegram", "web_push", "fitbit", "garmin", "news_search"]
NEEDS_APP = ["apple_health", "health_connect"]


@router.get("")
def catalogue(me: Me) -> list[dict[str, Any]]:
    subs = me.all(m.Subscription)
    has = {k: any(s.kind == k and s.last_ok_at for s in subs) for k in ("rss", "ics")}

    def row(key: str, state: str, method: str = "") -> dict[str, str]:
        return {"key": key, "state": state, "method": method}

    on = {True: "connected", False: "disconnected"}
    return [
        row("weather", on[bool(me.profile.location)], "location"),
        row("rss", on[has["rss"]], "feed"),
        row("google_calendar", on[has["ics"]], "ics"),
        row("outlook_calendar", on[has["ics"]], "ics"),
        row("csv", "connected", "file"),
        row("email", "connected" if get_settings().smtp_host else "needs_setup", "server"),
        *[row(k, "coming_soon") for k in SOON],
        *[row(k, "needs_infrastructure") for k in NEEDS_APP],
    ]


# ---------------------------------------------------------------- feeds and calendars


class SubIn(BaseModel):
    kind: Literal["rss", "ics"]
    name: str = Field("", max_length=120)
    url: str = Field(min_length=8, max_length=2000)
    category: Literal["general", "work", "family", "health", "learning", "finance", "date"] = "general"


@router.get("/subscriptions", response_model=list[SubOut])
def subscriptions(me: Me) -> Any:
    return me.all(m.Subscription, order=m.Subscription.created_at)


@router.post("/subscriptions", response_model=SubOut, status_code=201)
def subscribe(me: Me, body: SubIn) -> Any:
    if len(me.all(m.Subscription)) >= 50:
        raise ApiError(409, "too_many_subscriptions", max=50)
    url = re.sub(r"^webcal://", "https://", body.url.strip(), flags=re.I)
    row = m.Subscription(user_id=me.user.id, kind=body.kind, name=body.name.strip(), url=url, category=body.category)
    me.db.add(row)
    me.db.flush()
    sync(me, row)  # raises, and nothing is saved, when the address does not work
    me.audit("source_added", kind=row.kind, name=row.name)
    me.db.commit()
    return row


@router.post("/subscriptions/{id}/refresh", response_model=SubOut)
def refresh(me: Me, id: uuid.UUID) -> Any:
    row = me.owned(m.Subscription, id)
    try_sync(me, row)
    return row


@router.delete("/subscriptions/{id}", status_code=204)
def unsubscribe(me: Me, id: uuid.UUID) -> None:
    row = me.owned(m.Subscription, id)
    me.audit("source_removed", kind=row.kind, name=row.name)
    me.db.delete(row)
    me.db.commit()


def try_sync(me: Ctx, row: m.Subscription) -> None:
    try:
        sync(me, row)
        row.last_error = None
    except ApiError as e:
        row.last_error = e.code
    except httpx.HTTPError:
        row.last_error = "source_unreachable"
    me.db.commit()


def sync(me: Ctx, row: m.Subscription) -> None:
    try:
        raw = safe_get(row.url, allow_private=get_settings().allow_private_feeds)
    except httpx.HTTPError as e:
        raise ApiError(502, "source_unreachable") from e
    (_sync_feed if row.kind == "rss" else _sync_calendar)(me, row, raw)
    row.last_ok_at = m.now()


def plain(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", text or ""))).strip()


def _sync_feed(me: Ctx, row: m.Subscription, raw: bytes) -> None:
    feed = feedparser.parse(raw)
    if not feed.entries and not feed.feed.get("title"):
        raise ApiError(422, "not_a_feed")
    row.name = row.name or plain(feed.feed.get("title", ""))[:120] or "Feed"
    known = set(me.db.scalars(select(m.FeedItem.guid).where(m.FeedItem.subscription_id == row.id)))
    for e in feed.entries[:50]:
        link = e.get("link", "")
        if not link.startswith(("http://", "https://")):
            continue
        guid = hashlib.sha256((e.get("id") or link).encode()).hexdigest()
        if guid in known:
            continue
        known.add(guid)
        when = e.get("published_parsed") or e.get("updated_parsed")
        me.db.add(m.FeedItem(user_id=me.user.id, subscription_id=row.id, guid=guid, title=plain(e.get("title", ""))[:400] or link[:400],
                             url=link[:2000], summary=plain(e.get("summary", ""))[:1200],
                             published_at=datetime(*when[:6], tzinfo=UTC) if when else None))  # fmt: skip


def _sync_calendar(me: Ctx, row: m.Subscription, raw: bytes) -> None:
    try:
        cal = icalendar.Calendar.from_ical(raw)
        start, end = me.today - timedelta(days=31), me.today + timedelta(days=180)
        found = recurring_ical_events.of(cal, skip_bad_series=True).between(start, end)
    except Exception as e:
        raise ApiError(422, "not_a_calendar") from e
    row.name = row.name or str(cal.get("X-WR-CALNAME", "") or "")[:120] or "Calendar"
    kept = {(e.external_uid, e.starts_at): (e.countdown, e.outdoor) for e in me.all(m.Event, m.Event.subscription_id == row.id)}
    me.db.execute(delete(m.Event).where(m.Event.subscription_id == row.id))

    def moment(v: date | datetime) -> datetime:
        if isinstance(v, datetime):
            return (v if v.tzinfo else v.replace(tzinfo=me.tz)).astimezone(UTC)
        return datetime.combine(v, time(), me.tz).astimezone(UTC)

    for e in found[:2000]:
        begin = e.get("DTSTART").dt
        finish = e.get("DTEND").dt if e.get("DTEND") else None
        uid = str(e.get("UID", ""))[:300]
        flags = kept.get((uid, moment(begin)), (False, False))
        me.db.add(m.Event(user_id=me.user.id, subscription_id=row.id, external_uid=uid, category=row.category,
                          title=str(e.get("SUMMARY", "") or "–")[:300], location=str(e.get("LOCATION", "") or "")[:200],
                          starts_at=moment(begin), ends_at=moment(finish) if finish else None,
                          all_day=not isinstance(begin, datetime), countdown=flags[0], outdoor=flags[1]))  # fmt: skip


# ---------------------------------------------------------------- weather


@router.get("/weather/places")
def places(me: Me, q: str) -> list[dict[str, Any]]:
    """Looks up a place name. Only the text typed here is sent."""
    try:
        r = httpx.get(get_settings().geocoding_url, params={"name": q[:80], "count": 6, "language": me.locale[:2]}, timeout=10)
        r.raise_for_status()
        rows = r.json().get("results") or []
    except (httpx.HTTPError, ValueError) as e:
        raise ApiError(502, "weather_unreachable") from e
    return [{"name": p["name"], "region": p.get("admin1", ""), "country": p.get("country", ""),
             "latitude": p["latitude"], "longitude": p["longitude"]} for p in rows]  # fmt: skip


class Place(BaseModel):
    name: str = Field(max_length=120)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


@router.put("/weather/place")
def set_place(me: Me, body: Place) -> dict[str, Any]:
    # Two decimals is about a kilometre: enough for weather, and less than an address.
    me.profile.location = {"name": body.name, "latitude": round(body.latitude, 2), "longitude": round(body.longitude, 2)}
    me.profile.weather_cache = None
    fetch_weather(me)
    me.audit("weather_on")
    me.db.commit()
    return weather_view(me)


@router.delete("/weather/place", status_code=204)
def clear_place(me: Me) -> None:
    me.profile.location = me.profile.weather_cache = None
    me.db.commit()


def fetch_weather(me: Ctx) -> None:
    p = me.profile.location
    if not p:
        return
    try:
        r = httpx.get(get_settings().weather_url, timeout=10, params={
            "latitude": p["latitude"], "longitude": p["longitude"], "timezone": me.profile.timezone, "forecast_days": 2,
            "current": "temperature_2m,weather_code", "hourly": "precipitation_probability,temperature_2m",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code"})  # fmt: skip
        r.raise_for_status()
        d = r.json()
        me.profile.weather_cache = {
            "fetched_at": m.now().isoformat(),
            "now": {"temperature": d["current"]["temperature_2m"], "code": d["current"]["weather_code"]},
            "days": [{"date": x, "high": hi, "low": lo, "rain": rn, "code": c} for x, hi, lo, rn, c in zip(
                *(d["daily"][k] for k in ("time", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "weather_code")),
                strict=True)],
            "hours": [{"time": t, "rain": rn, "temperature": tp} for t, rn, tp in zip(
                d["hourly"]["time"], d["hourly"]["precipitation_probability"], d["hourly"]["temperature_2m"], strict=True)],
        }  # fmt: skip
    except (httpx.HTTPError, KeyError, ValueError, TypeError) as e:
        raise ApiError(502, "weather_unreachable") from e


def cached_forecast(me: Ctx) -> dict[str, Any] | None:
    """The stored forecast, unless it is too old to be called current."""
    c = me.profile.weather_cache
    return c if c and m.now() - datetime.fromisoformat(c["fetched_at"]) < timedelta(hours=6) else None


def weather_view(me: Ctx) -> dict[str, Any]:
    if not me.profile.location:
        return {"state": "off"}
    c = cached_forecast(me)
    if not c:
        return {"state": "stale", "place": me.profile.location["name"]}
    return {"state": "ok", "place": me.profile.location["name"], **c}


@router.post("/weather/refresh")
def refresh_weather(me: Me) -> dict[str, Any]:
    fetch_weather(me)
    me.db.commit()
    return weather_view(me)
