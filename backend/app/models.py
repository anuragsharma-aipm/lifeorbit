"""Every table. Each personal table carries `user_id`, and only `owned()` in core/deps.py reads them by id."""

import uuid
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from .core.crypto import EncryptedJSON, EncryptedText
from .core.db import Base


def now() -> datetime:
    return datetime.now(UTC)


def pk() -> Mapped[uuid.UUID]:
    return mapped_column(primary_key=True, default=uuid.uuid4)


def ref(target: str, *, cascade: bool = False, index: bool = True, nullable: bool = True) -> Mapped[Any]:
    rule = "CASCADE" if cascade else "SET NULL"
    return mapped_column(ForeignKey(f"{target}.id", ondelete=rule), index=index, nullable=nullable)


TZ = DateTime(timezone=True)


class Owned:
    """Marks a table that belongs to one person. Used for access checks, export, restore and deletion."""

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(TZ, default=now)


# ---------------------------------------------------------------- identity


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = pk()
    email: Mapped[str] = mapped_column(String(320), unique=True)
    password_hash: Mapped[str]
    role: Mapped[str] = mapped_column(String(20), default="user")
    is_active: Mapped[bool] = mapped_column(default=True)
    is_demo: Mapped[bool] = mapped_column(default=False)
    totp_secret: Mapped[str | None] = mapped_column(EncryptedText)
    totp_enabled: Mapped[bool] = mapped_column(default=False)
    totp_last_step: Mapped[int | None]
    recovery_hashes: Mapped[list[str]] = mapped_column(JSONB, default=list)
    created_at: Mapped[datetime] = mapped_column(TZ, default=now)


class UserSession(Base):
    __tablename__ = "sessions"
    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_agent: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(TZ, default=now)
    last_seen_at: Mapped[datetime] = mapped_column(TZ, default=now)
    expires_at: Mapped[datetime] = mapped_column(TZ)


class RateHit(Base):
    __tablename__ = "rate_hits"
    id: Mapped[int] = mapped_column(primary_key=True)
    bucket: Mapped[str] = mapped_column(String(200))
    at: Mapped[datetime] = mapped_column(TZ, default=now)
    __table_args__ = (Index("ix_rate_hits_bucket_at", "bucket", "at"),)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(80))
    detail: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    at: Mapped[datetime] = mapped_column(TZ, default=now)


class Profile(Base):
    """User preferences. One row per account."""

    __tablename__ = "profiles"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    preferred_name: Mapped[str] = mapped_column(String(80), default="")
    locale: Mapped[str] = mapped_column(String(10), default="en-GB")
    timezone: Mapped[str] = mapped_column(String(64), default="Europe/London")
    country: Mapped[str] = mapped_column(String(2), default="")
    currency: Mapped[str] = mapped_column(String(3), default="GBP")
    theme: Mapped[str] = mapped_column(String(10), default="system")
    text_size: Mapped[str] = mapped_column(String(10), default="normal")
    reduced_motion: Mapped[bool] = mapped_column(default=False)
    detail_level: Mapped[str] = mapped_column(String(10), default="calm")
    coaching_style: Mapped[str] = mapped_column(String(20), default="gentle")
    weekly_hours: Mapped[float | None]
    water_goal_ml: Mapped[int] = mapped_column(default=2000)
    # Life stage, values, responsibilities, interests, challenges and aspirations: optional and personal.
    about: Mapped[dict[str, Any] | None] = mapped_column(EncryptedJSON, default=dict)
    balance_note: Mapped[str | None] = mapped_column(EncryptedText)
    onboarded_at: Mapped[datetime | None] = mapped_column(TZ)
    notify: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    reviews: Mapped[dict[str, Any]] = mapped_column(JSONB, default=lambda: {"weekly": True, "monthly": True})
    ai: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    retention: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    backup: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    location: Mapped[dict[str, Any] | None] = mapped_column(EncryptedJSON)
    weather_cache: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


# ---------------------------------------------------------------- life assessments


class Dimension(Owned, Base):
    __tablename__ = "dimensions"
    key: Mapped[str | None] = mapped_column(String(40))  # set for defaults, so their names follow the language
    name: Mapped[str] = mapped_column(String(80), default="")
    description: Mapped[str] = mapped_column(String(500), default="")
    position: Mapped[int] = mapped_column(default=0)
    weight: Mapped[int] = mapped_column(default=5)
    rating: Mapped[int | None]
    desired: Mapped[int | None]
    archived: Mapped[bool] = mapped_column(default=False)
    __table_args__ = (
        CheckConstraint("weight between 0 and 10"),
        CheckConstraint("rating between 1 and 10"),
        CheckConstraint("desired between 1 and 10"),
    )


class Assessment(Owned, Base):
    __tablename__ = "assessments"
    date: Mapped[date] = mapped_column(Date, index=True)
    note: Mapped[str | None] = mapped_column(EncryptedText)


class AssessmentRating(Owned, Base):
    __tablename__ = "assessment_ratings"
    assessment_id: Mapped[uuid.UUID] = ref("assessments", cascade=True, nullable=False)
    dimension_id: Mapped[uuid.UUID] = ref("dimensions", cascade=True, nullable=False)
    rating: Mapped[int]
    desired: Mapped[int | None]
    weight: Mapped[int]
    reflection: Mapped[str | None] = mapped_column(EncryptedText)
    __table_args__ = (UniqueConstraint("assessment_id", "dimension_id"),)


# ---------------------------------------------------------------- goals and habits


class Goal(Owned, Base):
    __tablename__ = "goals"
    parent_id: Mapped[uuid.UUID | None] = ref("goals")
    dimension_id: Mapped[uuid.UUID | None] = ref("dimensions")
    level: Mapped[str] = mapped_column(String(12), default="quarterly")
    title: Mapped[str] = mapped_column(String(200))
    motivation: Mapped[str] = mapped_column(Text, default="")
    kind: Mapped[str] = mapped_column(String(12), default="binary")
    baseline: Mapped[float | None] = mapped_column(Float)
    current: Mapped[float | None] = mapped_column(Float)
    target: Mapped[float | None] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(30), default="")
    maintain: Mapped[str] = mapped_column(String(10), default="at_least")
    measurement: Mapped[str] = mapped_column(Text, default="")
    start_date: Mapped[date | None] = mapped_column(Date)
    target_date: Mapped[date | None] = mapped_column(Date)
    resources: Mapped[str] = mapped_column(Text, default="")
    weekly_hours: Mapped[float | None] = mapped_column(Float)
    dependencies: Mapped[list[str]] = mapped_column(JSONB, default=list)
    obstacles: Mapped[str] = mapped_column(Text, default="")
    minimum_action: Mapped[str] = mapped_column(Text, default="")
    review_frequency: Mapped[str] = mapped_column(String(10), default="weekly")
    recovery_plan: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(10), default="active", index=True)
    source: Mapped[str] = mapped_column(String(12), default="user")
    completed_at: Mapped[datetime | None] = mapped_column(TZ)


class GoalUpdate(Owned, Base):
    __tablename__ = "goal_updates"
    goal_id: Mapped[uuid.UUID] = ref("goals", cascade=True, nullable=False)
    date: Mapped[date] = mapped_column(Date)
    value: Mapped[float | None] = mapped_column(Float)
    note: Mapped[str] = mapped_column(Text, default="")


class Milestone(Owned, Base):
    __tablename__ = "milestones"
    goal_id: Mapped[uuid.UUID] = ref("goals", cascade=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200))
    due: Mapped[date | None] = mapped_column(Date)
    done_on: Mapped[date | None] = mapped_column(Date)
    position: Mapped[int] = mapped_column(default=0)


class Habit(Owned, Base):
    __tablename__ = "habits"
    dimension_id: Mapped[uuid.UUID | None] = ref("dimensions")
    goal_id: Mapped[uuid.UUID | None] = ref("goals")
    title: Mapped[str] = mapped_column(String(160))
    cue: Mapped[str] = mapped_column(String(200), default="")  # "After I make tea": habit stacking
    minimum: Mapped[str] = mapped_column(String(200), default="")
    schedule: Mapped[str] = mapped_column(String(10), default="days")  # days | weekly
    days: Mapped[list[int]] = mapped_column(JSONB, default=lambda: [0, 1, 2, 3, 4, 5, 6])
    times_per_week: Mapped[int] = mapped_column(default=3)
    start_date: Mapped[date] = mapped_column(Date)
    paused_from: Mapped[date | None] = mapped_column(Date)
    paused_until: Mapped[date | None] = mapped_column(Date)
    archived: Mapped[bool] = mapped_column(default=False)
    position: Mapped[int] = mapped_column(default=0)


class HabitPause(Owned, Base):
    """Finished pauses, kept so that past consistency stays correct."""

    __tablename__ = "habit_pauses"
    habit_id: Mapped[uuid.UUID] = ref("habits", cascade=True, nullable=False)
    start: Mapped[date] = mapped_column(Date)
    end: Mapped[date] = mapped_column(Date)


class HabitLog(Owned, Base):
    __tablename__ = "habit_logs"
    habit_id: Mapped[uuid.UUID] = ref("habits", cascade=True, nullable=False)
    date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(8), default="done")  # done | small | missed | rest
    note: Mapped[str] = mapped_column(String(300), default="")
    __table_args__ = (UniqueConstraint("habit_id", "date"),)


# ---------------------------------------------------------------- daily activities and wellness


class Task(Owned, Base):
    __tablename__ = "tasks"
    goal_id: Mapped[uuid.UUID | None] = ref("goals")
    dimension_id: Mapped[uuid.UUID | None] = ref("dimensions")
    title: Mapped[str] = mapped_column(String(200))
    scope: Mapped[str] = mapped_column(String(6), default="day")  # day | week
    date: Mapped[date] = mapped_column(Date, index=True)  # for a week commitment, its Monday
    top: Mapped[bool] = mapped_column(default=False)
    minutes: Mapped[int | None]
    done_at: Mapped[datetime | None] = mapped_column(TZ)
    times_moved: Mapped[int] = mapped_column(default=0)
    source: Mapped[str] = mapped_column(String(12), default="user")


class Checkin(Owned, Base):
    __tablename__ = "checkins"
    date: Mapped[date] = mapped_column(Date)
    mood: Mapped[int | None]
    energy: Mapped[int | None]
    sleep_hours: Mapped[float | None] = mapped_column(Float)
    water_ml: Mapped[int | None]
    intention: Mapped[str | None] = mapped_column(EncryptedText)
    evening: Mapped[dict[str, Any] | None] = mapped_column(EncryptedJSON)
    started_at: Mapped[datetime | None] = mapped_column(TZ)
    closed_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (UniqueConstraint("user_id", "date"),)


class Activity(Owned, Base):
    """Time spent on something: movement, study, reading, family time, work."""

    __tablename__ = "activities"
    dimension_id: Mapped[uuid.UUID | None] = ref("dimensions")
    kind: Mapped[str] = mapped_column(String(12))
    title: Mapped[str] = mapped_column(String(160), default="")
    date: Mapped[date] = mapped_column(Date, index=True)
    hour: Mapped[int | None]
    minutes: Mapped[int]
    distance_km: Mapped[float | None] = mapped_column(Float)


class Event(Owned, Base):
    __tablename__ = "events"
    dimension_id: Mapped[uuid.UUID | None] = ref("dimensions")
    subscription_id: Mapped[uuid.UUID | None] = ref("subscriptions", cascade=True)
    external_uid: Mapped[str | None] = mapped_column(String(300))
    title: Mapped[str] = mapped_column(String(300))
    starts_at: Mapped[datetime] = mapped_column(TZ, index=True)
    ends_at: Mapped[datetime | None] = mapped_column(TZ)
    all_day: Mapped[bool] = mapped_column(default=False)
    category: Mapped[str] = mapped_column(String(12), default="general")
    outdoor: Mapped[bool] = mapped_column(default=False)
    countdown: Mapped[bool] = mapped_column(default=False)
    location: Mapped[str] = mapped_column(String(200), default="")


class JournalEntry(Owned, Base):
    __tablename__ = "journal_entries"
    date: Mapped[date] = mapped_column(Date, index=True)
    kind: Mapped[str] = mapped_column(String(10), default="journal")  # journal | gratitude | decision
    title: Mapped[str | None] = mapped_column(EncryptedText)
    body: Mapped[str] = mapped_column(EncryptedText)
    prompt: Mapped[str | None] = mapped_column(String(300))
    updated_at: Mapped[datetime] = mapped_column(TZ, default=now, onupdate=now)


class LearningItem(Owned, Base):
    __tablename__ = "learning_items"
    kind: Mapped[str] = mapped_column(String(8), default="book")  # book | course
    title: Mapped[str] = mapped_column(String(200))
    author: Mapped[str] = mapped_column(String(160), default="")
    status: Mapped[str] = mapped_column(String(10), default="planned")
    progress: Mapped[int] = mapped_column(default=0)
    total: Mapped[int | None]
    finished_on: Mapped[date | None] = mapped_column(Date)


class Transaction(Owned, Base):
    __tablename__ = "transactions"
    date: Mapped[date] = mapped_column(Date, index=True)
    kind: Mapped[str] = mapped_column(String(8), default="expense")
    amount: Mapped[float] = mapped_column(Float)
    category: Mapped[str] = mapped_column(String(40), default="other")
    note: Mapped[str] = mapped_column(String(200), default="")


class Budget(Owned, Base):
    __tablename__ = "budgets"
    category: Mapped[str] = mapped_column(String(40))
    monthly_limit: Mapped[float] = mapped_column(Float)
    __table_args__ = (UniqueConstraint("user_id", "category"),)


# ---------------------------------------------------------------- dashboards, insights, reviews


class Dashboard(Owned, Base):
    __tablename__ = "dashboards"
    name: Mapped[str] = mapped_column(String(80))
    template: Mapped[str] = mapped_column(String(20), default="custom")
    widgets: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    active: Mapped[bool] = mapped_column(default=False)


class SuggestionDecision(Owned, Base):
    __tablename__ = "suggestion_decisions"
    signature: Mapped[str] = mapped_column(String(200))
    decision: Mapped[str] = mapped_column(String(10))
    __table_args__ = (UniqueConstraint("user_id", "signature"),)


class Report(Owned, Base):
    __tablename__ = "reports"
    kind: Mapped[str] = mapped_column(String(8))  # weekly | monthly
    start: Mapped[date] = mapped_column(Date)
    end: Mapped[date] = mapped_column(Date)
    locale: Mapped[str] = mapped_column(String(10))
    content: Mapped[dict[str, Any]] = mapped_column(EncryptedJSON)
    notes: Mapped[dict[str, Any] | None] = mapped_column(EncryptedJSON, default=dict)
    __table_args__ = (UniqueConstraint("user_id", "kind", "start"),)


# ---------------------------------------------------------------- AI


class AIProvider(Owned, Base):
    __tablename__ = "ai_providers"
    type: Mapped[str] = mapped_column(String(30))
    name: Mapped[str] = mapped_column(String(80))
    base_url: Mapped[str] = mapped_column(String(500), default="")
    api_key: Mapped[str | None] = mapped_column(EncryptedText)
    model: Mapped[str] = mapped_column(String(200), default="")
    temperature: Mapped[float | None] = mapped_column(Float)
    max_output_tokens: Mapped[int] = mapped_column(default=4000)
    price_in: Mapped[float | None] = mapped_column(Float)  # per million tokens, in the provider's currency (USD)
    price_out: Mapped[float | None] = mapped_column(Float)
    capabilities: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    last_test: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class AIUsage(Owned, Base):
    """One row per call that left the app: who received it, what kind of data, and what it cost."""

    __tablename__ = "ai_usage"
    provider_name: Mapped[str] = mapped_column(String(80))
    provider_type: Mapped[str] = mapped_column(String(30))
    destination: Mapped[str] = mapped_column(String(200))
    local: Mapped[bool] = mapped_column(default=False)
    model: Mapped[str] = mapped_column(String(200))
    purpose: Mapped[str] = mapped_column(String(30))
    agent_id: Mapped[uuid.UUID | None] = ref("agents")
    categories: Mapped[list[str]] = mapped_column(JSONB, default=list)
    tokens_in: Mapped[int] = mapped_column(default=0)
    tokens_out: Mapped[int] = mapped_column(default=0)
    cost: Mapped[float | None] = mapped_column(Float)
    ok: Mapped[bool] = mapped_column(default=True)


class DiscoverySession(Owned, Base):
    __tablename__ = "discovery_sessions"
    mode: Mapped[str] = mapped_column(String(8))  # guided | ai
    status: Mapped[str] = mapped_column(String(10), default="open")
    messages: Mapped[list[dict[str, Any]]] = mapped_column(EncryptedJSON, default=list)
    plan: Mapped[dict[str, Any] | None] = mapped_column(EncryptedJSON)


class Agent(Owned, Base):
    __tablename__ = "agents"
    name: Mapped[str] = mapped_column(String(80))
    avatar: Mapped[str] = mapped_column(String(20), default="orbit")
    template: Mapped[str | None] = mapped_column(String(30))
    purpose: Mapped[str] = mapped_column(String(500), default="")
    personality: Mapped[str] = mapped_column(String(300), default="")
    instructions: Mapped[str] = mapped_column(Text, default="")
    knowledge: Mapped[str | None] = mapped_column(EncryptedText)
    provider_id: Mapped[uuid.UUID | None] = ref("ai_providers")
    model: Mapped[str] = mapped_column(String(200), default="")
    use_ai: Mapped[bool] = mapped_column(default=True)
    scopes: Mapped[list[str]] = mapped_column(JSONB, default=list)
    feed_ids: Mapped[list[str]] = mapped_column(JSONB, default=list)
    keywords: Mapped[list[str]] = mapped_column(JSONB, default=list)
    schedule: Mapped[dict[str, Any]] = mapped_column(JSONB, default=lambda: {"type": "manual"})
    timezone: Mapped[str] = mapped_column(String(64), default="Europe/London")
    output_format: Mapped[str] = mapped_column(String(12), default="briefing")
    max_words: Mapped[int] = mapped_column(default=300)
    notify_app: Mapped[bool] = mapped_column(default=True)
    notify_email: Mapped[bool] = mapped_column(default=False)
    memory: Mapped[bool] = mapped_column(default=False)
    may_propose: Mapped[bool] = mapped_column(default=False)
    monthly_cost_limit: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(8), default="draft")  # draft | active | paused
    tested_at: Mapped[datetime | None] = mapped_column(TZ)
    next_run_at: Mapped[datetime | None] = mapped_column(TZ, index=True)


class AgentRun(Owned, Base):
    __tablename__ = "agent_runs"
    agent_id: Mapped[uuid.UUID] = ref("agents", cascade=True, nullable=False)
    trigger: Mapped[str] = mapped_column(String(8))  # test | manual | schedule
    scheduled_for: Mapped[datetime | None] = mapped_column(TZ)
    status: Mapped[str] = mapped_column(String(8), default="queued")  # queued | running | done | failed
    engine: Mapped[str | None] = mapped_column(String(300))  # "built-in" or provider and model
    scopes: Mapped[list[str]] = mapped_column(JSONB, default=list)
    output: Mapped[str | None] = mapped_column(EncryptedText)
    sources: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    proposals: Mapped[list[dict[str, Any]] | None] = mapped_column(EncryptedJSON, default=list)
    tokens_in: Mapped[int] = mapped_column(default=0)
    tokens_out: Mapped[int] = mapped_column(default=0)
    cost: Mapped[float | None] = mapped_column(Float)
    error: Mapped[str | None] = mapped_column(String(80))
    error_detail: Mapped[str | None] = mapped_column(String(500))
    finished_at: Mapped[datetime | None] = mapped_column(TZ)
    # The guard against duplicate execution: one run per agent per scheduled time.
    __table_args__ = (UniqueConstraint("agent_id", "scheduled_for"),)


class AgentMemory(Owned, Base):
    __tablename__ = "agent_memories"
    agent_id: Mapped[uuid.UUID] = ref("agents", cascade=True, nullable=False)
    content: Mapped[str] = mapped_column(EncryptedText)


# ---------------------------------------------------------------- integrations, notifications, scheduling


class Subscription(Owned, Base):
    """An RSS or Atom feed, or a calendar published as an iCalendar address. The address may itself be a secret."""

    __tablename__ = "subscriptions"
    kind: Mapped[str] = mapped_column(String(4))  # rss | ics
    name: Mapped[str] = mapped_column(String(120))
    url: Mapped[str] = mapped_column(EncryptedText)
    category: Mapped[str] = mapped_column(String(12), default="general")
    last_ok_at: Mapped[datetime | None] = mapped_column(TZ)
    last_error: Mapped[str | None] = mapped_column(String(80))


class FeedItem(Owned, Base):
    __tablename__ = "feed_items"
    subscription_id: Mapped[uuid.UUID] = ref("subscriptions", cascade=True, nullable=False)
    guid: Mapped[str] = mapped_column(String(64))
    title: Mapped[str] = mapped_column(String(400))
    url: Mapped[str] = mapped_column(String(2000))
    summary: Mapped[str] = mapped_column(Text, default="")
    published_at: Mapped[datetime | None] = mapped_column(TZ, index=True)
    __table_args__ = (UniqueConstraint("subscription_id", "guid"),)


class Notification(Owned, Base):
    __tablename__ = "notifications"
    key: Mapped[str] = mapped_column(String(60))  # translated by the web app
    params: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    href: Mapped[str] = mapped_column(String(300), default="")
    dedupe: Mapped[str | None] = mapped_column(String(120))
    read_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (UniqueConstraint("user_id", "dedupe"),)


class Job(Base):
    """A durable queue in PostgreSQL. See docs/02-architecture.md for why there is no Redis."""

    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(30))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    dedupe: Mapped[str | None] = mapped_column(String(200), unique=True)
    status: Mapped[str] = mapped_column(String(8), default="queued")
    run_at: Mapped[datetime] = mapped_column(TZ, default=now)
    locked_until: Mapped[datetime | None] = mapped_column(TZ)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(String(500))
    finished_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (Index("ix_jobs_status_run_at", "status", "run_at"),)


class WorkerHeartbeat(Base):
    __tablename__ = "worker_heartbeat"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(TZ, default=now)


OWNED: list[type[Owned]] = [m for m in Owned.__subclasses__()]
__all__ = ["Boolean", "OWNED"] + [m.__name__ for m in OWNED]
