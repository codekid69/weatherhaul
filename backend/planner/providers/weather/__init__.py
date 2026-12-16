"""Forecasts for a set of map cells, from the first source that answers."""

import logging
import time
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor

from ...domain.geo import Point
from ...errors import ProviderError
from .forecast import Forecast, cells_for, day_range, snap_to_cell
from .nws import NationalWeatherService
from .open_meteo import OpenMeteo
from .simulated import SimulatedStorm

__all__ = ["Forecast", "LiveWeather", "SimulatedStorm", "cells_for", "snap_to_cell"]

logger = logging.getLogger(__name__)

CACHE_SECONDS = 15 * 60
CACHE_LIMIT = 20_000
_cache: dict[tuple, tuple[float, Forecast]] = {}


class LiveWeather:
    """Tries each source in turn. One plan uses one source, so its routes stay comparable."""

    def __init__(self, sources=None):
        self._sources = sources or (OpenMeteo(), NationalWeatherService())
        self.name = self._sources[0].name

    def forecasts(self, cells: Iterable[Point], start: float, end: float) -> dict[Point, Forecast]:
        wanted, days = list(dict.fromkeys(cells)), day_range(start, end)
        for source in self._sources:
            try:
                found = _fetch(source, wanted, *days)
                if all(forecast.is_empty for forecast in found.values()):
                    raise ProviderError("No forecast covers this trip.")
            except ProviderError as error:
                logger.warning("%s failed: %s", source.name, error)
                last_error = error
                continue
            self.name = source.name
            return found
        raise last_error


def _fetch(source, cells: list[Point], first: int, last: int) -> dict[Point, Forecast]:
    fresh_after = time.time() - CACHE_SECONDS
    found, missing = {}, []
    for cell in cells:
        saved = _cache.get((source.name, cell, first, last))
        if saved and saved[0] > fresh_after:
            found[cell] = saved[1]
        else:
            missing.append(cell)
    if not missing:
        return found

    size = source.batch_size
    batches = [missing[i : i + size] for i in range(0, len(missing), size)]
    with ThreadPoolExecutor(len(batches)) as pool:
        downloads = list(pool.map(lambda batch: source.download(batch, first, last), batches))

    if len(_cache) > CACHE_LIMIT:
        _cache.clear()
    for batch, forecasts in zip(batches, downloads):
        for cell, forecast in zip(batch, forecasts):
            _cache[(source.name, cell, first, last)] = (time.time(), forecast)
            found[cell] = forecast
    return found
