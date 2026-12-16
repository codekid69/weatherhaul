import pytest

from planner.domain.alerts import Alert, alerts_met
from planner.domain.checkpoints import place_checkpoints
from planner.domain.rest import with_rest
from planner.domain.route import Route, Step

HOUR = 3600


@pytest.mark.parametrize(
    ("driving", "elapsed"),
    [
        (0, 0),
        (8, 8),  # the break is due after 8 hours, not at 8
        (9, 9.5),
        (11, 11.5),
        (12, 22.5),  # half hour break, 10 hours off, then the last hour
        (20, 31),
        (22, 33),
        (23, 44),
    ],
)
def test_rest_rules(driving, elapsed):
    assert with_rest(driving * HOUR) == elapsed * HOUR


def test_arrival_never_goes_backwards():
    times = [with_rest(minutes * 60) for minutes in range(0, 60 * 60)]
    assert times == sorted(times)


def box(south, north, west, east):
    return [(south, west), (north, west), (north, east), (south, east), (south, west)]


@pytest.fixture
def checkpoints():
    # 100 miles east along the equator in 2 hours, sampled every 25 miles.
    points = [(0, i / 69.0934) for i in range(101)]
    return place_checkpoints(Route(points, [Step(100, 2 * HOUR)]), 0, 25)


def alert(start=0, end=10 * HOUR, rings=None, event="High Wind Warning"):
    return Alert(event, True, start, end, "", rings or [box(-1, 1, 0.3, 0.8)])


def test_an_alert_is_met_only_in_its_area(checkpoints):
    [met] = alerts_met([alert()], checkpoints)
    assert (round(met.first_mile), round(met.last_mile)) == (12, 62)
    assert alerts_met([alert(rings=[box(1, 2, 0, 2)])], checkpoints) == []


def test_an_alert_that_ends_before_the_truck_arrives_is_not_met(checkpoints):
    assert alerts_met([alert(end=0.2 * HOUR)], checkpoints) == []


def test_a_later_departure_can_miss_an_alert(checkpoints):
    assert alerts_met([alert(end=2 * HOUR)], checkpoints)
    assert alerts_met([alert(end=2 * HOUR)], checkpoints, delay=3 * HOUR) == []


def test_neighbouring_areas_of_one_event_are_reported_once(checkpoints):
    areas = [alert(rings=[box(-1, 1, 0.3, 0.5)]), alert(rings=[box(-1, 1, 0.7, 1.2)])]
    [met] = alerts_met(areas, checkpoints)
    assert (round(met.first_mile), round(met.last_mile)) == (12, 88)


def test_a_hole_in_an_area_is_outside_it(checkpoints):
    ring_road = alert(rings=[box(-1, 1, -1, 2), box(-0.5, 0.5, -0.5, 1.9)])
    assert alerts_met([ring_road], checkpoints) == []
