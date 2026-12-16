from functools import lru_cache

from tzfpy import get_tz


@lru_cache(maxsize=4096)
def timezone_at(lat: float, lon: float) -> str:
    """IANA zone name for a place, looked up offline."""
    return get_tz(lon, lat) or "UTC"
