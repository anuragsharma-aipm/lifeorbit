"""The formulas behind every number. Pure functions with no database, so they are easy to test and to explain.

Shared rules:
* No information gives no result (None), never zero.
* Rest days and pauses are not eligible, so they cannot lower a score.
* Progress is limited to 0-100 for display, and the unlimited value is returned as well.
"""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta


@dataclass
class Progress:
    percent: float | None
    raw: float | None = None
    method: str = ""
    inputs: dict[str, float | int | str | None] = field(default_factory=dict)


def _clamp(v: float) -> float:
    return round(max(0.0, min(100.0, v)), 1)


def numeric_progress(baseline: float | None, current: float | None, target: float | None) -> Progress:
    """(current - baseline) / (target - baseline) x 100. The signs cancel, so decreasing targets need no special case."""
    inputs: dict[str, float | int | str | None] = {"baseline": baseline, "current": current, "target": target}
    if target is None or current is None:
        return Progress(None, None, "needs_values", inputs)
    base = baseline or 0.0
    if target == base:
        # Nothing to travel: the target is either already met or the goal needs a different baseline.
        done = current == target
        return Progress(100.0 if done else None, None, "baseline_equals_target", inputs)
    raw = (current - base) / (target - base) * 100
    return Progress(_clamp(raw), round(raw, 1), "numeric", inputs)


def milestone_progress(done: int, total: int) -> Progress:
    inputs: dict[str, float | int | str | None] = {"done": done, "total": total}
    if total == 0:
        return Progress(None, None, "no_milestones", inputs)
    return Progress(_clamp(done / total * 100), done / total * 100, "milestones", inputs)


def binary_progress(completed: bool) -> Progress:
    return Progress(100.0 if completed else 0.0, None, "binary", {"completed": int(completed)})


def maintenance_progress(values: Sequence[float], target: float | None, direction: str) -> Progress:
    """The share of recent readings that stayed on the right side of the target."""
    inputs: dict[str, float | int | str | None] = {"readings": len(values), "target": target, "direction": direction}
    if target is None or not values:
        return Progress(None, None, "no_readings", inputs)
    kept = sum(1 for v in values if (v >= target if direction == "at_least" else v <= target))
    inputs["kept"] = kept
    return Progress(_clamp(kept / len(values) * 100), None, "maintenance", inputs)


@dataclass
class Consistency:
    percent: float | None
    completed: int = 0
    eligible: int = 0
    rest: int = 0
    unknown: int = 0
    days: list[dict[str, str]] = field(default_factory=list)


def daterange(start: date, end: date) -> Iterable[date]:
    for i in range((end - start).days + 1):
        yield start + timedelta(days=i)


def monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def habit_consistency(
    *,
    schedule: str,
    days: Sequence[int],
    times_per_week: int,
    start: date,
    end: date,
    today: date,
    logs: dict[date, str],
    pauses: Sequence[tuple[date, date | None]] = (),
    active_days: set[date] | None = None,
) -> Consistency:
    """Completed scheduled occurrences / eligible scheduled occurrences x 100.

    A scheduled day with no entry counts as not done only when the person recorded something else that day.
    When nothing at all was recorded, the day is unknown and is left out.
    `active_days` is the set of days on which the person recorded anything.
    """
    active_days = active_days or set()
    result = Consistency(None)
    end = min(end, today)

    def paused(d: date) -> bool:
        return any(a <= d and (b is None or d <= b) for a, b in pauses)

    if schedule == "weekly":
        week = monday(start)
        while week <= end:
            span = [d for d in daterange(week, week + timedelta(days=6)) if start <= d <= end and not paused(d)]
            done = [d for d in span if logs.get(d) in ("done", "small")]
            rest = sum(1 for d in span if logs.get(d) == "rest")
            open_days = len(span) - rest
            # A part week (just started, paused, or rested) asks for a proportional number of times.
            wanted = min(times_per_week, round(times_per_week * open_days / 7) if open_days < 7 else times_per_week)
            result.rest += rest
            for d in span:
                if d in logs:
                    result.days.append({"date": d.isoformat(), "status": logs[d]})
            if week + timedelta(days=6) >= today:
                wanted = min(wanted, len(done))  # this week is not over, so only what is done counts
            elif wanted and not any(d in active_days or d in logs for d in span):
                result.unknown += wanted
                wanted = 0
            result.eligible += wanted
            result.completed += min(len(done), wanted)
            week += timedelta(days=7)
    else:
        for d in daterange(start, end):
            status = logs.get(d)
            if status is None:
                if d.weekday() not in days:
                    continue
                if paused(d):
                    status = "paused"
                elif d == today:
                    status = "open"
                else:
                    status = "missed" if d in active_days else "unknown"
            elif d.weekday() not in days and status not in ("done", "small"):
                continue
            result.days.append({"date": d.isoformat(), "status": status})
            if d.weekday() not in days:
                continue  # an extra session is shown, but it does not change the ratio
            if status in ("done", "small"):
                result.completed += 1
                result.eligible += 1
            elif status == "missed":
                result.eligible += 1
            elif status == "rest":
                result.rest += 1
            elif status == "unknown":
                result.unknown += 1
    if result.eligible:
        result.percent = _clamp(result.completed / result.eligible * 100)
    return result


def recovery_rate(days: Sequence[dict[str, str]]) -> tuple[int, int]:
    """Of the scheduled days that were missed, how many were followed by a completed one? Returns (recovered, missed)."""
    known = [d["status"] for d in days if d["status"] in ("done", "small", "missed")]
    pairs = [(a, b) for a, b in zip(known, known[1:], strict=False) if a == "missed"]
    return sum(1 for _, b in pairs if b != "missed"), len(pairs)


@dataclass
class Rated:
    rating: int | None
    desired: int | None
    weight: int


def satisfaction_index(items: Iterable[Rated]) -> float | None:
    """Sum(rating x weight) / Sum(weight) x 10, over rated life areas only."""
    rated = [i for i in items if i.rating is not None]
    total = sum(i.weight for i in rated)
    return round(sum(i.rating * i.weight for i in rated) / total * 10, 1) if total else None  # type: ignore[operator]


def alignment_gap(items: Iterable[Rated]) -> float | None:
    """Weighted average of the positive differences between desired and current ratings, in points out of 10."""
    known = [i for i in items if i.rating is not None and i.desired is not None]
    total = sum(i.weight for i in known)
    if not total:
        return None
    return round(sum(max(0, i.desired - i.rating) * i.weight for i in known) / total, 2)  # type: ignore[operator]


def pearson(xs: Sequence[float], ys: Sequence[float]) -> float | None:
    n = len(xs)
    if n < 3:
        return None
    mx, my = sum(xs) / n, sum(ys) / n
    sx, sy = sum((x - mx) ** 2 for x in xs), sum((y - my) ** 2 for y in ys)
    if sx == 0 or sy == 0:
        return None
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True)) / (sx * sy) ** 0.5


def projected_finish(points: Sequence[tuple[date, float]], target: float) -> date | None:
    """Least-squares line through the logged values. None when there is too little data or it is not moving closer."""
    if len({d for d, _ in points}) < 3:
        return None
    x0 = points[0][0]
    xs = [float((d - x0).days) for d, _ in points]
    ys = [v for _, v in points]
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    var = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True)) / var
    if slope == 0 or (target - ys[-1]) / slope < 0:
        return None
    days = (target - ys[-1]) / slope
    return points[-1][0] + timedelta(days=round(days)) if days < 3650 else None
