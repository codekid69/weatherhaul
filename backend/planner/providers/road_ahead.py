"""What the next miles of road are like: limits, bridges, tunnels, lanes and grades."""

from dataclasses import dataclass
from functools import lru_cache

from ..domain.geo import decode_polyline, encode_polyline
from .http import request_json
from .routing import VALHALLA_URL

STEEP_PERCENT = 6  # where US highways start posting grade signs for trucks


@dataclass(frozen=True)
class Stretch:
    start_mile: float  # from the start of the line asked about
    end_mile: float
    speed_limit: int | None
    level: str  # "bridge", "tunnel" or "ground"
    grade: int  # steepest percent, negative downhill, 0 when not steep


@lru_cache(maxsize=512)
def look(line: str) -> tuple[Stretch, ...]:
    """Attributes along an encoded polyline, with equal neighbours joined."""
    _, body = request_json(
        "road data",
        "POST",
        f"{VALHALLA_URL}/trace_attributes",
        json={
            "encoded_polyline": encode_polyline(decode_polyline(line, precision=5), precision=6),
            "costing": "truck",
            "shape_match": "walk_or_snap",
            "units": "miles",
            "filters": {
                "action": "include",
                "attributes": [
                    "edge.length",
                    "edge.speed_limit",
                    "edge.bridge",
                    "edge.tunnel",
                    "edge.max_upward_grade",
                    "edge.max_downward_grade",
                ],
            },
        },
    )
    return tuple(join(body.get("edges", [])))


def join(edges: list[dict]) -> list[Stretch]:
    out: list[Stretch] = []
    mile = 0.0
    for edge in edges:
        end = mile + edge["length"]
        limit = edge.get("speed_limit")
        level = "tunnel" if edge.get("tunnel") else "bridge" if edge.get("bridge") else "ground"
        up, down = edge.get("max_upward_grade", 0), edge.get("max_downward_grade", 0)
        steepest = up if up >= -down else down
        grade = steepest if abs(steepest) >= STEEP_PERCENT else 0
        last = out[-1] if out else None
        if last and (last.speed_limit, last.level, last.grade) == (limit, level, grade):
            out[-1] = Stretch(last.start_mile, end, limit, level, grade)
        else:
            out.append(Stretch(mile, end, limit, level, grade))
        mile = end
    return out
