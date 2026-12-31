import os
import secrets
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    database_url: str = "postgresql+psycopg://lifeorbit@localhost:5432/lifeorbit"
    database_password_file: str | None = None
    data_dir: Path = Path("./data")
    secret_key: str | None = None
    previous_secret_keys: str = ""

    edition: str = "personal"
    allow_registration: bool | None = None
    demo_enabled: bool = True
    # When set, the first account can be created only with this code. Use it when setting up on a public address.
    setup_code: str | None = None
    # Runs the worker inside the API process, to fit one small cloud instance. Otherwise run `python -m app.scheduling`.
    worker_in_api: bool = False
    public_url: str = "http://localhost:3000"
    session_days: int = 30
    default_locale: str = "en-GB"

    # Custom AI endpoints on a private network (Ollama, LM Studio). Off by default in the Community Edition,
    # where one user could otherwise reach the host's internal services.
    allow_private_ai_endpoints: bool | None = None
    allow_private_feeds: bool = False

    weather_url: str = "https://api.open-meteo.com/v1/forecast"
    geocoding_url: str = "https://geocoding-api.open-meteo.com/v1/search"

    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    smtp_tls: bool = True

    rate_limit_enabled: bool = True

    @field_validator("edition")
    @classmethod
    def known_edition(cls, v: str) -> str:
        if v not in ("personal", "community"):
            raise ValueError("EDITION must be 'personal' or 'community'")
        return v

    @property
    def registration_open(self) -> bool:
        return self.allow_registration if self.allow_registration is not None else self.edition == "community"

    @property
    def private_ai_allowed(self) -> bool:
        if self.allow_private_ai_endpoints is not None:
            return self.allow_private_ai_endpoints
        return self.edition == "personal"

    @property
    def cookie_secure(self) -> bool:
        return self.public_url.startswith("https://")

    @property
    def sqlalchemy_url(self) -> str:
        url = self.database_url
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                url = "postgresql+psycopg://" + url[len(prefix) :]
        if self.database_password_file:
            from sqlalchemy.engine import make_url

            password = Path(self.database_password_file).read_text().strip()
            return make_url(url).set(password=password).render_as_string(hide_password=False)
        return url

    def master_key(self) -> str:
        """The key that protects sensitive columns. Generated once and kept in the data volume if not supplied."""
        if self.secret_key:
            if len(self.secret_key) < 32:
                raise ValueError("SECRET_KEY must be at least 32 characters. Generate one with: openssl rand -hex 32")
            return self.secret_key
        path = self.data_dir / "secret.key"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        try:
            # O_EXCL: the API and the worker may start together, and only one may create the key.
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            return path.read_text().strip()
        with os.fdopen(fd, "w") as f:
            key = secrets.token_hex(32)
            f.write(key)
        return key


@lru_cache
def get_settings() -> Settings:
    return Settings()
