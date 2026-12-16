"""Every road-related watch, warning and advisory in force, from the National Weather Service."""

import logging
import math
import threading
import time
from datetime import datetime

from ..domain.alerts import Alert
from ..errors import ProviderError
from .http import request_json

logger = logging.getLogger(__name__)

URL = (
    "https://mapservices.weather.noaa.gov/eventdriven/rest/services"
    "/WWA/watch_warn_adv/MapServer/1/query"
)

# The kinds that matter on a road: wind, winter, ice, fog, dust, storms, floods, hurricanes.
ON_THE_ROAD = (
    "phenom IN ('HW','WI','LW','BZ','WS','WW','IS','LE','SQ','ZR',"
    "'ZF','FG','DU','DS','TO','SV','FF','FL','HU','TR')"
)
LOWER_48 = "-125,24,-66.5,49.5"

REFRESH_SECONDS = 5 * 60
KEEP_SECONDS = 30 * 60
# The service reloads its table every few minutes and can answer "nothing anywhere" meanwhile.
# The whole country is never this quiet, and telling a driver so would be dangerous.
FEWEST_BELIEVABLE = 5

_lock = threading.Lock()
_saved: tuple[float, list[Alert]] | None = None


def current() -> list[Alert]:
    """Alerts across the lower 48. Raises ProviderError rather than return a suspect list."""
    global _saved
    with _lock:
        age = time.time() - _saved[0] if _saved else math.inf
        if age < REFRESH_SECONDS:
            return _saved[1]
        try:
            alerts = _download()
        except ProviderError as error:
            if age < KEEP_SECONDS:
                logger.warning("using alerts from %d minutes ago: %s", age // 60, error)
                return _saved[1]
            raise
        _saved = time.time(), alerts
        return alerts


def _download() -> list[Alert]:
    for attempt in (1, 2):
        _, body = request_json(
            "weather alert",
            "GET",
            URL,
            params={
                "f": "json",
                "where": ON_THE_ROAD,
                "geometry": LOWER_48,
                "geometryType": "esriGeometryEnvelope",
                "spatialRel": "esriSpatialRelIntersects",
                "inSR": 4326,
                "outSR": 4326,
                "outFields": "prod_type,sig,onset,ends,expiration,url",
                "returnGeometry": "true",
                "maxAllowableOffset": 0.02,
                "geometryPrecision": 3,
            },
        )
        features = body.get("features", [])
        if len(features) >= FEWEST_BELIEVABLE:
            return [_parse(feature) for feature in features]
        if attempt == 1:
            time.sleep(1)
    raise ProviderError("The weather alert service is reloading.")


def _parse(feature: dict) -> Alert:
    info = feature["attributes"]
    return Alert(
        event=info["prod_type"],
        is_warning=info["sig"] == "W",
        start=_unix(info["onset"]) or -math.inf,
        end=_unix(info["ends"]) or _unix(info["expiration"]) or math.inf,
        url=info["url"] or "https://www.weather.gov/",
        rings=[[(lat, lon) for lon, lat in ring] for ring in feature["geometry"]["rings"]],
    )


def _unix(text: str | None) -> float | None:
    return datetime.fromisoformat(text).timestamp() if text and text.strip() else None
