"""Encryption at rest for sensitive columns and backup files (AES-CBC with HMAC, through Fernet)."""

import base64
import json
from functools import lru_cache
from typing import Any

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy import Text
from sqlalchemy.types import TypeDecorator

from .config import get_settings


def _fernet(key: str) -> Fernet:
    derived = HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=b"lifeorbit/column/v1").derive(key.encode())
    return Fernet(base64.urlsafe_b64encode(derived))


@lru_cache
def cipher() -> MultiFernet:
    s = get_settings()
    old = [k.strip() for k in s.previous_secret_keys.split(",") if k.strip()]
    return MultiFernet([_fernet(k) for k in [s.master_key(), *old]])


def encrypt(value: str) -> str:
    return cipher().encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    try:
        return cipher().decrypt(value.encode()).decode()
    except InvalidToken as e:
        raise RuntimeError("Stored data could not be decrypted. SECRET_KEY has changed or secret.key was lost.") from e


class EncryptedText(TypeDecorator):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: Any) -> str | None:
        return None if value is None else encrypt(value)

    def process_result_value(self, value: str | None, dialect: Any) -> str | None:
        return None if value is None else decrypt(value)


class EncryptedJSON(TypeDecorator):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value: Any, dialect: Any) -> str | None:
        return None if value is None else encrypt(json.dumps(value, ensure_ascii=False))

    def process_result_value(self, value: str | None, dialect: Any) -> Any:
        return None if value is None else json.loads(decrypt(value))
