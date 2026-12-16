"""Sample trips for the start screen, with the roughest official weather in the country first."""

from dataclasses import dataclass

from .domain.alerts import Alert
from .domain.geo import Point, resample
from .timezones import timezone_at


@dataclass(frozen=True)
class City:
    name: str
    state: str
    point: Point


CITIES = {
    name: City(name, state, (lat, lon))
    for name, state, lat, lon in (
        ("Albany", "New York", 42.6512, -73.7550),
        ("Albuquerque", "New Mexico", 35.0841, -106.6510),
        ("Amarillo", "Texas", 35.2073, -101.8338),
        ("Atlanta", "Georgia", 33.7490, -84.3903),
        ("Billings", "Montana", 45.7875, -108.4961),
        ("Bismarck", "North Dakota", 46.8083, -100.7837),
        ("Boise", "Idaho", 43.6166, -116.2009),
        ("Buffalo", "New York", 42.8867, -78.8784),
        ("Cheyenne", "Wyoming", 41.1400, -104.8203),
        ("Chicago", "Illinois", 41.8756, -87.6244),
        ("Dallas", "Texas", 32.7763, -96.7969),
        ("Denver", "Colorado", 39.7392, -104.9849),
        ("Flagstaff", "Arizona", 35.1988, -111.6518),
        ("Houston", "Texas", 29.7589, -95.3677),
        ("Kansas City", "Missouri", 39.1001, -94.5781),
        ("Los Angeles", "California", 34.0537, -118.2428),
        ("Minneapolis", "Minnesota", 44.9773, -93.2655),
        ("Missoula", "Montana", 46.8701, -113.9953),
        ("Nashville", "Tennessee", 36.1623, -86.7743),
        ("Oklahoma City", "Oklahoma", 35.4730, -97.5171),
        ("Philadelphia", "Pennsylvania", 39.9527, -75.1635),
        ("Phoenix", "Arizona", 33.4484, -112.0741),
        ("Pittsburgh", "Pennsylvania", 40.4417, -79.9901),
        ("Rapid City", "South Dakota", 44.0806, -103.2280),
        ("Reno", "Nevada", 39.5261, -119.8127),
        ("Salt Lake City", "Utah", 40.7596, -111.8868),
        ("Seattle", "Washington", 47.6038, -122.3301),
        ("Sioux Falls", "South Dakota", 43.5476, -96.7294),
        ("Spokane", "Washington", 47.6572, -117.4235),
    )
}

TRIPS = (
    ("Denver", "Amarillo"),
    ("Cheyenne", "Salt Lake City"),
    ("Chicago", "Denver"),
    ("Dallas", "Houston"),
    ("Seattle", "Boise"),
    ("Buffalo", "Albany"),
    ("Billings", "Bismarck"),
    ("Flagstaff", "Albuquerque"),
    ("Kansas City", "Denver"),
    ("Los Angeles", "Phoenix"),
    ("Minneapolis", "Bismarck"),
    ("Nashville", "Atlanta"),
    ("Oklahoma City", "Amarillo"),
    ("Philadelphia", "Pittsburgh"),
    ("Rapid City", "Sioux Falls"),
    ("Reno", "Salt Lake City"),
    ("Spokane", "Missoula"),
)


def roughest(alerts: list[Alert], now: float, limit: int = 4) -> list[dict]:
    """Trips ranked by how much of the way has a warning in force now, then any alert."""
    in_force = [alert for alert in alerts if alert.start <= now <= alert.end]
    scored = []
    for names in TRIPS:
        origin, destination = (CITIES[name] for name in names)
        line = resample([origin.point, destination.point], 20)
        counts: dict[Alert, int] = {}
        for alert in in_force:
            if touched := sum(alert.covers(point, now) for point in line):
                counts[alert] = touched
        worst = max(counts, key=lambda a: (a.is_warning, counts[a]), default=None)
        score = sum(n * (10 if a.is_warning else 1) for a, n in counts.items()) / len(line)
        scored.append((score, origin, destination, worst.event if worst else None))
    scored.sort(key=lambda row: -row[0])
    return [
        {"origin": _place(origin), "destination": _place(destination), "alert": event}
        for _, origin, destination, event in scored[:limit]
    ]


def _place(city: City) -> dict:
    lat, lon = city.point
    return {
        "name": city.name,
        "detail": city.state,
        "lat": lat,
        "lon": lon,
        "timezone": timezone_at(lat, lon),
    }
