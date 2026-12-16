"""The regular grid of points the heatmap is painted from."""

import math
from dataclasses import dataclass

from .geo import MILES_PER_DEGREE_LAT, Point, resample

CORRIDOR_MI = 40  # shown either side of every route


@dataclass(frozen=True)
class Grid:
    south: float
    west: float
    step: float
    rows: int
    columns: int
    nodes: list[tuple[int, int]]  # (row, column) of the points inside the corridor

    @property
    def points(self) -> list[Point]:
        return [
            (round(self.south + row * self.step, 4), round(self.west + column * self.step, 4))
            for row, column in self.nodes
        ]


def corridor_grid(lines: list[list[Point]], steps: tuple[float, ...], limit: int) -> Grid:
    """The finest grid covering every line's surroundings within `limit` points."""
    for step in steps:
        nodes = _nodes_near(lines, step)
        if len(nodes) <= limit:
            break
    south, west = min(y for y, _ in nodes), min(x for _, x in nodes)
    return Grid(
        south=round(south * step, 4),
        west=round(west * step, 4),
        step=step,
        rows=max(y for y, _ in nodes) - south + 1,
        columns=max(x for _, x in nodes) - west + 1,
        nodes=sorted((y - south, x - west) for y, x in nodes),
    )


def _nodes_near(lines: list[list[Point]], step: float) -> set[tuple[int, int]]:
    """Every grid point whose value can affect a pixel inside the corridor."""
    nodes = set()
    for line in lines:
        for lat, lon in resample(line, step * MILES_PER_DEGREE_LAT / 3):
            lat_reach = CORRIDOR_MI / MILES_PER_DEGREE_LAT
            lon_reach = lat_reach / math.cos(math.radians(lat))
            rows = range(
                math.floor((lat - lat_reach) / step), math.ceil((lat + lat_reach) / step) + 1
            )
            columns = range(
                math.floor((lon - lon_reach) / step), math.ceil((lon + lon_reach) / step) + 1
            )
            nodes.update((row, column) for row in rows for column in columns)
    return nodes
