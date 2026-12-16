"""Plans a trip: routes, then weather at each arrival time, then risk, then a recommendation."""

from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

from .domain.checkpoints import Checkpoint, path_between, place_checkpoints
from .domain.corridor import Grid, corridor_grid
from .domain.geo import Point, simplify
from .domain.ranking import Exposure, Ranking, rank, verdict
from .domain.risk import Assessment, Weather, assess
from .domain.route import Route
from .providers.routing import RouteOptions, find_routes
from .providers.weather import Forecast, LiveWeather, SimulatedStorm, cells_for, snap_to_cell

HEATMAP_HOURS = 48
HOUR = 3600

# Open-Meteo's free tier allows 600 calls a minute and a location counts as one. These keep a
# typical plan near 300. The largest sizes are used as they are, even when over the limit.
CHECKPOINT_CELL_SIZES = (0.1, 0.15, 0.2, 0.25, 0.35, 0.5)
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
    simulate_storm: bool = False


@dataclass(frozen=True)
class CheckpointReport:
    checkpoint: Checkpoint
    weather: Weather | None
    assessment: Assessment
    path: list[Point]


@dataclass(frozen=True)
class RouteReport:
    route: Route
    checkpoints: list[CheckpointReport]
    exposure: Exposure


@dataclass(frozen=True)
class Heatmap:
    grid: Grid
    start: int
    hours: int
    weather: list[list[Weather | None]]  # [hour][grid point]


@dataclass(frozen=True)
class Plan:
    request: TripRequest
    truck_aware: bool
    weather_source: str
    forecast_cell_deg: float
    routes: list[RouteReport]  # best first
    ranking: Ranking
    verdict: str
    heatmap: Heatmap


def plan_trip(request: TripRequest) -> Plan:
    options = find_routes(request.origin, request.destination, request.load_lb)
    departure = request.departure.timestamp()
    placed = [place_checkpoints(r, departure, request.interval_mi) for r in options.routes]
    weather_source = _weather_source(request, options)

    checkpoint_points = [c.point for checkpoints in placed for c in checkpoints]
    cell = cells_for(checkpoint_points, CHECKPOINT_CELL_LIMIT, CHECKPOINT_CELL_SIZES)
    grid = corridor_grid([r.points for r in options.routes], HEATMAP_STEPS, HEATMAP_POINT_LIMIT)

    last_arrival = max(checkpoints[-1].eta for checkpoints in placed)
    forecasts = weather_source.forecasts(
        [*(snap_to_cell(p, cell) for p in checkpoint_points), *grid.points],
        start=departure,
        end=max(last_arrival, departure + HEATMAP_HOURS * HOUR) + HOUR,
    )

    reports = [
        _report_route(route, checkpoints, forecasts, cell, request.load_lb)
        for route, checkpoints in zip(options.routes, placed)
    ]
    ranking = rank([report.exposure for report in reports])
    ordered = [reports[i] for i in ranking.order]
    return Plan(
        request=request,
        truck_aware=options.truck_aware,
        weather_source=weather_source.name,
        forecast_cell_deg=cell,
        routes=ordered,
        ranking=ranking,
        verdict=verdict(ordered[0].exposure),
        heatmap=_heatmap(grid, forecasts, departure),
    )


def _weather_source(request: TripRequest, options: RouteOptions) -> LiveWeather | SimulatedStorm:
    if not request.simulate_storm:
        return LiveWeather()
    fastest = options.routes[0]
    middle = place_checkpoints(fastest, request.departure.timestamp(), fastest.miles / 2)[1]
    return SimulatedStorm(center=middle.point, peak=middle.eta)


def _report_route(
    route: Route,
    checkpoints: list[Checkpoint],
    forecasts: dict[Point, Forecast],
    cell: float,
    load_lb: int,
) -> RouteReport:
    # About a pixel at the zoom where the whole trip fits the screen.
    tolerance = min(0.25, route.miles / 4000)
    reports = []
    for checkpoint in checkpoints:
        forecast = forecasts.get(snap_to_cell(checkpoint.point, cell))
        weather = forecast.at(checkpoint.eta) if forecast else None
        reports.append(
            CheckpointReport(
                checkpoint=checkpoint,
                weather=weather,
                assessment=assess(weather, load_lb),
                path=simplify(
                    path_between(route, checkpoint.start_mile, checkpoint.end_mile), tolerance
                ),
            )
        )
    exposure = Exposure.from_stretches(
        ((r.assessment.level, r.checkpoint.owned_miles) for r in reports), route.seconds
    )
    return RouteReport(route, reports, exposure)


def _heatmap(grid: Grid, forecasts: dict[Point, Forecast], departure: float) -> Heatmap:
    columns = [forecasts.get(point) for point in grid.points]
    return Heatmap(
        grid=grid,
        start=int(departure),
        hours=HEATMAP_HOURS,
        weather=[
            [f.at(departure + hour * HOUR) if f else None for f in columns]
            for hour in range(HEATMAP_HOURS + 1)
        ],
    )


def local_to_aware(naive: datetime, timezone: str) -> datetime:
    return naive.replace(tzinfo=ZoneInfo(timezone))
