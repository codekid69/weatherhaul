"""Weather risk rules from the brief. Pure functions, no I/O."""

from dataclasses import dataclass
from enum import IntEnum


class Level(IntEnum):
    """Ordered so that max() picks the worst condition. NO_DATA sits outside the scale."""

    NO_DATA = -1
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


# Value at which Moderate, High, Severe and No Travel begin.
WIND_MPH = (25, 35, 45, 55)
RAIN_IN_HR = (0.10, 0.25, 0.50, 1.00)
SNOW_IN_HR = (0.5, 1.0, 2.0, 3.0)

SEVERE_WIND_LOAD_LIMIT_LB = 30_000
HIGH_WIND_LOAD_LIMIT_LB = 40_000


@dataclass(frozen=True)
class Weather:
    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True)
class Assessment:
    level: Level
    cause: str | None = None  # "wind", "rain" or "snow"; None when Low or no data
    load_rule_applied: bool = False


def wind_level(mph: float) -> Level:
    """Wind bands include their lower edge: 25 is Moderate, 55 is No Travel."""
    return Level(sum(mph >= start for start in WIND_MPH))


def _precipitation_level(rate: float, starts: tuple[float, ...]) -> Level:
    """Like wind, except No Travel is strictly greater than its limit (">1.00", ">3.0")."""
    *lower, no_travel = starts
    if rate > no_travel:
        return Level.NO_TRAVEL
    return Level(sum(rate >= start for start in lower))


def rain_level(in_per_hr: float) -> Level:
    return _precipitation_level(in_per_hr, RAIN_IN_HR)


def snow_level(in_per_hr: float) -> Level:
    return _precipitation_level(in_per_hr, SNOW_IN_HR)


def wind_level_for_load(mph: float, load_lb: float) -> Level:
    """Apply the load rules on top of the wind table."""
    level = wind_level(mph)
    if level == Level.SEVERE and load_lb > SEVERE_WIND_LOAD_LIMIT_LB:
        return Level.NO_TRAVEL
    if level == Level.HIGH and load_lb > HIGH_WIND_LOAD_LIMIT_LB:
        return Level.SEVERE
    return level


def assess(weather: Weather | None, load_lb: float) -> Assessment:
    """The worst single condition decides the level of a checkpoint."""
    if weather is None:
        return Assessment(Level.NO_DATA)

    wind = wind_level_for_load(weather.wind_mph, load_lb)
    levels = {
        "wind": wind,
        "rain": rain_level(weather.rain_in_hr),
        "snow": snow_level(weather.snow_in_hr),
    }
    cause = max(levels, key=levels.__getitem__)
    level = levels[cause]
    if level == Level.LOW:
        return Assessment(Level.LOW)
    return Assessment(
        level=level,
        cause=cause,
        load_rule_applied=cause == "wind" and wind != wind_level(weather.wind_mph),
    )


def wind_thresholds_for_load(load_lb: float) -> tuple[int, int, int, int]:
    """Wind table with the load rules folded in, so the heatmap can colour by plain thresholds.

    A band the load rule removes gets the same start as the next one up.
    """
    moderate, high, severe, no_travel = WIND_MPH
    if load_lb > SEVERE_WIND_LOAD_LIMIT_LB:
        no_travel = severe
    if load_lb > HIGH_WIND_LOAD_LIMIT_LB:
        severe = high
    return moderate, high, severe, no_travel
