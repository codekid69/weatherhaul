"""Small geometry helpers. Points are (lat, lon) in degrees, distances in miles."""

import math
from bisect import bisect_right
from collections.abc import Sequence

Point = tuple[float, float]

EARTH_RADIUS_MI = 3958.8
MILES_PER_DEGREE_LAT = 69.0


def distance_mi(a: Point, b: Point) -> float:
    lat_a, lat_b = math.radians(a[0]), math.radians(b[0])
    d_lon = math.radians(b[1] - a[1])
    h = (
        math.sin((lat_b - lat_a) / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin(d_lon / 2) ** 2
    )
    return 2 * EARTH_RADIUS_MI * math.asin(math.sqrt(h))


def cumulative_miles(points: Sequence[Point]) -> list[float]:
    total, out = 0.0, [0.0]
    for a, b in zip(points, points[1:]):
        total += distance_mi(a, b)
        out.append(total)
    return out


def interpolate(x: float, xs: Sequence[float], ys: Sequence[float]) -> float:
    """Piecewise linear lookup, clamped at both ends. xs must not decrease."""
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = bisect_right(xs, x)
    x0, x1 = xs[i - 1], xs[i]
    return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - x0) / (x1 - x0)


def sideways_point(a: Point, b: Point, along: float, offset: float) -> Point:
    """A point `along` the straight line a-b, pushed sideways by `offset` of its length."""
    lon_scale = math.cos(math.radians((a[0] + b[0]) / 2))
    dy, dx = b[0] - a[0], (b[1] - a[1]) * lon_scale
    return a[0] + dy * along + dx * offset, a[1] + (dx * along - dy * offset) / lon_scale


def resample(points: Sequence[Point], step_mi: float) -> list[Point]:
    """Points spaced evenly along a line, so comparisons are by distance and not vertex count."""
    miles = cumulative_miles(points)
    lats, lons = [p[0] for p in points], [p[1] for p in points]
    count = max(1, int(miles[-1] / step_mi))
    out, i = [], 0
    for n in range(count + 1):
        target = miles[-1] * n / count
        while i < len(miles) - 2 and miles[i + 1] < target:
            i += 1
        span = miles[i + 1] - miles[i]
        t = (target - miles[i]) / span if span else 0
        out.append((lats[i] + (lats[i + 1] - lats[i]) * t, lons[i] + (lons[i + 1] - lons[i]) * t))
    return out


def simplify(points: Sequence[Point], tolerance_mi: float) -> list[Point]:
    """Douglas-Peucker. Keeps the shape of the road while dropping points no one can see."""
    if len(points) < 3:
        return list(points)
    lon_scale = math.cos(math.radians(points[0][0]))
    xy = [(p[1] * lon_scale * MILES_PER_DEGREE_LAT, p[0] * MILES_PER_DEGREE_LAT) for p in points]
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        (ax, ay), (bx, by) = xy[first], xy[last]
        dx, dy = bx - ax, by - ay
        length_sq = dx * dx + dy * dy
        worst, worst_at = tolerance_mi**2, None
        for i in range(first + 1, last):
            px, py = xy[i][0] - ax, xy[i][1] - ay
            t = max(0.0, min(1.0, (px * dx + py * dy) / length_sq)) if length_sq else 0.0
            off = (px - t * dx) ** 2 + (py - t * dy) ** 2
            if off > worst:
                worst, worst_at = off, i
        if worst_at is not None:
            keep.add(worst_at)
            stack += [(first, worst_at), (worst_at, last)]
    return [points[i] for i in sorted(keep)]


def decode_polyline(encoded: str, precision: int = 6) -> list[Point]:
    factor, i, lat, lon, out = 10**-precision, 0, 0, 0, []
    while i < len(encoded):
        deltas = []
        for _ in range(2):
            shift = value = 0
            while True:
                byte = ord(encoded[i]) - 63
                i += 1
                value |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            deltas.append(~(value >> 1) if value & 1 else value >> 1)
        lat += deltas[0]
        lon += deltas[1]
        out.append((lat * factor, lon * factor))
    return out


def encode_polyline(points: Sequence[Point], precision: int = 5) -> str:
    factor, last_lat, last_lon, out = 10**precision, 0, 0, []
    for lat, lon in points:
        lat, lon = round(lat * factor), round(lon * factor)
        for delta in (lat - last_lat, lon - last_lon):
            value = ~(delta << 1) if delta < 0 else delta << 1
            while value >= 0x20:
                out.append(chr((0x20 | (value & 0x1F)) + 63))
                value >>= 5
            out.append(chr(value + 63))
        last_lat, last_lon = lat, lon
    return "".join(out)


class Footprint:
    """The ground a route covers, as ~2 mile cells. Used to tell routes apart."""

    CELLS_PER_DEGREE = 30

    def __init__(self, points: Sequence[Point]):
        self._samples = [self._cell(p) for p in resample(points, 1.0)]
        self._cells = set(self._samples)

    def _cell(self, p: Point) -> tuple[int, int]:
        return round(p[0] * self.CELLS_PER_DEGREE), round(p[1] * self.CELLS_PER_DEGREE)

    def overlap_with(self, other: "Footprint") -> float:
        """Share of this route that runs alongside the other, from 0 to 1."""
        near = sum(
            any((y + dy, x + dx) in other._cells for dy in (-1, 0, 1) for dx in (-1, 0, 1))
            for y, x in self._samples
        )
        return near / len(self._samples)


def doubles_back(points: Sequence[Point], max_share: float = 0.02) -> bool:
    """True when a route drives out along a road and returns on it, as a bad via point causes."""
    seen: dict[tuple[int, int], int] = {}
    samples = resample(points, 1.0)
    repeats = 0
    for i, (lat, lon) in enumerate(samples):
        cell = round(lat * 200), round(lon * 150)
        if i - seen.setdefault(cell, i) > 4:
            repeats += 1
    return repeats / len(samples) > max_share
