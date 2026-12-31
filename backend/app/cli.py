"""Commands for whoever runs the server. `python -m app.cli reset-password someone@example.org`"""

import secrets
import sys

from sqlalchemy import delete, func, select

from . import models as m
from .core.db import session_factory
from .core.security import hash_password


def reset_password(email: str) -> str | None:
    """Sets a random password, turns off two-step sign-in and signs out every device. Returns the password."""
    with session_factory()() as db:
        user = db.scalar(select(m.User).where(func.lower(m.User.email) == email.strip().lower()))
        if user is None:
            return None
        password = "-".join(secrets.token_hex(3) for _ in range(3))
        user.password_hash = hash_password(password)
        user.totp_secret, user.totp_enabled, user.recovery_hashes = None, False, []
        db.execute(delete(m.UserSession).where(m.UserSession.user_id == user.id))
        db.add(m.AuditLog(user_id=user.id, action="password_changed", detail={"by": "server"}, at=m.now()))
        db.commit()
        return password


def main() -> None:
    match sys.argv[1:]:
        case ["reset-password", email]:
            password = reset_password(email)
            if password is None:
                sys.exit("No account uses that email address.")
            print(f"New password: {password}\nTwo-step sign-in is off. Sign in, then change the password in Settings.")
        case _:
            sys.exit("Usage: python -m app.cli reset-password someone@example.org")


if __name__ == "__main__":
    main()
