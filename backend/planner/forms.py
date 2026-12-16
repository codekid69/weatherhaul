"""Validates query strings. Django forms give field-level messages for free."""

from datetime import datetime, timedelta

from django import forms
from django.utils import timezone

from .domain.geo import Point, distance_mi
from .service import TripRequest, local_to_aware
from .timezones import timezone_at

MAX_LOAD_LB = 80_000
INTERVALS = (10, 25, 50)
MAX_DAYS_AHEAD = 14
MIN_TRIP_MI = 5


class PointField(forms.CharField):
    """A "lat,lon" pair."""

    def clean(self, value) -> Point:
        text = super().clean(value)
        try:
            lat, lon = (float(part) for part in text.split(","))
        except ValueError:
            raise forms.ValidationError("Pick a place from the list.") from None
        if not (24.3 <= lat <= 49.5 and -125 <= lon <= -66.8):
            raise forms.ValidationError("Pick a place in the lower 48 states.")
        return lat, lon


class PlaceSearchForm(forms.Form):
    q = forms.CharField(min_length=2, max_length=120, strip=True)


class SpotForm(forms.Form):
    at = PointField()


class RoadAheadForm(forms.Form):
    line = forms.RegexField(r"^[?-~]{4,6000}$")  # an encoded polyline of a few dozen miles


class TripForm(forms.Form):
    origin = PointField(error_messages={"required": "Choose where the trip starts."})
    destination = PointField(error_messages={"required": "Choose where the trip ends."})
    departure = forms.DateTimeField(
        input_formats=["%Y-%m-%dT%H:%M"],
        error_messages={"required": "Choose a departure time.", "invalid": "Enter a valid time."},
    )
    load_lb = forms.IntegerField(
        min_value=0,
        max_value=MAX_LOAD_LB,
        error_messages={
            "required": "Enter the load weight.",
            "invalid": "Enter the weight as a whole number of pounds.",
            "min_value": "Weight cannot be negative.",
            "max_value": f"Enter {MAX_LOAD_LB:,} lb or less.",
        },
    )
    interval = forms.TypedChoiceField(coerce=int, choices=[(i, i) for i in INTERVALS])
    # 1, or the departure (unix time) a storm was first drawn for, so leaving later meets the
    # same storm further along and not a new one.
    storm = forms.IntegerField(required=False, min_value=0)
    rest = forms.BooleanField(required=False)
    heading = forms.IntegerField(required=False, min_value=0, max_value=360)

    def clean(self):
        data = super().clean()
        origin, destination = data.get("origin"), data.get("destination")
        if not origin:
            return data
        if destination and distance_mi(origin, destination) < MIN_TRIP_MI:
            self.add_error("destination", f"Choose places at least {MIN_TRIP_MI} miles apart.")
        if data.get("departure"):
            data["departure"] = self._check_departure(data["departure"], origin)
        return data

    def _check_departure(self, typed: datetime, origin: Point) -> datetime | None:
        """The time is typed as a clock reading at the origin, whatever zone the browser is in."""
        departure = local_to_aware(typed.replace(tzinfo=None), timezone_at(*origin))
        now = timezone.now()
        if departure < now - timedelta(hours=1):
            self.add_error("departure", "This time has passed at the origin. Pick a later one.")
        elif departure > now + timedelta(days=MAX_DAYS_AHEAD):
            self.add_error("departure", f"Forecasts reach {MAX_DAYS_AHEAD} days ahead.")
        return departure

    @staticmethod
    def _storm_anchor(data: dict) -> float | None:
        if not data["storm"]:
            return None
        return data["departure"].timestamp() if data["storm"] == 1 else data["storm"]

    def trip(self) -> TripRequest:
        data = self.cleaned_data
        return TripRequest(
            origin=data["origin"],
            destination=data["destination"],
            departure=data["departure"],
            load_lb=data["load_lb"],
            interval_mi=data["interval"],
            storm_anchor=self._storm_anchor(data),
            rest_breaks=data["rest"],
            heading=data["heading"],
        )
