"""One shared HTTP client with timeouts, one retry and readable failures."""

import httpx

from ..errors import ProviderBusyError, ProviderError

USER_AGENT = "Weatherhaul/1.0 (+https://github.com/codekid69/weatherhaul)"

_client = httpx.Client(
    timeout=httpx.Timeout(15, connect=4),
    headers={"User-Agent": USER_AGENT},
    limits=httpx.Limits(max_connections=16),
    follow_redirects=True,
)


def request(service: str, method: str, url: str, *, accept: tuple[int, ...] = (), **kwargs):
    """Statuses in `accept` are handed back for the caller to judge. Other failures raise."""
    for attempt in (1, 2):
        try:
            response = _client.request(method, url, **kwargs)
        except httpx.TransportError as error:
            # A server that is already slow will not be quicker the second time.
            if attempt == 2 or isinstance(error, httpx.ReadTimeout):
                raise ProviderError(f"The {service} service did not respond. Try again.") from error
            continue
        if response.status_code == 429:
            raise ProviderBusyError(
                f"The free {service} service is at its request limit. Try again in a minute."
            )
        if response.status_code >= 500 and attempt == 1:
            continue
        if response.is_success or response.status_code in accept:
            return response
        raise ProviderError(f"The {service} service returned an error. Try again.")


def request_json(*args, **kwargs):
    """Return (status, body)."""
    response = request(*args, **kwargs)
    try:
        return response.status_code, response.json()
    except ValueError as error:
        raise ProviderError("An outside service sent an unreadable answer. Try again.") from error
