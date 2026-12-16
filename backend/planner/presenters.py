"""Turns a Plan into the JSON the frontend reads. Compact, because the heatmap is large."""

import math

from .domain.alerts import AlertOnRoute
from .domain.geo import Point, encode_polyline, simplify
from .domain.ranking import Exposure
from .domain.risk import RAIN_IN_HR, SNOW_IN_HR, Weather, wind_thresholds_for_load
from .domain.route import Route, name_routes
from .service import CheckpointReport, Heatmap, LaterDeparture, Plan, RouteReport
from .timezones import timezone_at

# The official forecast for a spot, with its warnings in plain words.
FORECAST_PAGE = "https://forecast.weather.gov/MapClick.php?lat={:.4f}&lon={:.4f}"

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
            "simulated": request.is_simulated,
            "rest_breaks": request.rest_breaks,
            "alerts_checked": plan.alerts_checked,
            "truck_aware": plan.truck_aware,
            "weather_source": plan.weather_source,
            "forecast_cell_deg": plan.forecast_cell_deg,
        },
        "verdict": plan.verdict,
        "later_departure": _later(plan.later_departure),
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
        "seconds": round(report.exposure.seconds),
        "driving_seconds": round(report.route.seconds),
        "alerts": [_alert(met) for met in report.alerts],
        "exposure": _exposure(report.exposure),
        "checkpoints": [_checkpoint(c) for c in report.checkpoints],
        "line": encode_polyline(simplify(report.route.points, _road_tolerance(report.route))),
        "directions": [
            {"mile": round(mile, 2), "turn": step.turn, "text": step.instruction}
            for mile, step in report.route.directions()
        ],
    }


def _road_tolerance(route: Route) -> float:
    """Close enough to draw a ramp as a curve: 15 feet, more on the longest trips."""
    return max(0.003, route.miles / 200_000)


def _alert(met: AlertOnRoute) -> dict:
    alert = met.alert
    return {
        "event": alert.event,
        "is_warning": alert.is_warning,
        "first_mile": round(met.first_mile),
        "last_mile": round(met.last_mile),
        "until": None if math.isinf(alert.end) else round(alert.end),
        "url": FORECAST_PAGE.format(*met.point),
    }


def _later(later: LaterDeparture | None) -> dict | None:
    return later and {
        "departure": round(later.moment),
        "route": IDS[later.route],
        "verdict": later.verdict,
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
        "road_points": [_position(p) for p in heatmap.road_points],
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
