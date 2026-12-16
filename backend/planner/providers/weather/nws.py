"""Forecasts from the US National Weather Service: the backup source.

It covers the United States only, about 3 days for rain and snow, and gives those as 6 hour
totals, so it is coarser than the primary source.
"""

import xml.etree.ElementTree as ET
from bisect import bisect_right
from datetime import UTC, datetime

from ...domain.geo import Point
from ...errors import ProviderError
from ..http import request
from .forecast import HOUR, Forecast

URL = "https://digital.weather.gov/xml/sample_products/browser_interface/ndfdXMLclient.php"
MPH_PER_KNOT = 1.15078
SNOW_TO_WATER = 10  # inches of snow from an inch of water, the usual rule of thumb

Period = tuple[int, int]  # unix start and end


class NationalWeatherService:
    name = "US National Weather Service"
    batch_size = 100

    def download(self, cells: list[Point], first: int, last: int) -> list[Forecast]:
        response = request(
            "weather",
            "GET",
            URL,
            params={
                "listLatLon": " ".join(f"{lat:.2f},{lon:.2f}" for lat, lon in cells),
                "product": "time-series",
                "begin": _iso(first - 6 * HOUR),  # the period that ends at the first hour
                "end": _iso(last + 6 * HOUR),
                "Unit": "e",
                "wspd": "wspd",
                "wgust": "wgust",
                "qpf": "qpf",
                "snow": "snow",
            },
        )
        return parse(response.text, len(cells), range(first, last + HOUR, HOUR))


def parse(xml: str, cell_count: int, hours: range) -> list[Forecast]:
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as error:
        raise ProviderError("The weather service returned an unreadable forecast.") from error
    layouts = {
        layout.findtext("layout-key"): _periods(layout) for layout in root.iter("time-layout")
    }
    empty = Forecast(hours.start, *([None] * len(hours) for _ in range(4)))
    forecasts = [empty] * cell_count
    for parameters in root.iter("parameters"):
        index = int(parameters.get("applicable-location").removeprefix("point")) - 1
        forecasts[index] = _forecast(parameters, layouts, hours)
    return forecasts


def _forecast(parameters: ET.Element, layouts: dict, hours: range) -> Forecast:
    series = {
        element.get("type"): (
            layouts[element.get("time-layout")],
            [float(v.text) if v.text else None for v in element.findall("value")],
        )
        for element in parameters
    }
    wind, gust = (_instant(series.get(kind), hours) for kind in ("sustained", "gust"))
    water, snow = (_hourly_rate(series.get(kind), hours) for kind in ("liquid", "snow"))
    return Forecast(
        start=hours.start,
        wind=[None if knots is None else knots * MPH_PER_KNOT for knots in wind],
        gust=[None if knots is None else knots * MPH_PER_KNOT for knots in gust],
        rain=[_rain(w, s) for w, s in zip(water, snow)],
        snow=snow,
    )


def _rain(water: float | None, snow: float | None) -> float | None:
    """This service counts melted snow as liquid. Take it out so snow is not scored twice."""
    return None if water is None or snow is None else max(0.0, water - snow / SNOW_TO_WATER)


def _instant(series, hours: range) -> list[float | None]:
    """The latest value at or before each hour. Values are hourly at first, then 3 hourly."""
    if not series:
        return [None] * len(hours)
    periods, values = series
    starts = [start for start, _ in periods]
    out = []
    for moment in hours:
        i = max(bisect_right(starts, moment) - 1, 0)
        out.append(values[i] if abs(moment - starts[i]) <= 6 * HOUR else None)
    return out


def _hourly_rate(series, hours: range) -> list[float | None]:
    """Spread each period's total evenly over the hours it covers."""
    rates = dict.fromkeys(hours)
    for (start, end), total in zip(*(series or ([], []))):
        if total is None or end <= start:
            continue
        for moment in range(start + HOUR, end + HOUR, HOUR):  # labelled by the hour's end
            if moment in rates:
                rates[moment] = total * HOUR / (end - start)
    return list(rates.values())


def _periods(layout: ET.Element) -> list[Period]:
    starts = [_unix(e.text) for e in layout.findall("start-valid-time")]
    ends = [_unix(e.text) for e in layout.findall("end-valid-time")] or starts
    return list(zip(starts, ends))


def _unix(text: str) -> int:
    return int(datetime.fromisoformat(text).timestamp())


def _iso(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, UTC).strftime("%Y-%m-%dT%H:%M:%S")
