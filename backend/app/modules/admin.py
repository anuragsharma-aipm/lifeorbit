import uuid
from datetime import timedelta
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import delete, func, select

from .. import models as m
from ..core.config import get_settings
from ..core.deps import Admin
from ..core.errors import ApiError, not_found

router = APIRouter(prefix="/admin", tags=["Administration"])


@router.get("/overview")
def overview(me: Admin) -> dict[str, Any]:
    """Accounts and system health. An administrator can never read anyone's personal records here."""
    s = get_settings()
    users = me.db.scalars(select(m.User).where(m.User.is_demo.is_(False)).order_by(m.User.created_at))
    seen = dict(me.db.execute(select(m.UserSession.user_id, func.max(m.UserSession.last_seen_at)).group_by(m.UserSession.user_id)).all())
    jobs = dict(me.db.execute(select(m.Job.status, func.count()).where(m.Job.run_at > m.now() - timedelta(days=7)).group_by(m.Job.status)).all())
    return {"edition": s.edition, "registration_open": s.registration_open, "jobs": jobs,
            "users": [{"id": u.id, "email": u.email, "role": u.role, "is_active": u.is_active, "created_at": u.created_at,
                       "last_seen_at": seen.get(u.id), "two_factor": u.totp_enabled} for u in users]}  # fmt: skip


class Access(BaseModel):
    is_active: bool


@router.patch("/users/{id}")
def set_access(me: Admin, id: uuid.UUID, body: Access) -> dict[str, bool]:
    user = me.db.get(m.User, id)
    if user is None:
        raise not_found()
    if user.id == me.user.id:
        raise ApiError(409, "not_yourself")
    user.is_active = body.is_active
    if not body.is_active:
        me.db.execute(delete(m.UserSession).where(m.UserSession.user_id == user.id))
    me.audit("user_access_changed", user=str(user.id), active=body.is_active)
    me.db.commit()
    return {"ok": True}
