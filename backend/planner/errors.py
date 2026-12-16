"""Failures the user can act on. The view turns these into JSON."""


class PlannerError(Exception):
    status = 400
    code = "invalid_trip"


class NoRouteError(PlannerError):
    status = 422
    code = "no_route"


class ProviderError(PlannerError):
    """An outside service failed or refused us."""

    status = 503
    code = "provider_unavailable"


class ProviderBusyError(ProviderError):
    code = "provider_busy"
