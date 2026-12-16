"""Turns a Plan into the JSON the frontend reads. Compact, because the heatmap is large."""

from .domain.geo import Point
from .domain.ranking import Exposure
from .domain.risk import RAIN_IN_HR, SNOW_IN_HR, Weather, wind_thresholds_for_load
from .domain.route import name_routes
from .service import CheckpointReport, Heatmap, Plan, RouteReport
from .timezones import timezone_at

IDS = "ABC"  # best route first


def present_plan(plan: Plan) -> dict:
    request, ranking = plan.request, plan.ranking
    names = name_routes([report.route for report in plan.routes])
    return {
        "trip": {
            "departure": int(request.departure.timestamp()),
            "origin_timezone": timezone_at(*request.origin),
            "destination_timezone": timezone_at(*request.destination),
            "load_lb": request.load_lb,
            "interval_mi": request.interval_mi,
            "simulated": request.simulate_storm,
            "truck_aware": plan.truck_aware,
            "weather_source": plan.weather_source,
            "forecast_cell_deg": plan.forecast_cell_deg,
        },
        "verdict": plan.verdict,
        "compared_with": None if ranking.rival is None else IDS[ranking.order.index(ranking.rival)],
        "decided_by": ranking.decided_by,
        "routes": [
            _route(route_id, report, roads)
            for route_id, report, roads in zip(IDS, plan.routes, names)
        ],
        "thresholds": {
            "wind": wind_thresholds_for_load(request.load_lb),
            "rain": RAIN_IN_HR,
            "snow": SNOW_IN_HR,
        },
        "heatmap": _heatmap(plan.heatmap),
    }


def _route(route_id: str, report: RouteReport, roads: list[str]) -> dict:
    return {
        "id": route_id,
        "roads": roads,
        "miles": round(report.route.miles, 1),
        "seconds": round(report.route.seconds),
        "exposure": _exposure(report.exposure),
        "checkpoints": [_checkpoint(c) for c in report.checkpoints],
    }


def _exposure(exposure: Exposure) -> dict:
    average = exposure.average_risk
    return {
        "worst": exposure.worst.name.lower(),
        "average": None if average is None else round(average, 2),
        "miles": {level.name.lower(): round(miles, 1) for level, miles in exposure.miles.items()},
    }


def _checkpoint(report: CheckpointReport) -> dict:
    checkpoint, weather = report.checkpoint, report.weather
    return {
        "mile": round(checkpoint.mile, 1),
        "position": _position(checkpoint.point),
        "eta": round(checkpoint.eta),
        "timezone": timezone_at(*checkpoint.point),
        "level": report.assessment.level.name.lower(),
        "cause": report.assessment.cause,
        "load_rule": report.assessment.load_rule_applied,
        "weather": weather
        and {
            "wind": weather.wind_mph,
            "gust": weather.gust_mph,
            "rain": weather.rain_in_hr,
            "snow": weather.snow_in_hr,
        },
        "path": [_position(p) for p in report.path],
    }


def _heatmap(heatmap: Heatmap) -> dict:
    grid = heatmap.grid
    return {
        "south": grid.south,
        "west": grid.west,
        "step": grid.step,
        "rows": grid.rows,
        "columns": grid.columns,
        "nodes": [row * grid.columns + column for row, column in grid.nodes],
        "start": heatmap.start,
        "hours": heatmap.hours,
        "wind": _layer(heatmap.weather, lambda w: w.wind_mph),
        "rain": _layer(heatmap.weather, lambda w: w.rain_in_hr),
        "snow": _layer(heatmap.weather, lambda w: w.snow_in_hr),
    }


def _layer(hours: list[list[Weather | None]], read) -> list[list[float | None]]:
    return [[None if weather is None else read(weather) for weather in hour] for hour in hours]


def _position(point: Point) -> tuple[float, float]:
    """GeoJSON order: longitude first."""
    return round(point[1], 4), round(point[0], 4)
