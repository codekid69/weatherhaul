"""Hourly forecasts from Open-Meteo: the primary source."""

import time
from datetime import UTC, datetime

from ...domain.geo import Point
from ..http import request_json
from .forecast import HOUR, Forecast

URL = "https://api.open-meteo.com/v1/forecast"
FORECAST_DAYS = 15  # the service covers 16 calendar days including today


class OpenMeteo:
    name = "Open-Meteo"
    batch_size = 100

    def download(self, cells: list[Point], first: int, last: int) -> list[Forecast]:
        horizon = (int(time.time() // HOUR) + FORECAST_DAYS * 24) * HOUR
        _, body = request_json(
            "weather",
            "GET",
            URL,
            params={
                "latitude": ",".join(f"{lat:g}" for lat, _ in cells),
                "longitude": ",".join(f"{lon:g}" for _, lon in cells),
                "hourly": "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall",
                "wind_speed_unit": "mph",
                "precipitation_unit": "inch",
                "timeformat": "unixtime",
                "start_hour": _iso_hour(first),
                "end_hour": _iso_hour(min(last, horizon)),
            },
        )
        return [_parse(place["hourly"]) for place in (body if isinstance(body, list) else [body])]


def _parse(hourly: dict) -> Forecast:
    # The source splits liquid rain into large-scale rain and convective showers.
    rain = [
        None if a is None or b is None else a + b for a, b in zip(hourly["rain"], hourly["showers"])
    ]
    return Forecast(
        start=hourly["time"][0],
        wind=hourly["wind_speed_10m"],
        gust=hourly["wind_gusts_10m"],
        rain=rain,
        snow=hourly["snowfall"],
    )


def _iso_hour(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, UTC).strftime("%Y-%m-%dT%H:%M")
