import pytest

from planner.domain.checkpoints import checkpoint_miles, place_checkpoints
from planner.domain.geo import (
    Footprint,
    decode_polyline,
    distance_mi,
    doubles_back,
    encode_polyline,
    simplify,
)
from planner.domain.route import Route, Step, name_routes


def eastward(miles_per_point=1.0, count=101, lat=0.0):
    """A straight line along a parallel, one point every mile at the equator."""
    return [(lat, i * miles_per_point / 69.0934) for i in range(count)]


@pytest.fixture
def route():
    # 50 miles at 50 mph, then 50 miles at 25 mph.
    return Route(eastward(), [Step(50, 3600, ("I-80",)), Step(50, 7200, ("US-30",))])


def test_distance_matches_a_known_pair():
    chicago, denver = (41.8781, -87.6298), (39.7392, -104.9903)
    assert distance_mi(chicago, denver) == pytest.approx(918, abs=2)


def test_polyline_reference_example():
    points = decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", precision=5)
    assert points == [
        pytest.approx(p) for p in [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)]
    ]


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_checkpoints_start_at_origin_and_end_at_destination(interval):
    marks = checkpoint_miles(333, interval)
    assert marks[0] == 0 and marks[-1] == 333
    assert all(b - a <= interval * 1.25 for a, b in zip(marks, marks[1:]))


def test_trip_shorter_than_the_interval_still_has_both_ends():
    assert checkpoint_miles(7, 50) == [0, 7]


def test_last_mark_is_not_crowded_against_the_destination():
    assert checkpoint_miles(101, 25) == [0, 25, 50, 75, 101]


def test_eta_uses_the_speed_of_each_stretch(route):
    checkpoints = place_checkpoints(route, departure=1_000_000, interval=25)
    minutes = [round((c.eta - 1_000_000) / 60) for c in checkpoints]
    assert minutes == [0, 30, 60, 120, 180]  # a trip average would give 45 at the first mark


def test_owned_miles_cover_the_route_exactly_once(route):
    checkpoints = place_checkpoints(route, 0, 10)
    assert sum(c.owned_miles for c in checkpoints) == pytest.approx(route.miles)
    assert all(a.end_mile == b.start_mile for a, b in zip(checkpoints, checkpoints[1:]))


def test_route_names_show_the_main_road_and_what_is_different():
    north = Route(eastward(), [Step(60, 1, ("I-80",)), Step(40, 1, ("I-76",))])
    south = Route(
        eastward(), [Step(55, 1, ("I-80",)), Step(42, 1, ("I-76",)), Step(9, 1, ("US-34",))]
    )
    assert name_routes([north, south]) == [["I-80", "I-76"], ["I-80", "US-34"]]


def test_overlap_separates_parallel_roads_from_shared_ones():
    a, near, far = (Footprint(eastward(lat=lat)) for lat in (0, 0.01, 0.5))
    assert a.overlap_with(near) == 1
    assert a.overlap_with(far) == 0


def test_out_and_back_is_detected():
    line = eastward(count=60)
    assert doubles_back(line + line[::-1][:30])
    assert not doubles_back(line)


def test_simplify_drops_straight_points_and_keeps_corners():
    corner = [(0, 0), (0, 0.5), (0, 1), (0.5, 1), (1, 1)]
    assert simplify(corner, 0.1) == [(0, 0), (0, 1), (1, 1)]


def test_polyline_survives_a_round_trip():
    points = [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453), (43.252, -126.453)]
    decoded = decode_polyline(encode_polyline(points), precision=5)
    assert decoded == [pytest.approx(p) for p in points]


def test_directions_carry_the_mile_they_start_at():
    steps = [
        Step(40, 1, turn="depart", instruction="Drive east."),
        Step(60, 1, turn="right", instruction="Turn right."),
        Step(0, 0, turn="arrive", instruction="You have arrived."),
    ]
    directions = Route(eastward(), steps).directions()
    assert [(round(mile), step.turn) for mile, step in directions] == [
        (0, "depart"),
        (40, "right"),
        (100, "arrive"),
    ]
