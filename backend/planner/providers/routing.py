"""Three distinct truck routes between two points.

Public engines return one to three alternatives depending on the trip, so when they come up
short we push the midpoint sideways, snap it to a highway and ask for a route through it.
"""

import math
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from functools import lru_cache
from itertools import islice

from ..domain.geo import Point, decode_polyline, distance_mi, doubles_back, resample, sideways_point
from ..domain.route import Route, Step
from ..errors import NoRouteError, ProviderError
from .http import request_json

VALHALLA_URL = "https://valhalla1.openstreetmap.de"
OSRM_URL = "https://router.project-osrm.org"

ROUTES_WANTED = 3
MAX_SLOWDOWN = 1.4  # versus the fastest route
MAX_OVERLAP = 0.85  # share of road two routes may have in common

# Valhalla's public server refuses trips over 1,500 km, measured straight between stops.
VALHALLA_MAX_STRAIGHT_MI = 930

HEADING_TOLERANCE = 45  # degrees either side
BORDER_PENALTY_S = 43_200  # the most Valhalla accepts; left out of travel times

TRUCK_HEIGHT_M = 4.11  # 13 ft 6 in, so mapped low bridges are avoided
EMPTY_TRUCK_LB = 33_000  # typical tractor and dry van
LB_PER_TONNE = 2204.62

# Where to look for detours when the engine falls short: how far along the trip to leave the
# straight line, and how far sideways, both as a share of its length.
DETOURS = (
    (0.5, 0.15), (0.5, -0.15),
    (0.3, 0.15), (0.3, -0.15), (0.7, 0.15), (0.7, -0.15),
    (0.5, 0.28), (0.5, -0.28),
)  # fmt: skip
DETOURS_AT_ONCE = 2  # the public servers queue anything beyond about one request a second
MIN_DETOUR_GAP = 0.04  # share of the trip a detour must be from roads already in use

ROAD_NUMBER = re.compile(r"^(I|US|[A-Z]{2})[ -](\d+[A-Z]?)\b")


@dataclass(frozen=True)
class RouteOptions:
    routes: list[Route]  # fastest first
    truck_aware: bool


def find_routes(
    origin: Point, destination: Point, load_lb: float, heading: int | None = None
) -> RouteOptions:
    """A heading keeps a moving truck on its own road, not one that crosses above or below it."""
    return _find_routes(origin, destination, _gross_tonnes(load_lb), heading)


def _gross_tonnes(load_lb: float) -> int:
    """Loaded truck weight, rounded up to 5 tonnes so similar loads share cached routes."""
    return math.ceil((EMPTY_TRUCK_LB + load_lb) / LB_PER_TONNE / 5) * 5


@lru_cache(maxsize=64)
def _find_routes(
    origin: Point, destination: Point, gross_tonnes: int, heading: int | None
) -> RouteOptions:
    if distance_mi(origin, destination) <= VALHALLA_MAX_STRAIGHT_MI:
        engine = Valhalla(gross_tonnes, heading)
        try:
            return RouteOptions(_collect(engine, origin, destination), truck_aware=True)
        except (NoRouteError, ProviderError):
            pass  # a truck ban blocks the only road, or the server is down
    return RouteOptions(_collect(Osrm(heading), origin, destination), truck_aware=False)


def _collect(engine, origin: Point, destination: Point) -> list[Route]:
    candidates = engine.routes([origin, destination], alternatives=True)
    if not candidates:
        raise NoRouteError("No drivable route between these places. Try a nearby town.")

    chosen = pick_distinct(candidates)
    if len(chosen) < ROUTES_WANTED:
        vias = iter(_useful_vias(origin, destination, chosen))
        with ThreadPoolExecutor(DETOURS_AT_ONCE) as pool:
            while len(chosen) < ROUTES_WANTED and (batch := list(islice(vias, DETOURS_AT_ONCE))):
                for found in pool.map(lambda via: _detour(engine, origin, via, destination), batch):
                    candidates += found
                chosen = pick_distinct(candidates)
    return sorted(chosen, key=lambda route: route.seconds)


def _detour(engine, origin: Point, via: Point, destination: Point) -> list[Route]:
    """A route through a point, or nothing: one failed detour must not lose the routes we have."""
    try:
        if distance_mi(origin, via) + distance_mi(via, destination) <= engine.max_straight_mi:
            return engine.routes([origin, via, destination])
        # Too long for one request, so drive it as two.
        halves = engine.routes([origin, via])[:1] + engine.routes([via, destination])[:1]
    except ProviderError:
        return []
    if len(halves) < 2:
        return []
    first, second = halves
    # The via point is ours, not a stop: drop "arrive" and "depart" where the halves meet.
    steps = [replace(first.steps[-1], instruction=""), replace(second.steps[0], instruction="")]
    return [Route(first.points + second.points, [*first.steps[:-1], *steps, *second.steps[1:]])]


def _useful_vias(origin: Point, destination: Point, routes: list[Route]) -> list[Point]:
    """Highway points to route through, skipping any that would repeat a road already in use."""
    gap = distance_mi(origin, destination) * MIN_DETOUR_GAP
    vias = snap_to_highways(
        [sideways_point(origin, destination, along, offset) for along, offset in DETOURS]
    )
    taken = [point for route in routes for point in resample(route.points, max(gap / 2, 1))]
    useful = []
    for via in vias:
        if all(distance_mi(via, point) > gap for point in (*taken, *useful)):
            useful.append(via)
    return useful


def pick_distinct(candidates: list[Route]) -> list[Route]:
    """Keep the quickest routes that are sensible to drive and really differ from each other."""
    by_time = sorted(candidates, key=lambda route: route.seconds)
    kept = by_time[:1]
    for route in by_time[1:]:
        if len(kept) == ROUTES_WANTED:
            break
        if route.seconds > kept[0].seconds * MAX_SLOWDOWN:
            break
        if any(route.footprint.overlap_with(other.footprint) > MAX_OVERLAP for other in kept):
            continue
        if doubles_back(route.points):
            continue
        kept.append(route)
    return kept


def snap_to_highways(points: list[Point]) -> list[Point]:
    """Nearest trunk road or motorway to each point, so detours use roads a truck would take.

    Points with no highway nearby are dropped. If the lookup is down the points are used as they
    are, and the engine snaps them to the nearest road of any kind.
    """
    locations = [
        {
            "lat": lat,
            "lon": lon,
            "search_cutoff": 80_000,
            "search_filter": {"min_road_class": "trunk", "exclude_ramp": True},
        }
        for lat, lon in points
    ]
    try:
        _, body = request_json(
            "routing",
            "POST",
            f"{VALHALLA_URL}/locate",
            json={"costing": "truck", "verbose": False, "locations": locations},
        )
    except ProviderError:
        return points
    nearest = [place["edges"][0] for place in body if place.get("edges")]
    return [(edge["correlated_lat"], edge["correlated_lon"]) for edge in nearest]


# https://valhalla.github.io/valhalla/api/turn-by-turn/api-reference/#maneuver-types
VALHALLA_TURNS = {
    **dict.fromkeys((1, 2, 3), "depart"),
    **dict.fromkeys((4, 5, 6), "arrive"),
    **dict.fromkeys((10, 11), "right"),
    **dict.fromkeys((14, 15), "left"),
    **dict.fromkeys((9, 18, 20, 23), "slight-right"),
    **dict.fromkeys((16, 19, 21, 24), "slight-left"),
    **dict.fromkeys((12, 13), "u-turn"),
    **dict.fromkeys((25, 37, 38), "merge"),
    **dict.fromkeys((26, 27), "roundabout"),
}


class Valhalla:
    """Truck routing: respects weight, height and truck bans mapped in OpenStreetMap."""

    max_straight_mi = VALHALLA_MAX_STRAIGHT_MI

    def __init__(self, gross_tonnes: int, heading: int | None = None):
        self.tonnes = gross_tonnes
        self.heading = heading

    def routes(self, stops: list[Point], alternatives: bool = False) -> list[Route]:
        ends = {0, len(stops) - 1}
        locations = [
            {"lat": lat, "lon": lon, "type": "break" if i in ends else "through"}
            for i, (lat, lon) in enumerate(stops)
        ]
        if self.heading is not None:
            locations[0] |= {"heading": self.heading, "heading_tolerance": HEADING_TOLERANCE}
        status, body = request_json(
            "routing",
            "POST",
            f"{VALHALLA_URL}/route",
            accept=(400,),
            json={
                "costing": "truck",
                "costing_options": {
                    "truck": {
                        "weight": self.tonnes,
                        "height": TRUCK_HEIGHT_M,
                        # Stay in the US: a shortcut through Ontario means customs twice.
                        "country_crossing_cost": BORDER_PENALTY_S,
                        "country_crossing_penalty": BORDER_PENALTY_S,
                    }
                },
                "units": "miles",
                "alternates": ROUTES_WANTED - 1 if alternatives else 0,
                "locations": locations,
            },
        )
        if status == 400:
            return []  # no road a truck may use
        trips = [body["trip"], *(alternate["trip"] for alternate in body.get("alternates", []))]
        return [self._parse(trip) for trip in trips]

    @staticmethod
    def _parse(trip: dict) -> Route:
        points, steps = [], []
        for leg in trip["legs"]:
            points += decode_polyline(leg["shape"])
            steps += [
                Step(
                    m["length"],
                    m["time"],
                    road_numbers(m.get("street_names", ())),
                    VALHALLA_TURNS.get(m["type"], "straight"),
                    m["instruction"],
                )
                for m in leg["maneuvers"]
            ]
        return Route(points, steps)


class Osrm:
    """Car routing with no length limit. Used only for trips Valhalla's server refuses."""

    METERS_PER_MILE = 1609.344
    max_straight_mi = math.inf

    def __init__(self, heading: int | None = None):
        self.heading = heading

    def routes(self, stops: list[Point], alternatives: bool = False) -> list[Route]:
        path = ";".join(f"{lon},{lat}" for lat, lon in stops)
        _, body = request_json(
            "routing",
            "GET",
            f"{OSRM_URL}/route/v1/driving/{path}",
            accept=(400,),
            params={
                "alternatives": str(ROUTES_WANTED) if alternatives else "false",
                "overview": "full",
                "geometries": "polyline6",
                "steps": "true",
                "continue_straight": "true",
                **self._bearings(len(stops)),
            },
        )
        return [self._parse(route) for route in body.get("routes", [])]

    def _bearings(self, stops: int) -> dict[str, str]:
        if self.heading is None:
            return {}
        return {"bearings": f"{self.heading},{HEADING_TOLERANCE}" + ";" * (stops - 1)}

    def _parse(self, route: dict) -> Route:
        steps = [
            Step(
                step["distance"] / self.METERS_PER_MILE,
                step["duration"],
                road_numbers(step.get("ref", "").split(";")),
                *_osrm_direction(step),
            )
            for leg in route["legs"]
            for step in leg["steps"]
        ]
        return Route(decode_polyline(route["geometry"]), steps)


def road_numbers(names) -> tuple[str, ...]:
    """ "I 80 West" and "I 80" both become "I-80". Local street names are dropped."""
    matches = (ROAD_NUMBER.match(name.strip()) for name in names)
    return tuple(dict.fromkeys(f"{m[1]}-{m[2]}" for m in matches if m))


OSRM_VERBS = {
    "merge": "Merge",
    "on ramp": "Take the ramp",
    "off ramp": "Take the exit",
    "fork": "Keep",
    "roundabout": "Enter the roundabout",
    "rotary": "Enter the roundabout",
}


def _osrm_direction(step: dict) -> tuple[str, str]:
    """OSRM sends codes and no sentence, so this writes one."""
    maneuver = step["maneuver"]
    kind, side = maneuver["type"], maneuver.get("modifier", "straight")
    road = step.get("ref", "").split(";")[0].strip() or step.get("name", "")
    if kind == "depart":
        return "depart", f"Start on {road}" if road else "Start driving"
    if kind == "arrive":
        return "arrive", "You have arrived"

    onto = f" onto {road}" if road else ""
    if signed := step.get("destinations", "").split(":")[-1].split(",")[0].strip():
        onto += f" toward {signed}"
    if kind in ("new name", "notification") or side == "straight" and kind not in OSRM_VERBS:
        return "straight", f"Continue{onto}"
    if side == "uturn":
        return "u-turn", f"Make a U-turn{onto}"

    plain_side = side.removeprefix("slight ").removeprefix("sharp ")
    if kind in OSRM_VERBS:
        verb = OSRM_VERBS[kind]
        if kind == "fork":
            verb += f" {plain_side}"
        turn = {"merge": "merge", "roundabout": "roundabout", "rotary": "roundabout"}.get(kind)
        return turn or (f"slight-{plain_side}" if plain_side != "straight" else "straight"), (
            verb + onto
        )
    turn = side.replace(" ", "-") if side.startswith("slight") else plain_side
    return turn, f"{'Bear' if side.startswith('slight') else 'Turn'} {plain_side}{onto}"
