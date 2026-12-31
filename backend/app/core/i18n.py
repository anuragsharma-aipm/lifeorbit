"""Server-side translations, for text the server writes itself: reports, briefings, notifications and PDFs."""

import json
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any

LOCALES_DIR = Path(__file__).parent.parent / "locales"
DEFAULT = "en-GB"


@lru_cache
def _load(locale: str) -> dict[str, Any]:
    path = LOCALES_DIR / f"{locale}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def available() -> list[str]:
    return sorted(p.stem for p in LOCALES_DIR.glob("*.json"))


def _get(locale: str, key: str) -> Any:
    node: Any = _load(locale)
    for part in key.split("."):
        node = node.get(part) if isinstance(node, dict) else None
    return node


def tr(locale: str, key: str, **params: Any) -> str:
    n = params.get("n")
    for loc in (locale, DEFAULT):
        value = _get(loc, key)
        if isinstance(value, dict) and n is not None:
            # Hindi treats 0 and 1 as singular; English only 1.
            one = n in (0, 1) if loc.startswith("hi") else n == 1
            value = value.get("one" if one else "other", value.get("other"))
        if isinstance(value, str):
            return value.format(**params) if params else value
    return key


def fmt_date(locale: str, d: date, year: bool = False) -> str:
    months = _get(locale, "months") or _get(DEFAULT, "months")
    return f"{d.day} {months[d.month - 1]}" + (f" {d.year}" if year else "")


def num(value: float | int | None) -> str:
    if value is None:
        return "–"
    return f"{value:.1f}".rstrip("0").rstrip(".") if isinstance(value, float) else str(value)
