import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pyotp
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from .. import __version__
from .. import models as m
from ..core.config import get_settings
from ..core.deps import Ctx, Db, Me
from ..core.errors import ApiError
from ..core.security import (
    SESSION_COOKIE,
    check_password_strength,
    client_ip,
    hash_password,
    hash_recovery_code,
    hash_token,
    new_recovery_code,
    rate_limit,
    recovery_code_matches,
    verify_password,
)

router = APIRouter(tags=["Identity"])

DEFAULT_DIMENSIONS = [
    "physical", "mental", "career", "financial", "family", "friendships",
    "learning", "spirituality", "recreation", "community", "discipline", "environment",
]  # fmt: skip


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)


class SignIn(Credentials):
    code: str | None = Field(None, max_length=20)


class Register(Credentials):
    setup_code: str = Field("", max_length=200)
    name: str = Field("", max_length=80)
    locale: str = "en-GB"
    timezone: str = "Europe/London"


def create_account(db: Session, email: str, password_hash: str, *, role: str = "user", demo: bool = False,
                   name: str = "", locale: str = "en-GB", timezone: str = "Europe/London") -> m.User:  # fmt: skip
    from .profile import valid_locale, valid_timezone

    user = m.User(email=email.lower(), password_hash=password_hash, role=role, is_demo=demo)
    db.add(user)
    db.flush()
    db.add(m.Profile(user_id=user.id, preferred_name=name, locale=valid_locale(locale), timezone=valid_timezone(timezone)))
    db.add_all(m.Dimension(user_id=user.id, key=k, position=i) for i, k in enumerate(DEFAULT_DIMENSIONS))
    db.flush()
    return user


def start_session(db: Session, user: m.User, request: Request, response: Response, hours: int | None = None) -> None:
    token = secrets.token_urlsafe(32)
    s = get_settings()
    life = timedelta(hours=hours) if hours else timedelta(days=s.session_days)
    agent = request.headers.get("user-agent", "")[:300]
    db.add(m.UserSession(user_id=user.id, token_hash=hash_token(token), user_agent=agent, expires_at=datetime.now(UTC) + life))
    db.commit()
    response.set_cookie(SESSION_COOKIE, token, max_age=int(life.total_seconds()), httponly=True, samesite="lax",
                        secure=s.cookie_secure, path="/")  # fmt: skip


def user_count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(m.User).where(m.User.is_demo.is_(False))) or 0


@router.get("/status")
def status(db: Db) -> dict[str, Any]:
    """Public facts the sign-in page needs. Contains nothing personal."""
    s = get_settings()
    db.execute(text("select 1"))
    beat = db.get(m.WorkerHeartbeat, 1)
    return {
        "version": __version__,
        "edition": s.edition,
        "needs_setup": user_count(db) == 0,
        "setup_code": bool(s.setup_code),
        "registration_open": s.registration_open,
        "demo_enabled": s.demo_enabled,
        "default_locale": s.default_locale,
        "database": True,
        "worker": bool(beat and (datetime.now(UTC) - beat.at).total_seconds() < 120),
        "email": bool(s.smtp_host),
    }


@router.post("/auth/register", status_code=201)
def register(db: Db, body: Register, request: Request, response: Response) -> dict[str, bool]:
    rate_limit(db, f"register:{client_ip(request)}", 10, 3600)
    # Serialise the first registration, so that two simultaneous requests cannot both become administrator.
    db.execute(text("select pg_advisory_xact_lock(724001)"))
    first = user_count(db) == 0
    if not first and not get_settings().registration_open:
        raise ApiError(403, "registration_closed")
    code = get_settings().setup_code
    if first and code and not secrets.compare_digest(body.setup_code.strip().encode(), code.strip().encode()):
        raise ApiError(403, "setup_code_wrong")
    check_password_strength(body.password, body.email)
    if db.scalar(select(m.User.id).where(m.User.email == body.email.lower())):
        raise ApiError(409, "email_in_use")
    user = create_account(db, body.email, hash_password(body.password), role="admin" if first else "user",
                          name=body.name.strip(), locale=body.locale, timezone=body.timezone)  # fmt: skip
    db.add(m.AuditLog(user_id=user.id, action="account_created", detail={}))
    start_session(db, user, request, response)
    return {"ok": True}


def check_second_factor(user: m.User, code: str) -> bool:
    code = code.replace(" ", "").lower()
    if user.totp_secret and code.isdigit():
        totp = pyotp.TOTP(user.totp_secret)
        step = int(datetime.now(UTC).timestamp()) // 30
        for candidate in (step, step - 1):
            if secrets.compare_digest(totp.at(candidate * 30), code):
                if user.totp_last_step is not None and candidate <= user.totp_last_step:
                    return False  # a code works once
                user.totp_last_step = candidate
                return True
        return False
    for stored in user.recovery_hashes:
        if recovery_code_matches(code, stored):
            user.recovery_hashes = [h for h in user.recovery_hashes if h != stored]
            return True
    return False


@router.post("/auth/login")
def login(db: Db, body: SignIn, request: Request, response: Response) -> dict[str, bool]:
    rate_limit(db, f"login-ip:{client_ip(request)}", 30, 900)
    rate_limit(db, f"login:{body.email.lower()}", 10, 900)
    user = db.scalar(select(m.User).where(m.User.email == body.email.lower(), m.User.is_demo.is_(False)))
    if not verify_password(body.password, user.password_hash if user else None) or not user or not user.is_active:
        raise ApiError(401, "wrong_credentials")
    if user.totp_enabled:
        if not body.code:
            return {"ok": False, "needs_code": True}
        if not check_second_factor(user, body.code):
            db.commit()
            raise ApiError(401, "wrong_code")
    db.add(m.AuditLog(user_id=user.id, action="signed_in", detail={}))
    start_session(db, user, request, response)
    return {"ok": True}


@router.post("/auth/logout")
def logout(me: Me, response: Response) -> dict[str, bool]:
    me.db.delete(me.db.get(m.UserSession, me.session_id))
    me.db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/auth/sessions")
def sessions(me: Me) -> list[dict[str, Any]]:
    rows = me.db.scalars(select(m.UserSession).where(m.UserSession.user_id == me.user.id, m.UserSession.expires_at > m.now())
                         .order_by(m.UserSession.last_seen_at.desc()))  # fmt: skip
    return [{"id": s.id, "user_agent": s.user_agent, "created_at": s.created_at, "last_seen_at": s.last_seen_at,
             "current": s.id == me.session_id} for s in rows]  # fmt: skip


@router.delete("/auth/sessions/{id}", status_code=204)
def end_session(me: Me, id: uuid.UUID) -> None:
    row = me.db.get(m.UserSession, id)
    if row and row.user_id == me.user.id:
        me.db.delete(row)
        me.audit("session_ended")
        me.db.commit()


class PasswordChange(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)


def confirm_password(me: Ctx, password: str) -> None:
    rate_limit(me.db, f"confirm:{me.user.id}", 10, 900)
    if not me.user.is_demo and not verify_password(password, me.user.password_hash):
        raise ApiError(403, "wrong_password")


@router.post("/auth/password")
def change_password(me: Me, body: PasswordChange) -> dict[str, bool]:
    if me.user.is_demo:
        raise ApiError(403, "not_in_demo")
    confirm_password(me, body.current)
    check_password_strength(body.new, me.user.email)
    me.user.password_hash = hash_password(body.new)
    for s in me.db.scalars(select(m.UserSession).where(m.UserSession.user_id == me.user.id, m.UserSession.id != me.session_id)):
        me.db.delete(s)
    me.audit("password_changed")
    me.db.commit()
    return {"ok": True}


class Password(BaseModel):
    password: str = Field(max_length=200)


@router.post("/auth/2fa/start")
def start_2fa(me: Me, body: Password) -> dict[str, str]:
    if me.user.is_demo:
        raise ApiError(403, "not_in_demo")
    confirm_password(me, body.password)
    if me.user.totp_enabled:
        raise ApiError(409, "already_enabled")
    me.user.totp_secret = pyotp.random_base32()
    me.db.commit()
    return {"secret": me.user.totp_secret,
            "uri": pyotp.TOTP(me.user.totp_secret).provisioning_uri(me.user.email, issuer_name="LifeOrbit")}  # fmt: skip


class Code(BaseModel):
    code: str = Field(max_length=20)


@router.post("/auth/2fa/enable")
def enable_2fa(me: Me, body: Code) -> dict[str, list[str]]:
    rate_limit(me.db, f"2fa:{me.user.id}", 10, 900)
    if not me.user.totp_secret or me.user.totp_enabled or not check_second_factor(me.user, body.code):
        raise ApiError(400, "wrong_code")
    codes = [new_recovery_code() for _ in range(8)]
    me.user.totp_enabled = True
    me.user.recovery_hashes = [hash_recovery_code(c) for c in codes]
    me.audit("two_factor_enabled")
    me.db.commit()
    return {"recovery_codes": codes}


@router.post("/auth/2fa/disable")
def disable_2fa(me: Me, body: Password) -> dict[str, bool]:
    confirm_password(me, body.password)
    me.user.totp_enabled, me.user.totp_secret, me.user.totp_last_step = False, None, None
    me.user.recovery_hashes = []
    me.audit("two_factor_disabled")
    me.db.commit()
    return {"ok": True}


@router.post("/auth/delete-account")
def delete_account(me: Me, body: Password, response: Response) -> dict[str, bool]:
    """Deletes the account and everything that belongs to it, including backups on disk."""
    confirm_password(me, body.password)
    if me.user.role == "admin" and user_count(me.db) > 1:
        others = select(func.count()).select_from(m.User).where(m.User.role == "admin", m.User.id != me.user.id, m.User.is_active)
        if not me.db.scalar(others):
            raise ApiError(409, "last_admin")
    from .data import delete_backups

    delete_backups(me.user.id)
    me.db.delete(me.user)
    me.db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}
