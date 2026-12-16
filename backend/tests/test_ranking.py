import pytest

from planner.domain.ranking import Exposure, rank, verdict
from planner.domain.risk import Level


def exposure(hours=10, low=500, moderate=0, high=0, severe=0, no_travel=0, no_data=0):
    return Exposure(
        {
            Level.NO_DATA: no_data,
            Level.LOW: low,
            Level.MODERATE: moderate,
            Level.HIGH: high,
            Level.SEVERE: severe,
            Level.NO_TRAVEL: no_travel,
        },
        seconds=hours * 3600,
    )


@pytest.mark.parametrize(
    ("better", "worse", "criterion"),
    [
        (dict(severe=90), dict(no_travel=5), "no_travel_miles"),
        (dict(high=200, hours=14), dict(severe=10, hours=9), "severe_miles"),
        (dict(severe=10, high=5), dict(severe=10, high=50), "high_miles"),
        (dict(moderate=50, hours=12), dict(moderate=400, hours=9), "average_risk"),
        (dict(hours=9), dict(hours=10), "travel_time"),
    ],
)
def test_preference_order(better, worse, criterion):
    result = rank([exposure(**worse), exposure(**better)])
    assert result.order == [1, 0]
    assert result.decided_by == criterion


def test_a_trivial_difference_in_risk_does_not_outweigh_hours():
    result = rank([exposure(moderate=3, hours=9), exposure(moderate=0, hours=13)])
    assert result.order[0] == 0
    assert result.decided_by == "travel_time"


def test_risk_differences_within_tolerance_go_to_the_faster_route():
    # Average risk 0.05 against 0.11: equally safe, so two extra hours buy nothing.
    slower, faster = exposure(low=95, moderate=5, hours=9), exposure(low=89, moderate=11, hours=7)
    assert rank([slower, faster]).order[0] == 1


def test_all_routes_are_ordered_not_just_the_winner():
    routes = [exposure(no_travel=20), exposure(severe=20), exposure(high=20)]
    assert rank(routes).order == [2, 1, 0]


def test_the_choice_is_explained_against_the_fastest_other_route():
    winner, second, fastest = exposure(hours=10), exposure(hours=14), exposure(severe=50, hours=9)
    result = rank([winner, second, fastest])
    assert result.order == [0, 1, 2]
    assert (result.rival, result.decided_by) == (2, "severe_miles")


def test_the_reason_survives_tolerances_that_do_not_chain():
    # 0.08 ties with 0 and with 0.15, but 0.15 was knocked out by 0, not by the winner.
    routes = [
        exposure(low=100, hours=10),
        exposure(low=92, moderate=8, hours=9),
        exposure(low=85, moderate=15, hours=8),
    ]
    result = rank(routes)
    assert (result.order[0], result.rival, result.decided_by) == (1, 2, "average_risk")


def test_unknown_weather_does_not_beat_a_few_high_miles():
    assert rank([exposure(low=240, high=3), exposure(low=0, no_data=250)]).order[0] == 0


def test_a_single_route_needs_no_deciding_criterion():
    assert rank([exposure()]).decided_by is None


def test_average_risk_is_weighted_by_distance():
    assert exposure(low=300, severe=100).average_risk == pytest.approx(0.75)


def test_miles_without_a_forecast_lose_to_known_miles():
    assert rank([exposure(low=100, no_data=400), exposure(low=500)]).order[0] == 1


@pytest.mark.parametrize(
    ("kwargs", "expected"),
    [
        (dict(), "go"),
        (dict(moderate=100), "go"),
        (dict(high=1), "caution"),
        (dict(severe=1), "caution"),
        (dict(no_data=50), "caution"),
        (dict(no_travel=0.4), "stop"),
    ],
)
def test_verdict(kwargs, expected):
    assert verdict(exposure(**kwargs)) == expected
