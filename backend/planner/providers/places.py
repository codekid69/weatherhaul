"""Place search through Photon, which is built for search-as-you-type on OpenStreetMap data."""

from functools import lru_cache

from ..errors import PlannerError
from .http import request_json

PHOTON_URL = "https://photon.komoot.io/api/"
REVERSE_URL = "https://photon.komoot.io/reverse"
LOWER_48_BBOX = "-125,24.3,-66.8,49.5"


SHORT_FORMS = {"st": "saint", "ft": "fort", "mt": "mount"}


@lru_cache(maxsize=2048)
def search(query: str, limit: int = 6) -> tuple[dict, ...]:
    query = _spell_out(query)
    _, body = request_json(
        "place search",
        "GET",
        PHOTON_URL,
        params={"q": query, "limit": limit * 2, "lang": "en", "bbox": LOWER_48_BBOX},
    )
    places: dict[str, dict] = {}

    def is_the_city(feature: dict) -> bool:
        info = feature["properties"]
        return info.get("type") == "city" and info.get("name", "").lower().startswith(query)

    # Someone typing "saint louis" wants the city before its airport.
    for feature in sorted(body["features"], key=lambda f: not is_the_city(f)):
        info = feature["properties"]
        if info.get("countrycode") != "US":
            continue
        name, detail = _describe(info)
        lon, lat = feature["geometry"]["coordinates"]
        places.setdefault(
            f"{name}|{detail}",
            {"name": name, "detail": detail, "lat": round(lat, 5), "lon": round(lon, 5)},
        )
    return tuple(places.values())[:limit]


@lru_cache(maxsize=2048)
def near(lat: float, lon: float) -> dict:
    """Names an exact spot after whatever is closest, for a dropped pin or a GPS position."""
    _, body = request_json(
        "place search",
        "GET",
        REVERSE_URL,
        params={"lat": lat, "lon": lon, "lang": "en", "limit": 1},
    )
    found = body["features"][0]["properties"] if body["features"] else {}
    if found.get("countrycode", "US") != "US":
        raise PlannerError("Choose a spot in the lower 48 states.")
    name, detail = _describe(found) if found else (f"{lat:.4f}, {lon:.4f}", "")
    return {"name": name, "detail": detail, "lat": lat, "lon": lon}


def _describe(info: dict) -> tuple[str, str]:
    street = " ".join(filter(None, (info.get("housenumber"), info.get("street"))))
    name = info.get("name") or street or info.get("city") or "Unnamed place"
    area = [info.get("city"), info.get("state")]
    parts = [street if street != name else None, *(part for part in area if part != name)]
    return name, ", ".join(filter(None, parts))


def _spell_out(query: str) -> str:
    """Make "st. louis" into "saint louis", which is how the map data spells names."""
    first, _, rest = query.lower().partition(" ")
    return f"{SHORT_FORMS.get(first.rstrip('.'), first)} {rest}".strip()
