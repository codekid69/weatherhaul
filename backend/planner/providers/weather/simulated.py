"""A made-up storm, for seeing the rules work on a calm day."""

import math
from collections.abc import Iterable

from ...domain.geo import MILES_PER_DEGREE_LAT, Point, distance_mi
from .forecast import HOUR, Forecast, day_range


class SimulatedStorm:
    """A storm crossing the fastest route.

    It replaces only the forecast. Routing, ETAs, risk and ranking are the real code.
    """

    name = "Simulated storm"
    RADIUS_MI = 75
    DRIFT_MPH = 12  # eastward

    def __init__(self, center: Point, peak: float):
        self.center, self.peak = center, peak

    def forecasts(self, cells: Iterable[Point], start: float, end: float) -> dict[Point, Forecast]:
        first, last = day_range(start, end)
        hours = range(first, last + HOUR, HOUR)
        return {cell: self._forecast(cell, hours) for cell in cells}

    def _forecast(self, cell: Point, hours: range) -> Forecast:
        strength = [self._strength(cell, moment) for moment in hours]
        return Forecast(
            start=hours.start,
            wind=[9 + 43 * s for s in strength],
            gust=[14 + 58 * s for s in strength],
            rain=[0.8 * s**2 for s in strength],
            snow=[0.0 for _ in strength],
        )

    def _strength(self, cell: Point, moment: float) -> float:
        """1 at the eye, fading to 0 a couple of radii out."""
        lat, lon = self.center
        miles_per_degree = MILES_PER_DEGREE_LAT * math.cos(math.radians(lat))
        eye = lat, lon + (moment - self.peak) / HOUR * self.DRIFT_MPH / miles_per_degree
        return math.exp(-((distance_mi(cell, eye) / self.RADIUS_MI) ** 2))
