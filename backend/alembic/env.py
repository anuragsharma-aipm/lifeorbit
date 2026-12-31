from alembic import context
from app import models  # noqa: F401
from app.core.crypto import EncryptedJSON, EncryptedText
from app.core.db import Base, engine


def render_item(type_, obj, autogen_context):
    # Encrypted columns are plain text to the database, so a migration must not depend on application code.
    if type_ == "type" and isinstance(obj, (EncryptedText, EncryptedJSON)):
        return "sa.Text()"
    return False


with engine().connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata, render_item=render_item)
    with context.begin_transaction():
        connection.exec_driver_sql("select pg_advisory_xact_lock(724000)")
        context.run_migrations()
