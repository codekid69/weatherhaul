import logging
import time
from functools import wraps

from django.http import HttpRequest, JsonResponse
from django.views.decorators.http import require_GET

from .errors import PlannerError
from .examples import roughest
from .forms import PlaceSearchForm, RoadAheadForm, SpotForm, TripForm
from .presenters import present_plan
from .providers import alerts as alert_service
from .providers import places, road_ahead
from .service import plan_trip
from .timezones import timezone_at

logger = logging.getLogger(__name__)

PLAN_CACHE = "public, max-age=0, s-maxage=600"
EXAMPLES_CACHE = "public, max-age=0, s-maxage=300, stale-while-revalidate=3600"
PLACES_CACHE = "public, max-age=3600, s-maxage=86400"


def json_errors(view):
    @wraps(view)
    def wrapped(request: HttpRequest) -> JsonResponse:
        try:
            return view(request)
        except PlannerError as error:
            logger.warning("%s: %s", error.code, error)
            return _failure(error.code, str(error), error.status)

    return wrapped


def _failure(code: str, message: str, status: int, fields: dict | None = None) -> JsonResponse:
    body = {"error": {"code": code, "message": message, "fields": fields or {}}}
    return JsonResponse(body, status=status, headers={"Cache-Control": "no-store"})


def _invalid(form) -> JsonResponse:
    fields = {name: messages[0] for name, messages in form.errors.items()}
    return _failure("invalid_trip", "Check the highlighted fields.", 400, fields)


@require_GET
@json_errors
def search_places(request: HttpRequest) -> JsonResponse:
    form = PlaceSearchForm(request.GET)
    if not form.is_valid():
        return _invalid(form)
    found = [
        place | {"timezone": timezone_at(place["lat"], place["lon"])}
        for place in places.search(form.cleaned_data["q"].lower())
    ]
    return JsonResponse({"places": found}, headers={"Cache-Control": PLACES_CACHE})


@require_GET
@json_errors
def name_spot(request: HttpRequest) -> JsonResponse:
    form = SpotForm(request.GET)
    if not form.is_valid():
        return _failure("outside", "Choose a spot in the lower 48 states.", 400)
    lat, lon = (round(value, 5) for value in form.cleaned_data["at"])
    place = places.near(lat, lon) | {"timezone": timezone_at(lat, lon)}
    return JsonResponse({"place": place}, headers={"Cache-Control": PLACES_CACHE})


@require_GET
@json_errors
def examples(request: HttpRequest) -> JsonResponse:
    try:
        alerts = alert_service.current()
    except PlannerError:
        alerts = []  # the trips are still worth trying
    return JsonResponse(
        {"examples": roughest(alerts, time.time())}, headers={"Cache-Control": EXAMPLES_CACHE}
    )


@require_GET
@json_errors
def look_ahead(request: HttpRequest) -> JsonResponse:
    form = RoadAheadForm(request.GET)
    if not form.is_valid():
        return _invalid(form)
    return JsonResponse(
        {
            "stretches": [
                {
                    "from": round(s.start_mile, 2),
                    "to": round(s.end_mile, 2),
                    "speed_limit": s.speed_limit,
                    "level": s.level,
                }
                for s in road_ahead.look(form.cleaned_data["line"])
            ]
        },
        headers={"Cache-Control": PLACES_CACHE},
    )


@require_GET
@json_errors
def plan(request: HttpRequest) -> JsonResponse:
    form = TripForm(request.GET)
    if not form.is_valid():
        return _invalid(form)
    return JsonResponse(present_plan(plan_trip(form.trip())), headers={"Cache-Control": PLAN_CACHE})
