"""Summarise each route's exposure and pick one, in the order the brief gives."""

from collections.abc import Callable, Iterable
from dataclasses import dataclass

from .risk import Level


@dataclass(frozen=True)
class Exposure:
    """Miles driven at each risk level, plus the time the trip takes."""

    miles: dict[Level, float]
    seconds: float

    @classmethod
    def from_stretches(cls, stretches: Iterable[tuple[Level, float]], seconds: float) -> "Exposure":
        miles = dict.fromkeys(Level, 0.0)
        for level, length in stretches:
            miles[level] += length
        return cls(miles, seconds)

    @property
    def worst(self) -> Level:
        return max(
            (level for level, miles in self.miles.items() if miles > 0), default=Level.NO_DATA
        )

    @property
    def average_risk(self) -> float | None:
        """Distance weighted, 0 (Low) to 4 (No Travel). Miles without data are left out."""
        known = {level: miles for level, miles in self.miles.items() if level != Level.NO_DATA}
        total = sum(known.values())
        return sum(level * miles for level, miles in known.items()) / total if total else None


@dataclass(frozen=True)
class Criterion:
    name: str
    measure: Callable[[Exposure], float]
    tolerance: float = 0  # differences this small or smaller count as equal


# Applied in order. The brief's list has no entry for No Travel or for miles without a forecast.
# Driving No Travel is never better than Severe, so it goes first. Unknown weather could turn
# out to be High, so it goes before High. The tolerances let travel time settle routes that are
# equally safe for any practical purpose. Without them, one wet mile could cost two hours.
CRITERIA = (
    Criterion("no_travel_miles", lambda e: e.miles[Level.NO_TRAVEL], tolerance=1),
    Criterion("severe_miles", lambda e: e.miles[Level.SEVERE], tolerance=1),
    Criterion("no_data_miles", lambda e: e.miles[Level.NO_DATA], tolerance=1),
    Criterion("high_miles", lambda e: e.miles[Level.HIGH], tolerance=1),
    Criterion("average_risk", lambda e: e.average_risk or 0, tolerance=0.1),
    Criterion("travel_time", lambda e: e.seconds),
)


@dataclass(frozen=True)
class Ranking:
    order: list[int]  # route indexes, best first
    rival: int | None  # the fastest other route: the one a driver would otherwise take
    decided_by: str | None  # the criterion that put the winner ahead of the rival


def rank(exposures: list[Exposure]) -> Ranking:
    """Pick the best route, then the best of the rest, and so on."""
    everyone = list(range(len(exposures)))
    winner, beaten_on = _pick(exposures, everyone)
    order, remaining = [winner], [i for i in everyone if i != winner]
    if not remaining:
        return Ranking(order, rival=None, decided_by=None)
    rival = min(remaining, key=lambda i: exposures[i].seconds)
    while remaining:
        best, _ = _pick(exposures, remaining)
        order.append(best)
        remaining.remove(best)
    return Ranking(order, rival, beaten_on.get(rival))


def _pick(exposures: list[Exposure], contenders: list[int]) -> tuple[int, dict[int, str]]:
    """The best route, and the criterion that knocked out each of the others.

    Each criterion keeps only the routes that match its best value.
    """
    beaten_on = {}
    for criterion in CRITERIA:
        values = {i: criterion.measure(exposures[i]) for i in contenders}
        limit = min(values.values()) + criterion.tolerance
        beaten_on |= {i: criterion.name for i in contenders if values[i] > limit}
        contenders = [i for i in contenders if values[i] <= limit]
    return contenders[0], beaten_on


def verdict(exposure: Exposure, official_warning: bool = False) -> str:
    """What to tell the driver about the best route: "stop", "caution" or "go".

    An official warning never changes a risk level or the ranking, which follow the brief. It does
    rule out an unqualified "go".
    """
    if exposure.miles[Level.NO_TRAVEL] > 0:
        return "stop"
    risky = exposure.worst >= Level.HIGH or exposure.miles[Level.NO_DATA] > 0
    return "caution" if risky or official_warning else "go"
