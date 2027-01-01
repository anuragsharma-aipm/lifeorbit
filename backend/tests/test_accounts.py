import json

import pyotp
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import app

from .conftest import Person


def test_first_account_is_admin_and_others_are_not(me, other):
    assert me.get("/profile")["user"]["role"] == "admin"
    assert other.get("/profile")["user"]["role"] == "user"
    other.get("/admin/overview", expect=403)
    assert len(me.get("/admin/overview")["users"]) == 2


def test_personal_edition_closes_after_setup(me, settings):
    settings.edition = "personal"
    r = TestClient(app, headers={"X-LifeOrbit": "1"}).post("/api/v1/auth/register", json={"email": "x@example.com", "password": "a long password 1"})
    assert r.json()["error"]["code"] == "registration_closed"


def test_everything_personal_needs_a_session(me):
    anonymous = TestClient(app, headers={"X-LifeOrbit": "1"})
    open_paths = {"/api/v1/status", "/api/v1/auth/register", "/api/v1/auth/login", "/api/v1/demo"}
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            if path in open_paths:
                continue
            url = path.replace("{day}", "2026-01-01").replace("{fmt}", "md").replace("{name}", "tasks")
            while "{" in url:
                url = url[: url.index("{")] + "00000000-0000-0000-0000-000000000000" + url[url.index("}") + 1 :]
            r = anonymous.request(method.upper(), url)
            assert r.status_code == 401, f"{method} {path} gave {r.status_code}"
            checked += 1
    assert checked > 100


def test_changes_need_the_header(me):
    me.http.headers.pop("X-LifeOrbit")
    assert me.http.post("/api/v1/tasks", json={}).status_code == 403


def test_wrong_password_and_weak_password(me):
    r = TestClient(app, headers={"X-LifeOrbit": "1"})
    assert r.post("/api/v1/auth/login", json={"email": "a@example.com", "password": "nope"}).status_code == 401
    for bad in ("short", "aaaaaaaaaaaa", "password123"):
        assert r.post("/api/v1/auth/register", json={"email": "c@example.com", "password": bad}).status_code == 422


def test_rate_limit(me, settings):
    settings.rate_limit_enabled = True
    c = TestClient(app, headers={"X-LifeOrbit": "1"})
    codes = [c.post("/api/v1/auth/login", json={"email": "a@example.com", "password": "nope"}).status_code for _ in range(11)]
    assert codes[-1] == 429 and codes[0] == 401


def test_two_factor(me):
    secret = me.post("/auth/2fa/start", {"password": me.password})["secret"]
    codes = me.post("/auth/2fa/enable", {"code": pyotp.TOTP(secret).now()})["recovery_codes"]
    c = TestClient(app, headers={"X-LifeOrbit": "1"})
    login = {"email": "a@example.com", "password": me.password}
    assert c.post("/api/v1/auth/login", json=login).json() == {"ok": False, "needs_code": True}
    assert c.post("/api/v1/auth/login", json={**login, "code": pyotp.TOTP(secret).now()}).status_code == 401  # already used once
    assert c.post("/api/v1/auth/login", json={**login, "code": codes[0]}).json()["ok"]
    assert c.post("/api/v1/auth/login", json={**login, "code": codes[0]}).status_code == 401


def test_changing_the_password_ends_other_sessions(me):
    c = TestClient(app, headers={"X-LifeOrbit": "1"})
    c.post("/api/v1/auth/login", json={"email": "a@example.com", "password": me.password})
    me.post("/auth/password", {"current": me.password, "new": "another long phrase"})
    assert c.get("/api/v1/profile").status_code == 401
    me.get("/profile")


def test_one_person_cannot_reach_another(me, other):
    """Tries every record of one person with the other person's session."""
    today = me.today
    dim = me.dim("physical")
    goal = me.post("/goals", {"title": "Mine"})["id"]
    habit = me.post("/habits", {"title": "Mine"})["id"]
    ids = {
        "/tasks": me.post("/tasks", {"title": "Mine", "date": today})["id"],
        "/activities": me.post("/activities", {"kind": "work", "date": today, "minutes": 5})["id"],
        "/events": me.post("/events", {"title": "Mine", "starts_at": "2026-06-01T10:00:00Z"})["id"],
        "/journal": me.post("/journal", {"date": today, "body": "Mine"})["id"],
        "/learning": me.post("/learning", {"title": "Mine"})["id"],
        "/transactions": me.post("/transactions", {"date": today, "amount": 5})["id"],
        "/goals": goal, "/habits": habit, "/life/dimensions": dim,
        "/agents": me.post("/agents", {"name": "Mine"})["id"],
        "/reports": me.post("/reports", {"kind": "weekly"})["id"],
    }  # fmt: skip
    for path, id_ in ids.items():
        for method in ("GET", "PATCH", "PUT", "DELETE"):
            r = other.http.request(method, f"/api/v1{path}/{id_}", json={"title": "Stolen", "name": "x", "notes": {}})
            assert r.status_code in (404, 405, 422), f"{method} {path}: {r.status_code}"
            assert "Mine" not in r.text
    # Links to another person's records are refused as well.
    other.post("/tasks", {"title": "x", "date": today, "goal_id": goal}, expect=404)
    other.post("/goals", {"title": "x", "dimension_id": dim}, expect=404)
    other.post("/goals", {"title": "x", "dependencies": [goal]}, expect=404)
    other.call("PUT", f"/habits/{habit}/log", {"date": today, "status": "done"}, expect=404)
    other.post("/life/assessments", {"ratings": [{"dimension_id": dim, "rating": 1}]}, expect=404)
    for path in ("/tasks", "/goals", "/journal", "/transactions", "/events", "/learning", "/habits"):
        assert other.get(path) == []
    assert me.get(f"/goals/{goal}")["title"] == "Mine"


def test_private_text_is_encrypted_in_the_database(me, db):
    me.post("/journal", {"date": me.today, "title": "Secret title", "body": "Something private"})
    row = db.execute(text("select title, body from journal_entries")).one()
    assert "Secret" not in row.title and "private" not in row.body
    assert me.get("/journal/search?q=private")[0]["body"] == "Something private"


def test_deleting_the_account_removes_everything(me, other, db):
    me.post("/goals", {"title": "Mine"})
    me.post("/auth/delete-account", {"password": me.password}, expect=409)  # the last administrator, with others still here
    other.post("/tasks", {"title": "x", "date": other.today})
    other.post("/auth/delete-account", {"password": "wrong"}, expect=403)
    other.post("/auth/delete-account", {"password": other.password})
    other.get("/profile", expect=401)
    assert db.execute(text("select count(*) from tasks")).scalar() == 0
    me.post("/auth/delete-account", {"password": me.password})
    assert db.execute(text("select count(*) from users")).scalar() == 0


def test_an_administrator_can_suspend_but_not_read(me, other):
    uid = next(u["id"] for u in me.get("/admin/overview")["users"] if u["email"] == "b@example.com")
    me.call("PATCH", f"/admin/users/{uid}", {"is_active": False})
    other.get("/profile", expect=401)


def test_demo_accounts_are_separate(me):
    c = TestClient(app, headers={"X-LifeOrbit": "1"})
    for persona in ("anurag", "priya", "rajesh", "aisha", "seeker"):
        assert c.post("/api/v1/demo", json={"persona": persona, "locale": "hi-IN"}).status_code == 201
        today = c.get("/api/v1/today")
        assert today.status_code == 200, today.text
        assert len(c.get("/api/v1/goals").json()) == {"anurag": 6, "priya": 3, "rajesh": 3, "aisha": 3, "seeker": 0}[persona]
        assert c.get("/api/v1/analytics/summary").status_code == 200
    assert c.post("/api/v1/ai/providers", json={"type": "ollama"}).status_code == 403
    assert me.get("/goals") == []
    assert len(me.get("/admin/overview")["users"]) == 1


def test_hindi_account():
    p = Person("h@example.com", "hi-IN", "Asia/Kolkata")
    report = p.post("/reports", {"kind": "weekly"})
    assert "रेटिंग" in p.http.get(f"/api/v1/reports/{report['id']}/export/md").text


def test_the_server_owner_can_reset_a_forgotten_password(me):
    from app.cli import reset_password

    assert reset_password("nobody@example.org") is None
    email = me.get("/profile")["user"]["email"]
    password = reset_password(email.upper())
    me.get("/profile", expect=401)  # every device is signed out
    me.post("/auth/login", {"email": email, "password": password}, expect=200)


def test_a_setup_code_protects_the_first_account(settings):
    from fastapi.testclient import TestClient

    from app.main import app

    settings.setup_code = "blue heron"
    http = TestClient(app, headers={"X-LifeOrbit": "1"})
    body = {"email": "a@example.com", "password": "correct horse battery", "name": "", "locale": "en-GB", "timezone": "UTC"}
    assert http.get("/api/v1/status").json()["setup_code"] is True
    assert http.post("/api/v1/auth/register", json=body).json()["error"]["code"] == "setup_code_wrong"
    assert http.post("/api/v1/auth/register", json={**body, "setup_code": "blue heron"}).status_code == 201


def test_recovery_codes_are_not_a_plain_digest(me, db):
    """New codes are Argon2, and codes issued before that change still work."""
    from app.core.security import hash_token

    secret = me.post("/auth/2fa/start", {"password": me.password})["secret"]
    codes = me.post("/auth/2fa/enable", {"code": pyotp.TOTP(secret).now()})["recovery_codes"]
    stored = db.execute(text("select recovery_hashes from users where email = 'a@example.com'")).scalar_one()
    assert all(h.startswith("$argon2") for h in stored)
    assert not any(h == hash_token(c) for h, c in zip(stored, codes, strict=True))

    # An account that still holds the old kind of hash can sign in with it, once.
    old = "aaaaaa-bbbbbb"
    db.execute(text("update users set recovery_hashes = :h where email = 'a@example.com'"),
               {"h": json.dumps([hash_token(old)])})
    db.commit()
    c = TestClient(app, headers={"X-LifeOrbit": "1"})
    login = {"email": "a@example.com", "password": me.password}
    assert c.post("/api/v1/auth/login", json={**login, "code": old}).json()["ok"]
    assert c.post("/api/v1/auth/login", json={**login, "code": old}).status_code == 401
