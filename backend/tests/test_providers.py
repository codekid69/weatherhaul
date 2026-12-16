"""Provider parsing and fallbacks, with the network replaced."""

import pytest

from planner.domain.risk import Weather
from planner.domain.route import Route, Step
from planner.errors import ProviderBusyError, ProviderError
from planner.providers import alerts, http, places, road_ahead, routing, weather
from planner.providers.routing import pick_distinct, road_numbers
from planner.providers.weather import Forecast, LiveWeather, SimulatedStorm, cells_for, snap_to_cell
from planner.providers.weather.forecast import HOUR
from planner.providers.weather.nws import parse


@pytest.fixture(autouse=True)
def empty_cache():
    weather._cache.clear()


class TestForecast:
    forecast = Forecast(0, wind=[10, 20, 30], gust=[20, 30, 40], rain=[0, 0.1, 0.6], snow=[0, 0, 0])

    def test_wind_is_interpolated_and_rain_uses_the_hour_being_driven(self):
        # 00:30 falls in the hour ending 01:00, so it takes that hour's rain total.
        assert self.forecast.at(HOUR / 2) == Weather(15, 25, 0.1, 0)

    def test_exact_hours_use_their_own_values(self):
        assert self.forecast.at(2 * HOUR) == Weather(30, 40, 0.6, 0)

    def test_scored_values_match_the_displayed_precision(self):
        weather = Forecast(0, [24.96], [30.04], [0.098], [0.494]).at(0)
        assert weather == Weather(25.0, 30.0, 0.1, 0.49)

    @pytest.mark.parametrize("moment", [-1, 2 * HOUR + 1])
    def test_moments_outside_the_forecast_have_no_weather(self, moment):
        assert self.forecast.at(moment) is None

    def test_a_gap_in_the_data_is_not_calm_weather(self):
        assert Forecast(0, [10], [20], [None], [0]).at(0) is None


class FakeSource:
    batch_size = 2

    def __init__(self, name, fails=False):
        self.name, self.fails, self.requested = name, fails, []

    def download(self, cells, first, last):
        if self.fails:
            raise ProviderBusyError("busy")
        self.requested += cells
        hours = (last - first) // HOUR + 1
        return [Forecast(first, *([float(lat)] * hours for _ in range(4))) for lat, _ in cells]


class TestLiveWeather:
    cells = [(1, 1), (2, 2), (3, 3), (1, 1)]

    def test_each_cell_is_fetched_once_then_cached(self):
        source = FakeSource("a")
        first = LiveWeather([source]).forecasts(self.cells, 0, HOUR)
        LiveWeather([source]).forecasts(self.cells, 0, HOUR)
        assert source.requested == [(1, 1), (2, 2), (3, 3)]
        assert first[(3, 3)].wind[0] == 3

    def test_another_departure_on_the_same_day_reuses_the_forecast(self):
        source = FakeSource("a")
        LiveWeather([source]).forecasts([(1, 1)], 6 * HOUR, 9 * HOUR)
        LiveWeather([source]).forecasts([(1, 1)], 8 * HOUR, 11 * HOUR)
        assert source.requested == [(1, 1)]

    def test_falls_back_when_the_first_source_is_busy(self):
        live = LiveWeather([FakeSource("a", fails=True), FakeSource("b")])
        assert len(live.forecasts(self.cells, 0, HOUR)) == 3
        assert live.name == "b"

    def test_falls_back_when_the_first_source_does_not_cover_the_trip(self):
        outside = FakeSource("a")
        outside.download = lambda cells, *_: (
            [Forecast(0, *([None] * 49 for _ in "1234"))] * len(cells)
        )
        live = LiveWeather([outside, FakeSource("b")])
        live.forecasts(self.cells, 0, HOUR)
        assert live.name == "b"

    def test_raises_when_every_source_fails(self):
        with pytest.raises(ProviderBusyError):
            LiveWeather([FakeSource("a", fails=True)]).forecasts(self.cells, 0, HOUR)


NWS_XML = """<dwml><data>
  <time-layout><layout-key>hourly</layout-key>
    <start-valid-time>1970-01-01T00:00:00+00:00</start-valid-time>
    <start-valid-time>1970-01-01T01:00:00+00:00</start-valid-time>
    <start-valid-time>1970-01-01T04:00:00+00:00</start-valid-time></time-layout>
  <time-layout><layout-key>six</layout-key>
    <start-valid-time>1970-01-01T00:00:00+00:00</start-valid-time>
    <end-valid-time>1970-01-01T06:00:00+00:00</end-valid-time></time-layout>
  <parameters applicable-location="point2">
    <wind-speed type="sustained" time-layout="hourly"><value>10</value><value>20</value><value>30</value></wind-speed>
    <wind-speed type="gust" time-layout="hourly"><value>20</value><value>30</value><value>40</value></wind-speed>
    <precipitation type="liquid" time-layout="six"><value>1.20</value></precipitation>
    <precipitation type="snow" time-layout="six"><value>6.0</value></precipitation>
  </parameters></data></dwml>"""  # noqa: E501


def test_weather_service_units_periods_and_melted_snow():
    missing, forecast = parse(NWS_XML, 2, range(0, 5 * HOUR, HOUR))
    assert missing.at(HOUR) is None  # point1 is absent, for example outside the US
    assert forecast.wind == pytest.approx([11.5, 23.0, 23.0, 23.0, 34.5], abs=0.1)
    assert forecast.snow[1:] == [1.0] * 4  # 6 inches over 6 hours
    assert forecast.rain[1:] == pytest.approx([0.1] * 4)  # 0.2 liquid less 0.1 of melted snow


def test_storm_is_strongest_at_its_centre_and_fades():
    centre = (40.0, -100.0)
    near, far = centre, (43.0, -100.0)
    forecasts = SimulatedStorm(centre, peak=0).forecasts([near, far], 0, HOUR)
    assert forecasts[near].wind[0] == pytest.approx(52)
    assert forecasts[far].wind[0] < 12


def test_cells_grow_only_when_over_budget():
    points = [(40, -100 + i * 0.1) for i in range(50)]
    assert cells_for(points, limit=100, sizes=(0.1, 0.5)) == 0.1
    assert cells_for(points, limit=20, sizes=(0.1, 0.5)) == 0.5
    assert snap_to_cell((40.07, -99.93), 0.1) == (40.1, -99.9)


def line(lat, hours):
    return Route([(lat, i / 50) for i in range(100)], [Step(138, hours * 3600)])


def test_repeats_and_slow_routes_are_not_offered():
    fast, repeat, other, slow = line(0, 2), line(0.005, 2.1), line(0.5, 2.5), line(1, 4)
    assert pick_distinct([slow, other, repeat, fast]) == [fast, other]


def test_road_numbers_are_normalised():
    assert road_numbers(["I 80 West", "I 80", "US 30", "Main Street"]) == ("I-80", "US-30")


def test_the_second_engine_takes_over_when_the_first_is_down(monkeypatch):
    def down(*_, **__):
        raise ProviderError("down")

    routes = [line(0, 2), line(0.5, 2.5), line(1, 2.6)]
    monkeypatch.setattr(routing.Valhalla, "routes", down)
    monkeypatch.setattr(routing.Osrm, "routes", lambda *_, **__: routes)
    options = routing.find_routes((0, 0), (0, 2), 20_000)
    assert options.routes == routes
    assert not options.truck_aware


def test_detour_points_survive_a_failed_highway_lookup(monkeypatch):
    def down(*_, **__):
        raise ProviderError("down")

    monkeypatch.setattr(routing, "request_json", down)
    assert routing.snap_to_highways([(40, -100)]) == [(40, -100)]


def test_a_failed_detour_keeps_the_routes_already_found(monkeypatch):
    good = [line(0, 2), line(0.5, 2.5)]

    def flaky(self, stops, alternatives=False):
        if alternatives:
            return good
        raise ProviderBusyError("busy")

    monkeypatch.setattr(routing.Valhalla, "routes", flaky)
    monkeypatch.setattr(routing, "snap_to_highways", lambda points: points)
    options = routing.find_routes((0, 0), (0, 2.1), 20_000)
    assert options.routes == good
    assert options.truck_aware


def test_an_unreadable_answer_is_a_provider_failure(monkeypatch):
    class Page:
        status_code = 200

        def json(self):
            raise ValueError("not JSON")

    monkeypatch.setattr(http, "request", lambda *_, **__: Page())
    with pytest.raises(ProviderError):
        http.request_json("weather", "GET", "https://example.com")


class TestAlertFeed:
    @staticmethod
    def feature():
        attributes = {
            "prod_type": "Wind Advisory",
            "sig": "Y",
            "onset": "2026-12-16T03:00:00-07:00",
            "ends": " ",
            "expiration": "2026-12-16T17:00:00-07:00",
        }
        ring = [[-105, 41], [-104, 41], [-104, 42], [-105, 41]]
        return {"attributes": attributes, "geometry": {"rings": [ring]}}

    @pytest.fixture(autouse=True)
    def answers(self, monkeypatch):
        """Queue of feature counts the service will answer with."""
        counts = []
        monkeypatch.setattr(alerts, "_saved", None)
        monkeypatch.setattr(alerts.time, "sleep", lambda _: None)
        monkeypatch.setattr(
            alerts,
            "request_json",
            lambda *_, **__: (200, {"features": [self.feature()] * counts.pop(0)}),
        )
        return counts

    def test_a_blank_answer_is_retried(self, answers):
        answers += [0, 40]
        assert len(alerts.current()) == 40

    def test_a_feed_that_stays_blank_is_a_failure_and_not_good_weather(self, answers):
        answers += [0, 0]
        with pytest.raises(ProviderError):
            alerts.current()

    def test_a_blank_answer_keeps_the_last_good_alerts(self, answers, monkeypatch):
        answers += [40]
        alerts.current()
        monkeypatch.setattr(alerts, "REFRESH_SECONDS", 0)
        answers += [0, 0]
        assert len(alerts.current()) == 40

    def test_a_missing_end_falls_back_to_the_expiry(self, answers):
        answers += [40]
        assert alerts.current()[0].end - alerts.current()[0].start == 14 * HOUR


@pytest.mark.parametrize(
    ("step", "expected"),
    [
        ({"type": "depart"}, ("depart", "Start on Main St")),
        ({"type": "turn", "modifier": "sharp left"}, ("left", "Turn left onto Main St")),
        ({"type": "turn", "modifier": "slight right"}, ("slight-right", "Bear right onto Main St")),
        ({"type": "fork", "modifier": "slight left"}, ("slight-left", "Keep left onto Main St")),
        ({"type": "new name", "modifier": "straight"}, ("straight", "Continue onto Main St")),
        ({"type": "arrive"}, ("arrive", "You have arrived")),
    ],
)
def test_second_engine_directions_are_written_out(step, expected):
    assert routing._osrm_direction({"maneuver": step, "name": "Main St"}) == expected


def test_road_ahead_joins_equal_stretches():
    plain = {"length": 1.0, "speed_limit": 65}
    stretches = road_ahead.join([plain, plain, plain | {"bridge": True}, plain | {"tunnel": True}])
    assert [(s.start_mile, s.end_mile, s.level) for s in stretches] == [
        (0, 2, "ground"),
        (2, 3, "bridge"),
        (3, 4, "tunnel"),
    ]


def test_a_moving_truck_stays_on_its_own_road(monkeypatch):
    sent = []

    def record(*_, json, **__):
        sent.append(json["locations"])
        return 400, {}

    monkeypatch.setattr(routing, "request_json", record)
    routing.Valhalla(30, heading=180).routes([(39, -104), (38, -104)])
    assert sent[0][0]["heading"] == 180
    assert "heading" not in sent[0][1]
    assert routing.Osrm(heading=180)._bearings(3) == {"bearings": "180,45;;"}


def test_a_city_comes_before_places_named_after_it(monkeypatch):
    def feature(name, kind):
        info = {"name": name, "type": kind, "state": "Missouri", "countrycode": "US"}
        return {"properties": info, "geometry": {"coordinates": [-90.2, 38.6]}}

    asked = []

    def answer(*_, params, **__):
        asked.append(params["q"])
        airport, city = feature("Saint Louis Airport", "house"), feature("Saint Louis", "city")
        return 200, {"features": [airport, city]}

    monkeypatch.setattr(places, "request_json", answer)
    places.search.cache_clear()
    assert [p["name"] for p in places.search("St. Louis")] == ["Saint Louis", "Saint Louis Airport"]
    assert asked == ["saint louis"]
