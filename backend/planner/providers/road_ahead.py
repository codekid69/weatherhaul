"""What the next miles of road are like: speed limits, bridges and tunnels.

Grades are available too and left out on purpose. They come from coarse elevation data that reports
9% on flat city interstates, and a false warning is worse than none.
"""

from dataclasses import dataclass
from functools import lru_cache

from ..domain.geo import decode_polyline, encode_polyline
from .http import request_json
from .routing import VALHALLA_URL


@dataclass(frozen=True)
class Stretch:
    start_mile: float  # from the start of the line asked about
    end_mile: float
    speed_limit: int | None
    level: str  # "bridge", "tunnel" or "ground"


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
        last = out[-1] if out else None
        if last and (last.speed_limit, last.level) == (limit, level):
            out[-1] = Stretch(last.start_mile, end, limit, level)
        else:
            out.append(Stretch(mile, end, limit, level))
        mile = end
    return out
