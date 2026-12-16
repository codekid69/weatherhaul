"""Official weather alerts, and which of them a truck will actually drive through."""

from collections.abc import Iterable
from dataclasses import dataclass, field
from functools import cached_property

from .checkpoints import Checkpoint
from .geo import Point


@dataclass(frozen=True, eq=False)  # compared by identity, so alerts can be dict keys
class Alert:
    event: str  # for example "High Wind Warning"
    is_warning: bool  # warnings are the most serious kind, above watches and advisories
    start: float
    end: float
    rings: list[list[Point]] = field(repr=False)

    def covers(self, point: Point, moment: float) -> bool:
        return self.start <= moment <= self.end and self.contains(point)

    def contains(self, point: Point) -> bool:
        south, north, west, east = self._bounds
        return (
            south <= point[0] <= north and west <= point[1] <= east and _inside(point, self.rings)
        )

    @cached_property
    def _bounds(self) -> tuple[float, float, float, float]:
        lats = [lat for ring in self.rings for lat, _ in ring]
        lons = [lon for ring in self.rings for _, lon in ring]
        return min(lats), max(lats), min(lons), max(lons)


@dataclass(frozen=True)
class AlertOnRoute:
    alert: Alert
    first_mile: float
    last_mile: float
    point: Point  # somewhere on the route inside it, for looking it up


def near(alerts: Iterable[Alert], points: list[Point]) -> list[Alert]:
    """Alerts whose area holds any of these points, whatever the time."""
    return [alert for alert in alerts if any(alert.contains(point) for point in points)]


def alerts_met(
    alerts: Iterable[Alert], checkpoints: list[Checkpoint], delay: float = 0
) -> list[AlertOnRoute]:
    """Alerts in force at a checkpoint when the truck gets there, one entry per event.

    The same event is often issued separately for neighbouring areas. A driver needs to know once.
    """
    met: dict[str, AlertOnRoute] = {}
    for alert in alerts:
        inside = [c for c in checkpoints if alert.covers(c.point, c.eta + delay)]
        if not inside:
            continue
        first, last = inside[0].start_mile, inside[-1].end_mile
        point = inside[len(inside) // 2].point
        known = met.get(alert.event)
        if known:
            first, last = min(first, known.first_mile), max(last, known.last_mile)
            alert = max(known.alert, alert, key=lambda a: a.end)
        met[alert.event] = AlertOnRoute(alert, first, last, point)
    return sorted(met.values(), key=lambda a: (not a.alert.is_warning, a.first_mile))


def _inside(point: Point, rings: list[list[Point]]) -> bool:
    """Even-odd rule, so holes and separate areas both work."""
    y, x = point
    inside = False
    for ring in rings:
        for (y1, x1), (y2, x2) in zip(ring, ring[1:]):
            if (y1 > y) != (y2 > y) and x < x1 + (x2 - x1) * (y - y1) / (y2 - y1):
                inside = not inside
    return inside
