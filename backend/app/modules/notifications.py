import logging
import smtplib
import uuid
from email.message import EmailMessage
from typing import Any

from fastapi import APIRouter
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert

from .. import models as m
from ..core.config import get_settings
from ..core.crud import out_schema
from ..core.deps import Ctx, Me

router = APIRouter(prefix="/notifications", tags=["Notifications"])
Out = out_schema(m.Notification, "dedupe")
log = logging.getLogger("lifeorbit")


def notify(me: Ctx, key: str, params: dict[str, Any], href: str, dedupe: str | None = None) -> None:
    """Adds an in-app notification, unless this kind is switched off or this one already exists."""
    if (me.profile.notify or {}).get(key) is False:
        return
    q = insert(m.Notification).values(id=uuid.uuid4(), user_id=me.user.id, key=key, params=params, href=href, dedupe=dedupe, created_at=m.now())
    me.db.execute(q.on_conflict_do_nothing(index_elements=["user_id", "dedupe"]))


def send_email(me: Ctx, subject: str, body: str) -> bool:
    s = get_settings()
    if not s.smtp_host or me.user.is_demo:
        return False
    msg = EmailMessage()
    msg["Subject"] = " ".join(subject.split())
    msg["From"], msg["To"] = s.smtp_from or s.smtp_user or "lifeorbit@localhost", me.user.email
    msg.set_content(body)
    try:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=20) as server:
            if s.smtp_tls:
                server.starttls()
            if s.smtp_user:
                server.login(s.smtp_user, s.smtp_password or "")
            server.send_message(msg)
        return True
    except (OSError, smtplib.SMTPException) as e:
        log.warning("Email could not be sent: %s", type(e).__name__)
        return False


@router.get("")
def list_notifications(me: Me) -> dict[str, Any]:
    rows = me.all(m.Notification, order=m.Notification.created_at.desc(), limit=50)
    unread = me.db.scalar(select(func.count()).select_from(m.Notification).where(m.Notification.user_id == me.user.id, m.Notification.read_at.is_(None)))
    return {"unread": unread, "items": [Out.model_validate(r) for r in rows]}


@router.post("/read")
def mark_read(me: Me) -> dict[str, bool]:
    me.db.execute(update(m.Notification).where(m.Notification.user_id == me.user.id, m.Notification.read_at.is_(None)).values(read_at=m.now()))
    me.db.commit()
    return {"ok": True}
