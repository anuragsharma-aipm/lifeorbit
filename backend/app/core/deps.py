import uuid
from datetime import UTC, date, datetime
from typing import Annotated, Any, TypeVar
from zoneinfo import ZoneInfo

from fastapi import Cookie, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .db import get_db
from .errors import ApiError, not_found
from .security import SESSION_COOKIE, hash_token

Db = Annotated[Session, Depends(get_db)]
T = TypeVar("T", bound=m.Owned)


class Ctx:
    """The signed-in person, their preferences and their local date."""

    def __init__(self, db: Session, user: m.User, profile: m.Profile, session_id: uuid.UUID | None = None) -> None:
        self.db, self.user, self.profile, self.session_id = db, user, profile, session_id

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.profile.timezone)

    @property
    def today(self) -> date:
        return datetime.now(self.tz).date()

    @property
    def locale(self) -> str:
        return self.profile.locale

    def owned(self, model: type[T], id_: uuid.UUID | str | None) -> T:
        """The only way to load a personal record by id. Another person's record looks like a missing one."""
        try:
            key = uuid.UUID(str(id_))
        except ValueError:
            raise not_found() from None
        row = self.db.scalar(select(model).where(model.id == key, model.user_id == self.user.id))
        if row is None:
            raise not_found()
        return row

    def all(self, model: type[T], *where: Any, order: Any = None, limit: int | None = None) -> list[T]:
        q = select(model).where(model.user_id == self.user.id, *where)
        if order is not None:
            q = q.order_by(*order) if isinstance(order, tuple) else q.order_by(order)
        return list(self.db.scalars(q.limit(limit) if limit else q))

    def audit(self, action: str, **detail: Any) -> None:
        self.db.add(m.AuditLog(user_id=self.user.id, action=action, detail=detail))

    @classmethod
    def load(cls, db: Session, user_id: uuid.UUID | str) -> "Ctx":
        user = db.get(m.User, uuid.UUID(str(user_id)))
        if user is None:
            raise not_found()
        profile = db.get(m.Profile, user.id)
        assert profile is not None
        return cls(db, user, profile)


def current(db: Db, token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None) -> Ctx:
    if not token:
        raise ApiError(401, "not_signed_in")
    now = datetime.now(UTC)
    row = db.execute(
        select(m.UserSession, m.User, m.Profile)
        .join(m.User, m.User.id == m.UserSession.user_id)
        .join(m.Profile, m.Profile.user_id == m.User.id)
        .where(m.UserSession.token_hash == hash_token(token), m.UserSession.expires_at > now, m.User.is_active)
    ).first()
    if row is None:
        raise ApiError(401, "not_signed_in")
    session, user, profile = row
    if (now - session.last_seen_at).total_seconds() > 300:
        session.last_seen_at = now
        db.commit()
    return Ctx(db, user, profile, session.id)


Me = Annotated[Ctx, Depends(current)]


def admin(me: Me) -> Ctx:
    if me.user.role != "admin":
        raise ApiError(403, "admin_only")
    return me


Admin = Annotated[Ctx, Depends(admin)]
