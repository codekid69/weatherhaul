"""Plans a trip: routes, then weather at each arrival time, then risk, then a recommendation."""

import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

from .domain.alerts import Alert, AlertOnRoute, alerts_met, near
from .domain.checkpoints import Checkpoint, place_checkpoints
from .domain.corridor import Grid, corridor_grid
from .domain.geo import Point
from .domain.ranking import Exposure, Ranking, rank, verdict
from .domain.risk import Assessment, Weather, assess
from .domain.route import Route
from .errors import ProviderError
from .providers import alerts as alert_service
from .providers.routing import RouteOptions, find_routes
from .providers.weather import Forecast, LiveWeather, SimulatedStorm, cells_for, snap_to_cell

logger = logging.getLogger(__name__)

HEATMAP_HOURS = 48
LATER_DEPARTURE_HOURS = 24  # how far ahead to look for a safer start
HOUR = 3600

# Open-Meteo's free tier allows 600 calls a minute and a location counts as one. These keep a
# typical plan near 300. The largest sizes are used as they are, even when over the limit.
CHECKPOINT_CELL_SIZES = (0.05, 0.1, 0.15, 0.2, 0.25, 0.35, 0.5)
CHECKPOINT_CELL_LIMIT = 180
HEATMAP_STEPS = (0.25, 0.35, 0.5, 0.75, 1.0, 1.5, 2.0)
HEATMAP_POINT_LIMIT = 130


@dataclass(frozen=True)
class TripRequest:
    origin: Point
    destination: Point
    departure: datetime  # aware
    load_lb: int
    interval_mi: int
    storm_anchor: float | None = None  # simulate a storm timed for a truck leaving at this moment
    rest_breaks: bool = False
    heading: int | None = None  # degrees, when the truck is already moving

    @property
    def is_simulated(self) -> bool:
        return self.storm_anchor is not None


@dataclass(frozen=True)
class CheckpointReport:
    checkpoint: Checkpoint
    weather: Weather | None
    assessment: Assessment


@dataclass(frozen=True)
class RouteReport:
    route: Route
    checkpoints: list[CheckpointReport]
    exposure: Exposure
    alerts: list[AlertOnRoute]


@dataclass(frozen=True)
class LaterDeparture:
    moment: float
    route: int  # position in Plan.routes
    verdict: str


@dataclass(frozen=True)
class Heatmap:
    grid: Grid
    road_points: list[Point]  # checkpoint forecasts, so the map agrees with the checkpoints
    start: int
    hours: int
    weather: list[list[Weather | None]]  # [hour][grid points, then road points]


@dataclass(frozen=True)
class Plan:
    request: TripRequest
    truck_aware: bool
    weather_source: str
    forecast_cell_deg: float
    routes: list[RouteReport]  # best first
    ranking: Ranking
    verdict: str
    alerts_checked: bool
    later_departure: LaterDeparture | None
    heatmap: Heatmap


def plan_trip(request: TripRequest) -> Plan:
    options = find_routes(request.origin, request.destination, request.load_lb, request.heading)
    departure = request.departure.timestamp()
    placed = [
        place_checkpoints(r, departure, request.interval_mi, request.rest_breaks)
        for r in options.routes
    ]
    weather_source = _weather_source(request, options)

    checkpoint_points = [c.point for checkpoints in placed for c in checkpoints]
    cell = cells_for(checkpoint_points, CHECKPOINT_CELL_LIMIT, CHECKPOINT_CELL_SIZES)
    grid = corridor_grid([r.points for r in options.routes], HEATMAP_STEPS, HEATMAP_POINT_LIMIT)
    last_arrival = max(checkpoints[-1].eta for checkpoints in placed)

    with ThreadPoolExecutor(1) as pool:
        alerts_lookup = pool.submit(_find_alerts, request, checkpoint_points)
        forecasts = weather_source.forecasts(
            [*(snap_to_cell(p, cell) for p in checkpoint_points), *grid.points],
            start=departure,
            end=max(last_arrival + LATER_DEPARTURE_HOURS * HOUR, departure + HEATMAP_HOURS * HOUR)
            + HOUR,
        )
        alerts = alerts_lookup.result()

    reports = [
        _report_route(route, checkpoints, forecasts, cell, request.load_lb, alerts or [])
        for route, checkpoints in zip(options.routes, placed)
    ]
    ranking = rank([report.exposure for report in reports])
    ordered = [reports[i] for i in ranking.order]
    decision = verdict(ordered[0].exposure, _has_warning(ordered[0].alerts))
    return Plan(
        request=request,
        truck_aware=options.truck_aware,
        weather_source=weather_source.name,
        forecast_cell_deg=cell,
        routes=ordered,
        ranking=ranking,
        verdict=decision,
        alerts_checked=alerts is not None,
        later_departure=None
        if decision == "go"
        else _safer_departure(ordered, decision, forecasts, cell, request, alerts or []),
        heatmap=_heatmap(grid, checkpoint_points, cell, forecasts, departure),
    )


def _find_alerts(request: TripRequest, points: list[Point]) -> list[Alert] | None:
    """None when they could not be checked. A plan without them is still worth having."""
    if request.is_simulated:
        return []  # real alerts would contradict made-up weather
    try:
        return near(alert_service.current(), points)
    except ProviderError as error:
        logger.warning("alerts unavailable: %s", error)
        return None


def _has_warning(alerts: list[AlertOnRoute]) -> bool:
    return any(met.alert.is_warning for met in alerts)


def _safer_departure(
    reports: list[RouteReport],
    current: str,
    forecasts: dict[Point, Forecast],
    cell: float,
    request: TripRequest,
    alerts: list[Alert],
) -> LaterDeparture | None:
    """The first hour in the next day that gives a better verdict, from forecasts already here."""
    order = ("go", "caution", "stop")
    for hours in range(1, LATER_DEPARTURE_HOURS + 1):
        delay = hours * HOUR
        exposures = [
            Exposure.from_stretches(
                (
                    (_assess(c, forecasts, cell, request.load_lb, delay)[1].level, c.owned_miles)
                    for c in (r.checkpoint for r in report.checkpoints)
                ),
                report.exposure.seconds,
            )
            for report in reports
        ]
        best = rank(exposures).order[0]
        checkpoints = [r.checkpoint for r in reports[best].checkpoints]
        later = verdict(exposures[best], _has_warning(alerts_met(alerts, checkpoints, delay)))
        if order.index(later) < order.index(current):
            return LaterDeparture(request.departure.timestamp() + delay, best, later)
    return None


def _assess(
    checkpoint: Checkpoint,
    forecasts: dict[Point, Forecast],
    cell: float,
    load_lb: int,
    delay: float = 0,
) -> tuple[Weather | None, Assessment]:
    forecast = forecasts.get(snap_to_cell(checkpoint.point, cell))
    weather = forecast.at(checkpoint.eta + delay) if forecast else None
    return weather, assess(weather, load_lb)


def _weather_source(request: TripRequest, options: RouteOptions) -> LiveWeather | SimulatedStorm:
    if request.storm_anchor is None:
        return LiveWeather()
    fastest = options.routes[0]
    middle = place_checkpoints(fastest, request.storm_anchor, fastest.miles / 2)[1]
    return SimulatedStorm(center=middle.point, peak=middle.eta)


def _report_route(
    route: Route,
    checkpoints: list[Checkpoint],
    forecasts: dict[Point, Forecast],
    cell: float,
    load_lb: int,
    alerts: list[Alert],
) -> RouteReport:
    reports = []
    for checkpoint in checkpoints:
        weather, assessment = _assess(checkpoint, forecasts, cell, load_lb)
        reports.append(
            CheckpointReport(
                checkpoint=checkpoint,
                weather=weather,
                assessment=assessment,
            )
        )
    exposure = Exposure.from_stretches(
        ((r.assessment.level, r.checkpoint.owned_miles) for r in reports),
        seconds=checkpoints[-1].eta - checkpoints[0].eta,
    )
    return RouteReport(route, reports, exposure, alerts_met(alerts, checkpoints))


def _heatmap(
    grid: Grid,
    checkpoint_points: list[Point],
    cell: float,
    forecasts: dict[Point, Forecast],
    departure: float,
) -> Heatmap:
    by_cell = {snap_to_cell(point, cell): point for point in checkpoint_points}
    columns = [forecasts.get(point) for point in (*grid.points, *by_cell)]
    return Heatmap(
        grid=grid,
        road_points=list(by_cell.values()),
        start=int(departure),
        hours=HEATMAP_HOURS,
        weather=[
            [f.at(departure + hour * HOUR) if f else None for f in columns]
            for hour in range(HEATMAP_HOURS + 1)
        ],
    )


def local_to_aware(naive: datetime, timezone: str) -> datetime:
    return naive.replace(tzinfo=ZoneInfo(timezone))
