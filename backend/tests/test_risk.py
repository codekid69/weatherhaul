import pytest

from planner.domain.risk import (
    Level,
    Weather,
    assess,
    rain_level,
    snow_level,
    wind_level,
    wind_level_for_load,
    wind_thresholds_for_load,
)

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = (
    Level.LOW,
    Level.MODERATE,
    Level.HIGH,
    Level.SEVERE,
    Level.NO_TRAVEL,
)


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, LOW), (24.9, LOW),
        (25, MODERATE), (34.9, MODERATE),
        (35, HIGH), (44.9, HIGH),
        (45, SEVERE), (54.9, SEVERE),
        (55, NO_TRAVEL), (90, NO_TRAVEL),
    ],
)  # fmt: skip
def test_wind_table(mph, expected):
    assert wind_level(mph) == expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, LOW), (0.09, LOW),
        (0.10, MODERATE), (0.24, MODERATE),
        (0.25, HIGH), (0.49, HIGH),
        (0.50, SEVERE), (1.00, SEVERE),
        (1.01, NO_TRAVEL),
    ],
)  # fmt: skip
def test_rain_table(rate, expected):
    assert rain_level(rate) == expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, LOW), (0.49, LOW),
        (0.5, MODERATE), (0.99, MODERATE),
        (1.0, HIGH), (1.99, HIGH),
        (2.0, SEVERE), (3.0, SEVERE),
        (3.01, NO_TRAVEL),
    ],
)  # fmt: skip
def test_snow_table(rate, expected):
    assert snow_level(rate) == expected


@pytest.mark.parametrize(
    ("mph", "load", "expected"),
    [
        (55, 0, NO_TRAVEL),  # any load
        (45, 30_000, SEVERE),  # the limit itself is allowed
        (45, 30_001, NO_TRAVEL),
        (54.9, 30_001, NO_TRAVEL),
        (35, 40_000, HIGH),
        (35, 40_001, SEVERE),
        (44.9, 40_001, SEVERE),
        (34.9, 45_000, MODERATE),  # no load rule below 35 mph
        (45, 40_001, NO_TRAVEL),
    ],
)
def test_load_rules(mph, load, expected):
    assert wind_level_for_load(mph, load) == expected


def test_worst_condition_decides():
    result = assess(Weather(wind_mph=30, gust_mph=40, rain_in_hr=0.6, snow_in_hr=0), load_lb=10_000)
    assert (result.level, result.cause) == (SEVERE, "rain")


def test_load_rule_is_reported_only_when_it_changed_the_level():
    windy = Weather(wind_mph=38, gust_mph=50, rain_in_hr=0, snow_in_hr=0)
    assert assess(windy, 42_000).load_rule_applied
    assert not assess(windy, 20_000).load_rule_applied


def test_gusts_are_not_scored():
    assert assess(Weather(10, 70, 0, 0), 45_000).level == LOW


def test_missing_weather_is_never_low():
    assert assess(None, 10_000).level == Level.NO_DATA


@pytest.mark.parametrize("load", [0, 30_000, 30_001, 40_000, 40_001, 48_000])
def test_heatmap_thresholds_agree_with_the_rules(load):
    thresholds = wind_thresholds_for_load(load)
    for tenth_mph in range(0, 700):
        mph = tenth_mph / 10
        assert sum(mph >= t for t in thresholds) == wind_level_for_load(mph, load)
