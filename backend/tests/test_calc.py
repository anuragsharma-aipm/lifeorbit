from datetime import date, timedelta

import pytest

from app.modules import calc
from app.modules.agent_runner import next_run

MON = date(2026, 6, 1)
D = timedelta(days=1)


@pytest.mark.parametrize(
    ("baseline", "current", "target", "expected"),
    [
        (0, 5, 10, 50.0),
        (90, 85, 80, 50.0),  # a decreasing target
        (90, 95, 80, 0.0),  # moved the other way: shown as 0, not negative
        (0, 12, 10, 100.0),
        (10, 10, 10, 100.0),  # zero denominator, already there
        (10, 8, 10, None),  # zero denominator, no meaningful percentage
        (None, 5, 10, 50.0),
        (0, None, 10, None),
        (-10, 0, 10, 50.0),
    ],
)
def test_numeric_progress(baseline, current, target, expected):
    assert calc.numeric_progress(baseline, current, target).percent == expected


def test_raw_value_is_kept_beside_the_limited_one():
    assert calc.numeric_progress(0, 12, 10).raw == 120.0


def test_milestones_and_maintenance():
    assert calc.milestone_progress(1, 4).percent == 25
    assert calc.milestone_progress(0, 0).percent is None
    assert calc.maintenance_progress([7, 8, 6, 7], 7, "at_least").percent == 75
    assert calc.maintenance_progress([70, 72], 71, "at_most").percent == 50
    assert calc.maintenance_progress([], 7, "at_least").percent is None


def habit(logs, *, days=range(7), end=MON + 6 * D, today=MON + 30 * D, active=(), pauses=(), schedule="days", n=3, start=MON):
    return calc.habit_consistency(schedule=schedule, days=list(days), times_per_week=n, start=start, end=end, today=today, logs=logs,
                                  pauses=pauses, active_days=set(active))


def test_consistency_is_completed_over_eligible():
    c = habit({MON: "done", MON + D: "missed", MON + 2 * D: "small"})
    assert (c.completed, c.eligible, c.percent) == (2, 3, 66.7)


def test_no_information_is_not_failure():
    c = habit({MON: "done"})
    assert (c.percent, c.unknown) == (100, 6)
    assert habit({}).percent is None


def test_an_active_day_without_the_habit_counts():
    c = habit({MON: "done"}, active=[MON + D])
    assert (c.completed, c.eligible) == (1, 2)


def test_rest_and_pauses_are_not_eligible():
    everything = [MON + i * D for i in range(7)]
    c = habit({MON: "done", MON + D: "rest"}, active=everything, pauses=[(MON + 2 * D, MON + 6 * D)])
    assert (c.completed, c.eligible, c.rest, c.percent) == (1, 1, 1, 100)


def test_today_is_open_until_it_is_done():
    c = habit({}, end=MON, today=MON, active=[MON])
    assert c.eligible == 0
    assert c.days[0]["status"] == "open"


def test_extra_sessions_do_not_raise_the_ratio():
    c = habit({MON: "missed", MON + D: "done"}, days=[0])
    assert (c.completed, c.eligible) == (0, 1)


def test_times_per_week():
    c = habit({MON: "done", MON + D: "done"}, schedule="weekly", n=4, active=[MON])
    assert (c.completed, c.eligible) == (2, 4)
    c = habit({MON + i * D: "done" for i in range(6)}, schedule="weekly", n=4)
    assert (c.completed, c.eligible) == (4, 4)
    current_week = habit({MON: "done"}, schedule="weekly", n=4, today=MON + 2 * D)
    assert current_week.percent == 100
    assert habit({}, schedule="weekly").unknown == 3


def test_index_and_gap_use_the_persons_own_weights():
    items = [calc.Rated(8, 8, 10), calc.Rated(2, 6, 0), calc.Rated(4, 8, 5), calc.Rated(None, 9, 9)]
    assert calc.satisfaction_index(items) == 66.7
    assert calc.alignment_gap(items) == 1.33
    assert calc.alignment_gap([calc.Rated(9, 5, 5)]) == 0  # being above the wanted level is not a gap
    assert calc.satisfaction_index([calc.Rated(5, 5, 0)]) is None


def test_projection():
    pts = [(MON, 0.0), (MON + 10 * D, 10.0), (MON + 20 * D, 20.0)]
    assert calc.projected_finish(pts, 40) == MON + 40 * D
    assert calc.projected_finish(pts, -5) is None
    assert calc.projected_finish(pts[:2], 40) is None


def test_recovery():
    days = [{"status": s} for s in ("done", "missed", "done", "missed", "missed", "rest", "small")]
    assert calc.recovery_rate(days) == (2, 3)


def test_schedule_keeps_local_time_across_a_clock_change():
    from datetime import UTC, datetime

    s = {"type": "daily", "time": "07:00"}
    before = datetime(2026, 3, 28, 8, tzinfo=UTC)
    first = next_run(s, "Europe/London", before)
    assert first == datetime(2026, 3, 29, 6, tzinfo=UTC)  # British Summer Time has begun
    assert next_run({"type": "daily", "time": "01:30"}, "Europe/London", before) is not None  # that time does not exist on 29 March
    assert next_run({"type": "weekly", "time": "07:00", "days": [0]}, "Asia/Kolkata", before) == datetime(2026, 3, 30, 1, 30, tzinfo=UTC)
    assert next_run({"type": "monthly", "time": "07:00", "day": 1}, "UTC", before) == datetime(2026, 4, 1, 7, tzinfo=UTC)
    assert next_run({"type": "manual"}, "UTC", before) is None
