"""What every weather source returns, and the map cells forecasts are fetched for."""

import math
from dataclasses import dataclass

from ...domain.geo import Point
from ...domain.risk import Weather

HOUR = 3600
DAY = 24 * HOUR


@dataclass(frozen=True)
class Forecast:
    """Hourly values from `start`. Rain and snow are totals for the hour ending at each time."""

    start: int
    wind: list[float | None]
    gust: list[float | None]
    rain: list[float | None]
    snow: list[float | None]

    @property
    def is_empty(self) -> bool:
        return all(value is None for value in self.wind)

    def at(self, moment: float) -> Weather | None:
        """Weather at a moment, or None when any part of it is outside the forecast."""
        position = (moment - self.start) / HOUR
        before, after = math.floor(position), math.ceil(position)
        if before < 0 or after >= len(self.wind):
            return None
        values = (
            _blend(self.wind[before], self.wind[after], position - before),
            _blend(self.gust[before], self.gust[after], position - before),
            self.rain[after],  # the total for the hour that contains this moment
            self.snow[after],
        )
        if None in values:
            return None
        # Scored at the precision shown on screen, so 24.96 mph is never displayed as "25.0, Low".
        wind, gust, rain, snow = values
        return Weather(round(wind, 1), round(gust, 1), round(rain, 2), round(snow, 2))


def _blend(a: float | None, b: float | None, t: float) -> float | None:
    return None if a is None or b is None else a + (b - a) * t


def day_range(start: float, end: float) -> tuple[int, int]:
    """Widen a period to whole UTC days, so nearby departure times share cached forecasts."""
    return int(start // DAY) * DAY, math.ceil(end / DAY) * DAY


def snap_to_cell(point: Point, size: float) -> Point:
    return round(round(point[0] / size) * size, 4), round(round(point[1] / size) * size, 4)


def cells_for(points: list[Point], limit: int, sizes: tuple[float, ...]) -> float:
    """The finest cell size that keeps a set of points within the request budget."""
    for size in sizes:
        if len({snap_to_cell(p, size) for p in points}) <= limit:
            return size
    return sizes[-1]
