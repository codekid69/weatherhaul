"""Where along a route the weather is sampled, and how much road each sample speaks for."""

from bisect import bisect_left, bisect_right
from dataclasses import dataclass

from .geo import Point, interpolate
from .route import Route


@dataclass(frozen=True)
class Checkpoint:
    mile: float
    point: Point
    eta: float  # unix seconds
    start_mile: float  # the stretch of road this checkpoint owns
    end_mile: float

    @property
    def owned_miles(self) -> float:
        return self.end_mile - self.start_mile


def checkpoint_miles(total: float, interval: float) -> list[float]:
    """Origin, every `interval` miles, and the destination.

    The last regular mark is dropped when it falls within a quarter interval of the
    destination, where it would only repeat the same weather.
    """
    marks = [0.0]
    while marks[-1] + interval < total - interval / 4:
        marks.append(marks[-1] + interval)
    return [*marks, total]


def place_checkpoints(route: Route, departure: float, interval: float) -> list[Checkpoint]:
    marks = checkpoint_miles(route.miles, interval)
    halfway = [(a + b) / 2 for a, b in zip(marks, marks[1:])]
    starts, ends = [0.0, *halfway], [*halfway, route.miles]
    return [
        Checkpoint(
            mile=mile,
            point=point_at(route, mile),
            eta=departure + route.seconds_at(mile),
            start_mile=start,
            end_mile=end,
        )
        for mile, start, end in zip(marks, starts, ends)
    ]


def point_at(route: Route, mile: float) -> Point:
    i = min(bisect_right(route.point_miles, mile), len(route.points) - 1)
    marks = route.point_miles[i - 1 : i + 1]
    a, b = route.points[i - 1], route.points[i]
    return interpolate(mile, marks, (a[0], b[0])), interpolate(mile, marks, (a[1], b[1]))


def path_between(route: Route, start_mile: float, end_mile: float) -> list[Point]:
    """The road between two mile marks, with exact end points so neighbours join up."""
    first = bisect_right(route.point_miles, start_mile)
    last = bisect_left(route.point_miles, end_mile)
    return [point_at(route, start_mile), *route.points[first:last], point_at(route, end_mile)]
