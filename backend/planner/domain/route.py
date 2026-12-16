"""A drivable route, independent of the engine that produced it."""

from collections import defaultdict
from dataclasses import dataclass
from functools import cached_property

from .geo import Footprint, Point, cumulative_miles, interpolate


@dataclass(frozen=True)
class Step:
    """One stretch of road, as reported by the routing engine."""

    miles: float
    seconds: float
    roads: tuple[str, ...] = ()
    turn: str = "straight"  # what the driver does at its start, see TURNS
    instruction: str = ""


TURNS = (
    "depart", "straight", "left", "right", "slight-left", "slight-right", "u-turn", "merge",
    "roundabout", "arrive",
)  # fmt: skip


@dataclass(frozen=True)
class Route:
    points: list[Point]
    steps: list[Step]

    @cached_property
    def point_miles(self) -> list[float]:
        return cumulative_miles(self.points)

    @property
    def miles(self) -> float:
        return self.point_miles[-1]

    @cached_property
    def seconds(self) -> float:
        return sum(step.seconds for step in self.steps)

    @cached_property
    def footprint(self) -> Footprint:
        return Footprint(self.points)

    @cached_property
    def _clock(self) -> tuple[list[float], list[float]]:
        """Matching mile and second marks at every step boundary."""
        miles, seconds = [0.0], [0.0]
        for step in self.steps:
            miles.append(miles[-1] + step.miles)
            seconds.append(seconds[-1] + step.seconds)
        # Engines and haversine disagree by a fraction of a percent. Scale onto our miles.
        scale = self.miles / miles[-1] if miles[-1] else 1
        return [m * scale for m in miles], seconds

    def seconds_at(self, mile: float) -> float:
        """Driving time to a mile mark. Uses each step's own speed, not a trip average."""
        return interpolate(mile, *self._clock)

    def directions(self) -> list[tuple[float, Step]]:
        """Each step with the mile it starts at."""
        miles, _ = self._clock
        return [(mile, step) for mile, step in zip(miles, self.steps) if step.instruction]

    @cached_property
    def miles_by_road(self) -> dict[str, float]:
        """Miles on each numbered road, in driving order."""
        carried: dict[str, float] = defaultdict(float)
        for step in self.steps:
            for road in step.roads:
                carried[road] += step.miles
        return dict(carried)


NAMING_SHARE = 0.08  # a road must carry this much of a route to be worth naming it after


def name_routes(routes: list[Route]) -> list[list[str]]:
    """Up to two roads per route: the one carrying most of it, and the one that sets it apart."""
    names = []
    for route in routes:
        miles = route.miles_by_road
        others = [other.miles_by_road for other in routes if other is not route]

        def extra(road: str, miles=miles, others=others) -> float:
            return miles[road] - max((other.get(road, 0) for other in others), default=0)

        main = max(miles, key=miles.__getitem__, default=None)
        rest = [r for r in miles if r != main and miles[r] >= route.miles * NAMING_SHARE]
        chosen = {main, max(rest, key=extra, default=None)}
        names.append([road for road in miles if road in chosen])
    return names
