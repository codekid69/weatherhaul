"""The plan endpoint end to end, with routing faked and the simulated storm as weather."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.test import Client

from planner import service
from planner.domain.alerts import Alert
from planner.domain.geo import decode_polyline
from planner.domain.route import Route, Step
from planner.errors import NoRouteError, ProviderError
from planner.providers import places
from planner.providers.routing import RouteOptions
from planner.providers.weather import Forecast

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
    values = len(heatmap["nodes"]) + len(heatmap["road_points"])
    assert all(len(hour) == values for hour in heatmap["wind"])
    assert max(heatmap["nodes"]) < heatmap["rows"] * heatmap["columns"]


def test_the_route_line_runs_from_origin_to_destination(query):
    for route in get(query).json()["routes"]:
        line = decode_polyline(route["line"], precision=5)
        first, last = route["checkpoints"][0], route["checkpoints"][-1]
        assert line[0] == pytest.approx(first["position"][::-1], abs=1e-4)
        assert line[-1] == pytest.approx(last["position"][::-1], abs=1e-4)


def test_a_bad_forecast_comes_with_a_safer_departure(query, monkeypatch):
    only_through_the_storm = [west(41.0, 5, "I-80")]
    monkeypatch.setattr(
        service, "find_routes", lambda *_: RouteOptions(only_through_the_storm, True)
    )
    body = get(query).json()
    later = body["later_departure"]
    assert body["verdict"] == "stop"
    assert later["verdict"] in ("go", "caution")
    hours = (later["departure"] - body["trip"]["departure"]) / 3600
    assert 1 <= hours <= 24


def test_leaving_later_meets_the_same_storm(query):
    first = get(query).json()
    next_day = (datetime.now(CHICAGO) + timedelta(days=2)).strftime("%Y-%m-%dT08:00")
    anchored = query | {"departure": next_day, "storm": first["trip"]["departure"]}

    def no_travel(body):
        return sum(r["exposure"]["miles"]["no_travel"] for r in body["routes"])

    assert no_travel(get(query | {"departure": next_day}).json()) > 0  # a new storm
    assert no_travel(get(anchored).json()) == 0  # the first one has moved on


def test_rest_breaks_move_arrival_but_not_driving_time(query, monkeypatch):
    long_haul = [west(41.0, 20, "I-80")]
    monkeypatch.setattr(service, "find_routes", lambda *_: RouteOptions(long_haul, True))
    route = get(query | {"rest": 1}).json()["routes"][0]
    assert route["driving_seconds"] == 20 * 3600
    assert route["seconds"] == 31 * 3600  # one 10 hour rest and two 30 minute breaks


def test_an_official_warning_is_shown_and_rules_out_a_plain_go(query, monkeypatch):
    square = [(40, -93), (42, -93), (42, -92), (40, -92), (40, -93)]
    warning = Alert("High Wind Warning", True, 0, 9e9, [square])
    monkeypatch.setattr(service.alert_service, "current", lambda: [warning])
    monkeypatch.setattr(
        service.LiveWeather, "forecasts", lambda self, cells, **_: {c: _calm() for c in cells}
    )
    body = get(query | {"storm": ""}).json()
    best = body["routes"][0]
    assert body["verdict"] == "caution"
    assert best["exposure"]["worst"] == "low"  # the brief's scoring is untouched
    assert best["alerts"][0]["event"] == "High Wind Warning"
    assert best["alerts"][0]["url"].startswith("https://forecast.weather.gov/MapClick.php?lat=41")


def test_a_plan_survives_without_the_alert_service(query, monkeypatch):
    def down():
        raise ProviderError("down")

    monkeypatch.setattr(service.alert_service, "current", down)
    monkeypatch.setattr(
        service.LiveWeather, "forecasts", lambda self, cells, **_: {c: _calm() for c in cells}
    )
    body = get(query | {"storm": ""}).json()
    assert body["verdict"] == "go"
    assert body["trip"]["alerts_checked"] is False


def _calm():
    start = int(datetime.now().timestamp() // 3600) * 3600
    return Forecast(start, *([1.0] * 24 * 6, [1.0] * 24 * 6, [0.0] * 24 * 6, [0.0] * 24 * 6))


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"origin": ""}, "origin"),
        ({"origin": "chicago"}, "origin"),
        ({"destination": "41,-90.01"}, "destination"),
        ({"destination": "51.5,-0.1"}, "destination"),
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


def test_examples_put_the_roughest_weather_first(monkeypatch):
    around_atlanta = [(33, -85), (35, -85), (35, -84), (33, -84), (33, -85)]
    warning = Alert("Winter Storm Warning", True, 0, 9e9, [around_atlanta])
    monkeypatch.setattr(service.alert_service, "current", lambda: [warning])
    body = Client(SERVER_NAME="localhost").get("/api/examples").json()
    first = body["examples"][0]
    assert (first["origin"]["name"], first["destination"]["name"]) == ("Nashville", "Atlanta")
    assert first["alert"] == "Winter Storm Warning"
    assert len(body["examples"]) == 4


def test_a_dropped_pin_keeps_its_exact_position(monkeypatch):
    info = {"housenumber": "1701", "street": "Wynkoop St", "city": "Denver", "state": "Colorado"}
    answer = {"features": [{"properties": info | {"countrycode": "US"}}]}
    monkeypatch.setattr(places, "request_json", lambda *_, **__: (200, answer))
    places.near.cache_clear()
    body = Client(SERVER_NAME="localhost").get("/api/spot", {"at": "39.75301,-105.00012"}).json()
    assert body["place"] == {
        "name": "1701 Wynkoop St",
        "detail": "Denver, Colorado",
        "lat": 39.75301,
        "lon": -105.00012,
        "timezone": "America/Denver",
    }


def test_a_spot_outside_the_country_is_refused():
    response = Client(SERVER_NAME="localhost").get("/api/spot", {"at": "28.6,77.2"})
    assert response.status_code == 400
    assert "lower 48" in response.json()["error"]["message"]
