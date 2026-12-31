import json
from datetime import date, timedelta
from pathlib import Path

import pytest

from app import models as m
from app.core.net import check_url
from app.modules.data import ORDER

from .conftest import add_ai


def fill(p):
    a = p.dim("physical")
    p.post("/life/assessments", {"ratings": [{"dimension_id": a, "rating": 5, "reflection": "ok"}]})
    g = p.post("/goals", {"title": "Parent", "dimension_id": a})["id"]
    p.post("/goals", {"title": "Child", "parent_id": g, "dependencies": [g]})
    h = p.post("/habits", {"title": "Walk", "goal_id": g})["id"]
    p.call("PUT", f"/habits/{h}/log", {"date": p.today, "status": "done"})
    p.post("/journal", {"date": p.today, "body": "निजी विचार"})
    p.post("/events", {"title": "Party", "starts_at": "2026-06-01T10:00:00Z"})
    p.post("/transactions", {"date": p.today, "amount": 12.5, "note": "=1+1"})
    p.post("/agents", {"name": "Bot", "scopes": ["goals"]})
    p.call("PATCH", f"/checkins/{p.today}", {"mood": 5, "evening": {"well": "Sun"}})


def upload(p, path, content, expect=200):
    r = p.http.post(f"/api/v1{path}", files={"file": ("f", content)})
    assert r.status_code == expect, r.text
    return r.json()


def test_every_personal_table_is_exported():
    assert set(ORDER) == set(m.OWNED)


def test_export_and_restore_into_another_account(me, other, fake):
    fill(me)
    add_ai(me, fake)
    raw = me.http.get("/api/v1/data/export").content
    assert b"sk-secret" not in raw and "निजी" in raw.decode()
    counts = upload(other, "/data/restore", raw)["restored"]
    assert counts["goals"] == 2
    goals = {g["title"]: g for g in other.get("/goals")}
    assert goals["Child"]["parent_id"] == goals["Parent"]["id"] and goals["Child"]["dependencies"] == [goals["Parent"]["id"]]
    assert goals["Parent"]["id"] not in [g["id"] for g in me.get("/goals")]
    assert goals["Parent"]["dimension_id"] == other.dim("physical")
    assert other.get("/habits/overview")[0]["today"] == "done"
    assert other.get("/journal")[0]["body"] == "निजी विचार"
    assert other.get("/ai/providers")[0]["has_key"] is False
    assert len(me.get("/goals")) == 2


def test_a_crafted_file_cannot_reach_another_account(me, other):
    fill(me)
    victim = me.get("/goals")[0]["id"]
    other.post("/tasks", {"title": "Mine", "date": other.today})
    data = json.loads(other.http.get("/api/v1/data/export").content)
    data["tables"]["tasks"][0]["goal_id"] = victim
    data["tables"]["tasks"][0]["user_id"] = "00000000-0000-0000-0000-000000000000"
    upload(other, "/data/restore", json.dumps(data))
    assert other.get("/tasks")[0]["goal_id"] is None
    data["tables"]["goal_updates"] = [{"id": "11111111-1111-1111-1111-111111111111", "goal_id": victim, "date": "2026-01-01", "value": 1, "note": ""}]
    upload(other, "/data/restore", json.dumps(data), expect=422)


@pytest.mark.parametrize("bad", ["", "[]", "{}", '{"format": "lifeorbit.export/v1", "tables": {"tasks": [{"id": "x"}]}}',
                                 '{"format": "lifeorbit.export/v1", "tables": {"tasks": [{"id": "11111111-1111-1111-1111-111111111111"}]}}'])
def test_a_broken_file_changes_nothing(me, bad):
    fill(me)
    upload(me, "/data/restore", bad, expect=422)
    assert len(me.get("/goals")) == 2 and me.get("/journal")[0]["body"] == "निजी विचार"


def test_backups_are_encrypted_and_restore(me):
    fill(me)
    name = me.post("/data/backups")["name"]
    files = list(Path("/tmp/lifeorbit-test-data/backups").rglob(name))
    assert files and b"Walk" not in files[0].read_bytes()
    for g in me.get("/goals"):
        me.call("DELETE", f"/goals/{g['id']}")
    me.post(f"/data/backups/{name}/restore")
    assert len(me.get("/goals")) == 2
    me.post("/data/backups/..%2F..%2Fsecret.key/restore", expect=404)
    me.post("/data/erase", {"password": me.password})
    assert me.get("/goals") == [] and me.get("/data/backups") == [] and len(me.get("/life")["dimensions"]) == 12


def test_csv(me):
    text = "date,kind,title,minutes\n2026-01-02,exercise,Walk,30\n2026-01-03,reading,Book,20\n"
    assert upload(me, "/data/csv/activities", text)["added"] == 2
    assert me.get("/activities")[0]["dimension_id"] == me.dim("learning")
    r = upload(me, "/data/csv/activities", text + "2026-01-04,nonsense,x,5\n", expect=422)
    assert r["error"] == {"code": "csv_row", "params": {"row": 4}} and len(me.get("/activities")) == 2
    upload(me, "/data/csv/checkins", "date,mood,sleep_hours\n2026-01-02,4,7.5\n")
    assert me.get("/checkins?days=800")[0]["sleep_hours"] == 7.5
    me.post("/transactions", {"date": me.today, "amount": 1, "note": "=HYPERLINK(1)"})
    assert "'=HYPERLINK" in me.http.get("/api/v1/data/csv/transactions").text


ICS = b"""BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:x\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Standup\r\nDTSTART;TZID=Europe/London:%s\r\nDTEND;TZID=Europe/London:%s\r\nRRULE:FREQ=DAILY;COUNT=5\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"""


def test_calendar_subscription(me, fake, settings):
    settings.allow_private_feeds = True
    start = date.today() + timedelta(days=1)
    fake.files["/cal"] = ("text/calendar", ICS % (f"{start:%Y%m%d}T090000".encode(), f"{start:%Y%m%d}T093000".encode()))
    s = me.post("/integrations/subscriptions", {"kind": "ics", "url": fake.url + "/cal", "category": "work"})
    events = me.get("/events")
    assert len(events) == 5 and events[0]["title"] == "Standup" and events[0]["category"] == "work"
    me.call("PATCH", f"/events/{events[0]['id']}", {"countdown": True})
    me.call("PATCH", f"/events/{events[0]['id']}", {"title": "x"}, expect=409)
    me.post(f"/integrations/subscriptions/{s['id']}/refresh")
    again = me.get("/events")
    assert len(again) == 5 and again[0]["countdown"]
    state = {i["key"]: i["state"] for i in me.get("/integrations")}
    assert state["google_calendar"] == "connected" and state["fitbit"] == "coming_soon"
    fake.files["/bad"] = ("text/html", b"<html>")
    assert me.post("/integrations/subscriptions", {"kind": "rss", "url": fake.url + "/bad"}, expect=422)["error"]["code"] == "not_a_feed"


def test_feeds_cannot_reach_the_internal_network(me, fake):
    r = me.post("/integrations/subscriptions", {"kind": "rss", "url": fake.url + "/feed"}, expect=422)
    assert r["error"]["code"] == "private_address"
    assert not fake.requests


def test_a_redirect_is_checked_again(monkeypatch):
    seen = []

    def check(url, *, allow_private=False):
        seen.append(url)
        return check_url(url, allow_private=allow_private)

    monkeypatch.setattr("app.core.net.check_url", check)
    with pytest.raises(Exception, match="private_address"):
        check("http://10.0.0.1/")


def test_weather_and_rain_warning(me, fake, settings):
    from datetime import datetime
    from zoneinfo import ZoneInfo

    tz = ZoneInfo("Europe/London")
    tomorrow = datetime.now(tz).date() + timedelta(days=1)
    hours = [f"{tomorrow}T{h:02d}:00" for h in range(24)]
    settings.weather_url = fake.url + "/forecast"
    fake.files["/forecast"] = ("application/json", json.dumps({
        "current": {"temperature_2m": 11.2, "weather_code": 61},
        "daily": {"time": [str(tomorrow)], "temperature_2m_max": [12], "temperature_2m_min": [6], "precipitation_probability_max": [80], "weather_code": [61]},
        "hourly": {"time": hours, "precipitation_probability": [80 if h < 12 else 10 for h in range(24)], "temperature_2m": [10] * 24}}).encode())
    w = me.call("PUT", "/integrations/weather/place", {"name": "Leeds", "latitude": 53.80081, "longitude": -1.54908})
    assert w["state"] == "ok" and w["now"]["temperature"] == 11.2
    assert "latitude=53.8&" in fake.requests[-1]["path"]  # rounded before it is sent
    at = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 9, tzinfo=tz)
    me.post("/events", {"title": "Walk", "starts_at": at.isoformat(), "outdoor": True})
    s = me.get("/insights")[0]
    assert s["key"] == "rain" and s["params"]["chance"] == 80 and s["params"]["drier"] == "12:00"


def test_weather_is_off_not_invented(me):
    assert me.get("/today")["weather"] == {"state": "off"}


def test_server_translations_match():
    base = json.loads(Path("app/locales/en-GB.json").read_text())

    def keys(d, prefix=""):
        out = {}
        for k, v in d.items():
            out |= keys(v, f"{prefix}{k}.") if isinstance(v, dict) else {prefix + k: v}
        return out

    import string

    def names(v):
        return {f for _, f, _, _ in string.Formatter().parse(v) if f} if isinstance(v, str) else len(v)

    for path in Path("app/locales").glob("*.json"):
        other = keys(json.loads(path.read_text()))
        assert set(other) == set(keys(base)), path
        for k, v in keys(base).items():
            assert names(other[k]) == names(v), f"{path}: {k}"


def test_a_feed_that_answers_with_an_error_is_explained(me, fake, settings):
    settings.allow_private_feeds = True
    r = me.post("/integrations/subscriptions", {"kind": "rss", "url": fake.url + "/missing.xml"}, expect=502)
    assert r["error"] == {"code": "source_error", "params": {"status": 404}}
