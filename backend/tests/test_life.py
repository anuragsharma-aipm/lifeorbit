from datetime import date, timedelta

from sqlalchemy import update

from app import models as m


def day(me, n=0):
    return (date.fromisoformat(me.today) + timedelta(days=n)).isoformat()


def test_wheel_update_and_history(me, db):
    a, b = me.dim("physical"), me.dim("family")
    r = me.post("/life/assessments", {"ratings": [{"dimension_id": a, "rating": 4, "desired": 8, "weight": 10}, {"dimension_id": b, "rating": 8, "desired": 9, "weight": 5}]})
    assert r["index"] == 53.3 and r["gap"] == 3.0
    db.execute(update(m.Assessment).values(date=date.today() - timedelta(days=40)))
    db.commit()
    r = me.post("/life/assessments", {"ratings": [{"dimension_id": a, "rating": 6, "reflection": "Sleeping better"}]})
    assert r["compare"]["month"]["ratings"][a] == 4
    points = me.get("/life/history")["points"]
    assert [p["ratings"][a] for p in points] == [4, 6]
    assert points[1]["ratings"][b] == 8
    assert me.get(f"/life/dimensions/{a}")["history"][-1]["reflection"] == "Sleeping better"


def test_dimensions_can_be_added_renamed_and_removed(me):
    new = me.post("/life/dimensions", {"name": "Music", "weight": 9})["id"]
    me.call("PATCH", f"/life/dimensions/{new}", {"name": "Tabla"})
    me.call("PATCH", f"/life/dimensions/{me.dim('community')}", {"archived": True})
    names = [d["name"] or d["key"] for d in me.get("/life")["dimensions"]]
    assert "Tabla" in names and "community" not in names and len(names) == 12


def test_goal_progress_and_links(me):
    g = me.post("/goals", {"title": "Lighter bag", "kind": "numeric", "baseline": 90, "target": 80, "unit": "kg"})
    assert g["progress"]["percent"] == 0
    assert me.post(f"/goals/{g['id']}/updates", {"value": 85})["progress"]["percent"] == 50
    child = me.post("/goals", {"title": "Child", "parent_id": g["id"], "dependencies": [g["id"]]})
    me.call("PATCH", f"/goals/{g['id']}", {"parent_id": child["id"]}, expect=422)
    me.call("PATCH", f"/goals/{g['id']}", {"dependencies": [child["id"]]}, expect=422)
    me.call("PATCH", f"/goals/{g['id']}", {"target": None}, expect=422)
    assert me.get("/goals/check")["blocked"][0]["waiting_for"] == ["Lighter bag"]
    me.call("DELETE", f"/goals/{g['id']}")
    assert me.get(f"/goals/{child['id']}")["dependencies"] == []


def test_milestones(me):
    g = me.post("/goals", {"title": "Move house", "kind": "milestone"})
    assert g["progress"]["percent"] is None
    me.post(f"/goals/{g['id']}/milestones", {"title": "Find a flat"})
    r = me.post(f"/goals/{g['id']}/milestones", {"title": "Pack"})
    r = me.call("PATCH", f"/goals/{g['id']}/milestones/{r['milestones'][0]['id']}", {"done": True})
    assert r["progress"]["percent"] == 50


def test_logging_a_habit_changes_the_analytics(me):
    h = me.post("/habits", {"title": "Walk", "start_date": day(me, -4)})["id"]
    before = me.get("/analytics/summary?period=year")["current"]["habits"]
    assert before["percent"] is None
    me.call("PUT", f"/habits/{h}/log", {"date": day(me, -2), "status": "done"})
    me.call("PUT", f"/habits/{h}/log", {"date": day(me, -1), "status": "missed"})
    r = me.call("PUT", f"/habits/{h}/log", {"date": me.today, "status": "small"})
    assert (r["completed"], r["eligible"], r["today"]) == (2, 3, "small")
    me.call("PUT", f"/habits/{h}/log", {"date": day(me, 1), "status": "done"}, expect=422)
    r = me.post(f"/habits/{h}/pause", {})
    assert r["paused"]
    assert not me.post(f"/habits/{h}/resume")["paused"]


def test_partial_update_keeps_other_fields(me):
    h = me.post("/habits", {"title": "Walk", "cue": "After lunch", "days": [0, 2]})
    r = me.call("PATCH", f"/habits/{h['id']}", {"title": "Long walk"})
    assert (r["title"], r["cue"], r["days"]) == ("Long walk", "After lunch", [0, 2])
    me.call("PATCH", f"/habits/{h['id']}", {"user_id": "x"}, expect=422)
    me.call("PATCH", f"/habits/{h['id']}", {"days": [9]}, expect=422)


def test_day_flow(me):
    for i in range(3):
        me.post("/tasks", {"title": f"T{i}", "date": me.today, "top": True})
    assert me.post("/tasks", {"title": "T4", "date": me.today, "top": True}, expect=409)["error"]["code"] == "three_priorities"
    t = me.get("/today")["tasks"][0]
    assert me.post(f"/tasks/{t['id']}/done")["done_at"]
    assert me.post(f"/tasks/{t['id']}/tomorrow")["date"] == day(me, 1)
    r = me.call("PATCH", f"/checkins/{me.today}", {"mood": 4, "energy": 3, "sleep_hours": 7.5, "intention": "Be patient", "start": True})
    assert r["mood"] == 4 and r["support"] is False
    r = me.call("PATCH", f"/checkins/{me.today}", {"evening": {"well": "Lunch", "grateful": "Rain"}, "close": True})
    r = me.call("PATCH", f"/checkins/{me.today}", {"evening": {"learned": "Rest helps"}, "close": True})
    assert r["evening"] == {"well": "Lunch", "grateful": "Rain", "learned": "Rest helps"} and r["mood"] == 4
    assert [j["body"] for j in me.get("/journal")] == ["Rain"]


def test_signs_of_distress_are_noticed_in_both_languages(me):
    for words in ("I want to end my life", "मैं जीना नहीं चाहता", "ab jeena nahi chahta"):
        assert me.post("/journal/check", {"text": words})["support"] is True
    for words in ("This deadline is killing me", "मैं थका हुआ हूँ", "I want to live by the sea"):
        assert me.post("/journal/check", {"text": words})["support"] is False


def test_suggestions_need_evidence(me):
    assert me.get("/insights") == []
    me.call("PATCH", "/profile", {"weekly_hours": 5})
    me.post("/goals", {"title": "A", "weekly_hours": 4})
    me.post("/goals", {"title": "B", "weekly_hours": 3})
    s = me.get("/insights")
    assert s[0]["key"] == "workload" and s[0]["params"] == {"need": 7.0, "have": 5.0} and len(s[0]["evidence"]["goals"]) == 2
    me.post("/insights/decide", {"signature": s[0]["signature"], "decision": "dismissed"})
    assert me.get("/insights") == []


def test_restart_suggestion_adds_the_smallest_step(me):
    h = me.post("/habits", {"title": "Run", "minimum": "Put on shoes", "start_date": day(me, -5)})["id"]
    for i in (1, 2, 3):
        me.call("PUT", f"/habits/{h}/log", {"date": day(me, -i), "status": "missed"})
    s = next(x for x in me.get("/insights") if x["key"] == "restart")
    me.post("/insights/decide", {"signature": s["signature"], "decision": "accepted"})
    assert [t["title"] for t in me.get("/today")["tasks"]] == ["Put on shoes"]


def test_pace_and_time_of_day(me):
    g = me.post("/goals", {"title": "Read", "kind": "numeric", "baseline": 0, "target": 100, "target_date": day(me, 10), "start_date": day(me, -30)})["id"]
    for i, v in ((-20, 5), (-10, 10), (0, 15)):
        me.post(f"/goals/{g}/updates", {"value": v, "date": day(me, i)})
    for i in range(9):
        me.post("/activities", {"kind": "learning", "date": day(me, -i), "minutes": 30, "hour": 8})
    keys = {s["key"] for s in me.get("/insights")}
    assert {"pace", "best_time"} <= keys


def test_dashboard(me):
    r = me.get("/dashboards")
    assert len(r["templates"]) == 10 and len(r["widgets"]) == 26
    d = next(x for x in r["dashboards"] if x["active"])
    me.call("PUT", f"/dashboards/{d['id']}", {"name": "Mine", "widgets": [{"type": "habits", "size": 4}, {"type": "news", "size": 1, "hidden": True}]})
    assert [w["type"] for w in me.get("/dashboards")["dashboards"][0]["widgets"]] == ["habits", "news"]
    me.call("PUT", f"/dashboards/{d['id']}", {"name": "x", "widgets": [{"type": "nope"}]}, expect=422)


def test_weekly_review_and_exports(me):
    me.post("/tasks", {"title": "Call the bank", "date": me.today, "scope": "week"})
    r = me.post("/reports", {"kind": "weekly"})
    assert "Call the bank" in next(s for s in r["content"]["sections"] if s["key"] == "missed")["lines"]
    me.call("PATCH", f"/reports/{r['id']}", {"notes": {"priority1": "Rest", "junk": "x"}})
    again = me.post("/reports", {"kind": "weekly"})
    assert again["id"] == r["id"] and again["notes"] == {"priority1": "Rest"}
    assert me.post(f"/reports/{r['id']}/plan-week")["added"] == 1
    assert me.post(f"/reports/{r['id']}/plan-week")["added"] == 0
    for fmt, start in (("pdf", b"%PDF"), ("md", b"# My Weekly"), ("json", b"{")):
        assert me.http.get(f"/api/v1/reports/{r['id']}/export/{fmt}").content.startswith(start)
    board = me.post("/reports", {"kind": "monthly"})
    assert any(s["key"] == "time" for s in board["content"]["sections"])


def test_guided_direction_works_without_ai(me):
    s = me.post("/direction", {})
    answers = ["Teaching", "Long meetings", "Write a book about my family", "Living near the hills. Calm.", "My parents", "Finish a health check and walk daily", "Walk on Saturday"]
    for a in answers:
        s = me.post(f"/direction/{s['id']}/answer", {"text": a})
    assert s["ready"]
    s = me.post(f"/direction/{s['id']}/plan")
    assert me.get("/goals") == []  # nothing exists until it is approved
    plan = s["plan"]
    assert [g["level"] for g in plan["goals"]] == ["vision", "annual", "quarterly", "weekly"]
    plan["goals"][1]["title"] = "Write one chapter"
    me.post(f"/direction/{s['id']}/approve", {"goals": plan["goals"][:3], "habits": []})
    goals = me.get("/goals")
    assert [g["title"] for g in goals][1] == "Write one chapter"
    assert goals[1]["parent_id"] == goals[0]["id"] and goals[2]["parent_id"] == goals[1]["id"]
    me.post(f"/direction/{s['id']}/approve", {"goals": plan["goals"]}, expect=409)
