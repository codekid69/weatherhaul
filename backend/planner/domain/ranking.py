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


# Applied in order. No Travel is not in the brief's list; driving it is never better than
# Severe, so it goes first. The tolerances let travel time settle routes that are equally
# safe for any practical purpose. Without them, one wet mile could cost a driver two hours.
CRITERIA = (
    Criterion("no_travel_miles", lambda e: e.miles[Level.NO_TRAVEL], tolerance=1),
    Criterion("severe_miles", lambda e: e.miles[Level.SEVERE], tolerance=1),
    Criterion("high_miles", lambda e: e.miles[Level.HIGH], tolerance=1),
    Criterion("no_data_miles", lambda e: e.miles[Level.NO_DATA], tolerance=1),
    Criterion("average_risk", lambda e: e.average_risk or 0, tolerance=0.1),
    Criterion("travel_time", lambda e: e.seconds),
)


@dataclass(frozen=True)
class Ranking:
    order: list[int]  # route indexes, best first
    decided_by: str | None  # the criterion that put the winner ahead of the runner-up


def rank(exposures: list[Exposure]) -> Ranking:
    """Pick the best route, then the best of the rest, and so on."""
    order, remaining = [], list(range(len(exposures)))
    while remaining:
        best = _best(exposures, remaining)
        order.append(best)
        remaining.remove(best)
    decided_by = (
        _deciding_criterion(exposures[order[0]], exposures[order[1]]) if order[1:] else None
    )
    return Ranking(order, decided_by)


def _best(exposures: list[Exposure], contenders: list[int]) -> int:
    """Each criterion keeps only the routes that match its best value."""
    for criterion in CRITERIA:
        values = {i: criterion.measure(exposures[i]) for i in contenders}
        limit = min(values.values()) + criterion.tolerance
        contenders = [i for i in contenders if values[i] <= limit]
    return contenders[0]


def _deciding_criterion(winner: Exposure, runner_up: Exposure) -> str | None:
    for criterion in CRITERIA:
        if criterion.measure(runner_up) - criterion.measure(winner) > criterion.tolerance:
            return criterion.name
    return None


def verdict(exposure: Exposure) -> str:
    """ "stop", "caution" or "go" for the best route."""
    if exposure.miles[Level.NO_TRAVEL] > 0:
        return "stop"
    risky = exposure.worst >= Level.HIGH or exposure.miles[Level.NO_DATA] > 0
    return "caution" if risky else "go"
