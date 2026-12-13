import hashlib
import json
import logging
import math
import time
from datetime import datetime, timedelta, timezone

from django.core.cache import cache
from django.http import JsonResponse
from django.views.decorators.http import require_GET, require_POST
from . import providers
from .service import build_plan

logger = logging.getLogger(__name__)


def error(message, status=400):
    return JsonResponse({"error": message}, status=status)


def rate_limited(request, limit):
    # No persistent identity or trip storage. Proxy IP is not trusted as user input.
    bucket = int(time.time() // 60)
    ip = request.META.get("REMOTE_ADDR", "")
    key = "rate:" + hashlib.sha256(f"{request.path}:{ip}:{bucket}".encode()).hexdigest()
    if cache.add(key, 1, 70):
        return False
    try:
        return cache.incr(key) > limit
    except ValueError:
        return False


@require_GET
def health(request):
    return JsonResponse({"status": "ok", "service": "weatherwise", "version": "1.0.0"})


@require_GET
def places(request):
    query = request.GET.get("q", "").strip()
    if not 2 <= len(query) <= 150:
        return error("Enter a city or town name between 2 and 150 characters.")
    if rate_limited(request, 60):
        return error("Too many searches. Please wait one minute.", 429)
    try:
        return JsonResponse({"places": providers.geocode(query)})
    except providers.ProviderError as exc:
        return error(str(exc), 503)


def number(value, name, minimum, maximum):
    if (
        isinstance(value, bool)
        or not isinstance(value, (float, int))
        or not math.isfinite(value)
        or not minimum <= value <= maximum
    ):
        raise ValueError(f"{name} must be between {minimum:,} and {maximum:,}.")
    return value


def location(value, name):
    if not isinstance(value, dict):
        raise ValueError(f"Select a valid {name}.")
    coord = value.get("coordinate")
    if not isinstance(coord, list) or len(coord) != 2:
        raise ValueError(f"Select a valid {name}.")
    number(coord[0], "Longitude", -180, 180)
    number(coord[1], "Latitude", -85, 85)
    label = value.get("label", "")
    if not isinstance(label, str) or not 1 <= len(label) <= 300:
        raise ValueError(f"Select a valid {name}.")
    return {"label": label, "coordinate": coord, "name": label.split(",")[0]}


@require_POST
def plan(request):
    if request.content_type != "application/json":
        return error("Send the trip as application/json.", 415)
    # This endpoint computes public data; it has no authenticated or persistent writes.
    origin_header = request.headers.get("Origin")
    if origin_header and origin_header != f"{request.scheme}://{request.get_host()}":
        # Vite development proxy is explicitly limited to loopback.
        if not origin_header.startswith(
            "http://127.0.0.1:"
        ) and not origin_header.startswith("http://localhost:"):
            return error("Trip requests must come from this application.", 403)
    if rate_limited(request, 12):
        return error("Too many route requests. Please wait one minute.", 429)
    try:
        data = json.loads(request.body)
        if not isinstance(data, dict):
            raise ValueError("The request must contain a trip object.")
        origin = location(data.get("origin"), "origin")
        destination = location(data.get("destination"), "destination")
        load = number(data.get("load_lb"), "Load weight (lb)", 0, 200_000)
        spacing = data.get("spacing_miles")
        if isinstance(spacing, bool) or spacing not in (10, 25, 50):
            raise ValueError("Checkpoint spacing must be 10, 25, or 50 miles.")
        value = data.get("departure", "")
        if not isinstance(value, str) or len(value) > 50:
            raise ValueError("Choose a valid departure date and time.")
        departure = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if departure.tzinfo is None:
            raise ValueError("Departure time must include a timezone.")
        departure = departure.astimezone(timezone.utc)
        now = datetime.now(timezone.utc)
        if departure < now - timedelta(minutes=15) or departure > now + timedelta(
            days=5
        ):
            raise ValueError("Choose a departure from now through the next five days.")
        return JsonResponse(build_plan(origin, destination, departure, load, spacing))
    except (ValueError, TypeError, OverflowError) as exc:
        return error(str(exc) or "Invalid trip details.")
    except providers.ProviderError as exc:
        return error(str(exc), 503)
    except Exception:
        logger.exception("Unexpected route planning failure")
        return error("We could not finish this trip. Please try again.", 500)
