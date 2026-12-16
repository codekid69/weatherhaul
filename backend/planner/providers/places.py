"""Place search through Photon, which is built for search-as-you-type on OpenStreetMap data."""

from functools import lru_cache

from .http import request_json

PHOTON_URL = "https://photon.komoot.io/api/"
LOWER_48_BBOX = "-125,24.3,-66.8,49.5"
COUNTRIES = {"US", "CA", "MX"}


@lru_cache(maxsize=2048)
def search(query: str, limit: int = 6) -> tuple[dict, ...]:
    _, body = request_json(
        "place search",
        "GET",
        PHOTON_URL,
        params={"q": query, "limit": limit * 2, "lang": "en", "bbox": LOWER_48_BBOX},
    )
    places: dict[str, dict] = {}
    for feature in body["features"]:
        info = feature["properties"]
        if info.get("countrycode") not in COUNTRIES:
            continue
        name, detail = _describe(info)
        lon, lat = feature["geometry"]["coordinates"]
        places.setdefault(
            f"{name}|{detail}",
            {"name": name, "detail": detail, "lat": round(lat, 5), "lon": round(lon, 5)},
        )
    return tuple(places.values())[:limit]


def _describe(info: dict) -> tuple[str, str]:
    street = " ".join(filter(None, (info.get("housenumber"), info.get("street"))))
    name = info.get("name") or street or info.get("city") or "Unnamed place"
    area = [info.get("city"), info.get("state"), info.get("countrycode")]
    parts = [street if street != name else None, *(part for part in area if part != name)]
    return name, ", ".join(filter(None, parts))
