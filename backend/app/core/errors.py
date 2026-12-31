"""Errors carry a code, never a sentence. The web app translates the code, so nothing is hardcoded in English."""

from typing import Any


class ApiError(Exception):
    def __init__(self, status: int, code: str, /, **params: Any) -> None:
        super().__init__(code)
        self.status, self.code, self.params = status, code, params


def not_found() -> ApiError:
    return ApiError(404, "not_found")
