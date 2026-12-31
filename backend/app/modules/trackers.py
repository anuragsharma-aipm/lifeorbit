"""Learning, money and journal records."""

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator

from .. import models as m
from ..core.crud import crud, out_schema
from ..core.deps import Ctx, Me
from ..core.safety import shows_distress

router = APIRouter()


class LearningIn(BaseModel):
    kind: Literal["book", "course"] = "book"
    title: str = Field(min_length=1, max_length=200)
    author: str = Field("", max_length=160)
    status: Literal["planned", "active", "finished", "stopped"] = "planned"
    progress: int = Field(0, ge=0, le=100000)
    total: int | None = Field(None, ge=1, le=100000)
    finished_on: date | None = None


def _learning(me: Ctx, data: dict[str, Any], row: m.LearningItem | None) -> None:
    if data.get("status") == "finished" and not data.get("finished_on") and not (row and row.finished_on):
        data["finished_on"] = me.today
    if data.get("status") in ("planned", "active", "stopped"):
        data["finished_on"] = None


router.include_router(crud(m.LearningItem, LearningIn, "/learning", "Learning", m.LearningItem.created_at.desc(), _learning))

CATEGORIES = ["housing", "food", "transport", "bills", "health", "learning", "family", "leisure", "giving", "savings",
              "salary", "other"]  # fmt: skip


class TransactionIn(BaseModel):
    date: date
    kind: Literal["expense", "income"] = "expense"
    amount: float = Field(gt=0, le=1e9)
    category: str = Field("other", max_length=40)
    note: str = Field("", max_length=200)

    @field_validator("category")
    @classmethod
    def known(cls, v: str) -> str:
        if v not in CATEGORIES:
            raise ValueError("unknown_category")
        return v


class BudgetIn(BaseModel):
    category: str = Field(max_length=40)
    monthly_limit: float = Field(gt=0, le=1e9)

    @field_validator("category")
    @classmethod
    def known(cls, v: str) -> str:
        return TransactionIn.known(v)


def _budget(me: Ctx, data: dict[str, Any], row: m.Budget | None) -> None:
    if row is None:
        for old in me.all(m.Budget, m.Budget.category == data["category"]):
            me.db.delete(old)
        me.db.flush()


router.include_router(crud(m.Transaction, TransactionIn, "/transactions", "Money", (m.Transaction.date.desc(), m.Transaction.created_at.desc())))
router.include_router(crud(m.Budget, BudgetIn, "/budgets", "Money", m.Budget.category, _budget))


def money_month(me: Ctx) -> dict[str, Any]:
    start = me.today.replace(day=1)
    rows = me.all(m.Transaction, m.Transaction.date >= start, m.Transaction.date <= me.today)
    spent: dict[str, float] = {}
    for t in rows:
        if t.kind == "expense":
            spent[t.category] = round(spent.get(t.category, 0) + t.amount, 2)
    budgets = me.all(m.Budget, order=m.Budget.category)
    return {"spent": round(sum(spent.values()), 2), "income": round(sum(t.amount for t in rows if t.kind == "income"), 2),
            "by_category": spent, "currency": me.profile.currency,
            "budgets": [{"category": b.category, "limit": b.monthly_limit, "spent": spent.get(b.category, 0)} for b in budgets]}  # fmt: skip


@router.get("/money/month", tags=["Money"])
def month(me: Me) -> dict[str, Any]:
    return money_month(me)


# ---------------------------------------------------------------- journal

JournalOut = out_schema(m.JournalEntry)


class JournalIn(BaseModel):
    date: date
    kind: Literal["journal", "gratitude", "decision"] = "journal"
    title: str | None = Field(None, max_length=200)
    body: str = Field(min_length=1, max_length=50000)
    prompt: str | None = Field(None, max_length=300)


@router.post("/journal/check", tags=["Journal"])
def check_words(me: Me, body: dict[str, str]) -> dict[str, bool]:
    """Runs on this server only. Nothing is stored."""
    return {"support": shows_distress(body.get("text", "")[:50000])}


@router.get("/journal/search", response_model=list[JournalOut], tags=["Journal"])
def search(me: Me, q: str = "", kind: str = "") -> Any:
    """Entries are encrypted in the database, so the search happens here after decryption."""
    rows = me.all(m.JournalEntry, order=(m.JournalEntry.date.desc(), m.JournalEntry.created_at.desc()))
    words = q.lower().split()
    return [r for r in rows if (not kind or r.kind == kind)
            and all(w in f"{r.title or ''} {r.body}".lower() for w in words)][:200]  # fmt: skip


router.include_router(crud(m.JournalEntry, JournalIn, "/journal", "Journal", (m.JournalEntry.date.desc(), m.JournalEntry.created_at.desc())))
