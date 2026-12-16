"""The plan endpoint end to end, with routing faked and the simulated storm as weather."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.test import Client

from planner import service
from planner.domain.route import Route, Step
from planner.errors import NoRouteError
from planner.providers.routing import RouteOptions

CHICAGO = ZoneInfo("America/Chicago")


def west(lat, hours, road):
    points = [(lat, -90 - i * 0.05) for i in range(101)]
    route = Route(points, [])
    return Route(points, [Step(route.miles, hours * 3600, (road,))])


@pytest.fixture
def query(monkeypatch):
    routes = [west(41.0, 5, "I-80"), west(43.5, 6, "I-90"), west(41.6, 5.5, "US-30")]
    monkeypatch.setattr(service, "find_routes", lambda *_: RouteOptions(routes, True))
    tomorrow = datetime.now(CHICAGO) + timedelta(days=1)
    return {
        "origin": "41,-90",
        "destination": "41,-95",
        "departure": tomorrow.strftime("%Y-%m-%dT08:00"),
        "load_lb": 38_000,
        "interval": 25,
        "storm": 1,
    }


def get(query):
    return Client(SERVER_NAME="localhost").get("/api/plan", query)


def test_recommends_the_route_around_the_storm(query):
    body = get(query).json()
    assert len(body["routes"]) == 3
    assert body["routes"][0]["roads"] == ["I-90"]
    assert body["decided_by"] == "no_travel_miles"
    through_storm = next(r for r in body["routes"] if r["id"] == body["compared_with"])
    assert through_storm["roads"] == ["I-80"]
    assert through_storm["exposure"]["worst"] == "no_travel"


def test_departure_is_read_as_local_time_at_the_origin(query):
    trip = get(query).json()["trip"]
    assert trip["origin_timezone"] == "America/Chicago"
    assert datetime.fromtimestamp(trip["departure"], CHICAGO).hour == 8


def test_load_weight_changes_the_result(query):
    light = get(query | {"load_lb": 10_000}).json()
    heavy = get(query).json()

    def no_travel(body):
        return sum(r["exposure"]["miles"]["no_travel"] for r in body["routes"])

    assert no_travel(light) == 0 < no_travel(heavy)


def test_heatmap_covers_48_hours_for_every_grid_point(query):
    heatmap = get(query).json()["heatmap"]
    assert len(heatmap["wind"]) == 49
    assert all(len(hour) == len(heatmap["nodes"]) for hour in heatmap["wind"])
    assert max(heatmap["nodes"]) < heatmap["rows"] * heatmap["columns"]


def test_checkpoint_paths_join_into_one_line(query):
    for route in get(query).json()["routes"]:
        paths = [c["path"] for c in route["checkpoints"]]
        assert all(a[-1] == b[0] for a, b in zip(paths, paths[1:]))


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"origin": ""}, "origin"),
        ({"origin": "chicago"}, "origin"),
        ({"destination": "41,-90.01"}, "destination"),
        ({"departure": "2020-01-01T08:00"}, "departure"),
        ({"departure": "2099-01-01T08:00"}, "departure"),
        ({"load_lb": -1}, "load_lb"),
        ({"load_lb": 90_000}, "load_lb"),
        ({"interval": 12}, "interval"),
    ],
)
def test_bad_input_names_the_field(query, change, field):
    response = get(query | change)
    assert response.status_code == 400
    assert field in response.json()["error"]["fields"]


def test_unroutable_trip_explains_itself(query, monkeypatch):
    def no_route(*_):
        raise NoRouteError("No drivable route between these places.")

    monkeypatch.setattr(service, "find_routes", no_route)
    response = get(query)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "no_route"
    assert response.headers["Cache-Control"] == "no-store"
