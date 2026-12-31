import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Request
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .. import models as m
from .config import get_settings
from .errors import ApiError

SESSION_COOKIE = "lifeorbit_session"
_hasher = PasswordHasher()  # Argon2id
# Checked when an account does not exist, so that sign-in takes the same time either way.
_DUMMY = _hasher.hash(secrets.token_hex(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: str | None) -> bool:
    try:
        _hasher.verify(hashed or _DUMMY, password)
        return hashed is not None
    except (VerifyMismatchError, InvalidHashError):
        return False


COMMON = {"password", "12345678", "qwerty", "lifeorbit", "letmein", "iloveyou", "admin", "welcome"}


def check_password_strength(password: str, email: str) -> None:
    low = password.lower()
    if len(password) < 10:
        raise ApiError(422, "password_too_short", min=10)
    if len(set(low)) < 5 or low.strip("0123456789!") in COMMON or low == email.lower():
        raise ApiError(422, "password_too_common")


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def client_ip(request: Request) -> str:
    # The web container is the only thing in front of the API, and it sets this header itself.
    return request.headers.get("x-lifeorbit-client", "") or (request.client.host if request.client else "unknown")


def rate_limit(db: Session, bucket: str, limit: int, seconds: int) -> None:
    if not get_settings().rate_limit_enabled:
        return
    since = datetime.now(UTC) - timedelta(seconds=seconds)
    db.execute(delete(m.RateHit).where(m.RateHit.bucket == bucket, m.RateHit.at < since))
    count = db.scalar(select(func.count()).select_from(m.RateHit).where(m.RateHit.bucket == bucket)) or 0
    if count >= limit:
        db.commit()
        raise ApiError(429, "too_many_attempts", minutes=max(1, seconds // 60))
    db.add(m.RateHit(bucket=bucket))
    db.commit()
