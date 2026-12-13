"""Keyless public providers, with bounded calls, short-lived cache, and honest errors."""

import hashlib
import json
import logging
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from math import cos, hypot, radians

import requests
from django.core.cache import cache
from .geometry import haversine

logger = logging.getLogger(__name__)


class ProviderError(Exception):
    pass


def get_json(url, params, ttl, service):
    key = (
        "provider:"
        + hashlib.sha256(
            (url + json.dumps(params, sort_keys=True)).encode()
        ).hexdigest()
    )
    cached = cache.get(key)
    if cached is not None:
        return cached
    try:
        response = requests.get(
            url,
            params=params,
            timeout=(5, 35),
            headers={
                "User-Agent": "WeatherwiseAssessment/1.0 (https://github.com/codexsabir/weatherwise)"
            },
        )
        response.raise_for_status()
        data = response.json()
    except (requests.RequestException, ValueError) as exc:
        logger.warning("%s failed: %s", service, type(exc).__name__)
        raise ProviderError(
            f"{service} is temporarily unavailable. Please try again shortly."
        ) from exc
    cache.set(key, data, ttl)
    return data


def geocode(query):
    data = get_json(
        "https://geocoding-api.open-meteo.com/v1/search",
        {"name": query, "count": 6, "language": "en", "format": "json"},
        86400,
        "Place search",
    )
    return [
        {
            "id": str(p["id"]),
            "name": p["name"],
            "label": ", ".join(
                dict.fromkeys(
                    v for v in (p["name"], p.get("admin1"), p.get("country")) if v
                )
            ),
            "coordinate": [p["longitude"], p["latitude"]],
            "timezone": p.get("timezone", "UTC"),
        }
        for p in data.get("results", [])
    ]


def _route(coords, alternatives=False):
    base = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org").rstrip("/")
    path = ";".join(f"{p[0]:.6f},{p[1]:.6f}" for p in coords)
    data = get_json(
        f"{base}/route/v1/driving/{path}",
        {
            "alternatives": "3" if alternatives else "false",
            "overview": "full",
            "geometries": "geojson",
            "annotations": "distance,duration",
            "steps": "false",
        },
        3600,
        "Routing service",
    )
    if data.get("code") != "Ok":
        raise ProviderError(
            "No road route was found between those locations. Try nearby cities on the same landmass."
        )
    return data.get("routes", [])


def route_options(origin, destination):
    if haversine(origin, destination) < 1000:
        raise ValueError(
            "Choose an origin and destination at least one kilometer apart."
        )
    options = _route([origin, destination], alternatives=True)
    for route in options:
        route["via"] = None
    # Providers may return fewer alternatives. Ask for road-routed corridor vias;
    # never clone a route or invent a geometry to reach the requested count.
    if len(options) < 3:
        mid = [(a + b) / 2 for a, b in zip(origin, destination)]
        dx = (destination[0] - origin[0]) * cos(radians(mid[1]))
        dy = destination[1] - origin[1]
        length = hypot(dx, dy)
        offset = min(0.8, max(0.12, length * 0.12))
        vias = [
            [
                mid[0] - sign * dy / length * offset / max(0.15, cos(radians(mid[1]))),
                max(-85, min(85, mid[1] + sign * dx / length * offset)),
            ]
            for sign in (1, -1)
        ]

        def candidate(via):
            try:
                found = _route([origin, via, destination])
                if found:
                    found[0]["via"] = via
                    return found[0]
            except ProviderError:
                return None

        with ThreadPoolExecutor(max_workers=2) as pool:
            options.extend(r for r in pool.map(candidate, vias) if r)
    unique = []
    for route in options:
        # An identical route has the same full road geometry, even if totals differ slightly.
        if not any(
            route["geometry"]["coordinates"] == r["geometry"]["coordinates"]
            for r in unique
        ):
            unique.append(route)
    return sorted(unique, key=lambda r: r["duration"])[:3]


def coordinate_key(point):
    return (round(point[0], 3), round(point[1], 3))


def forecast_key(point, start, end):
    return f"forecast:{point[0]}:{point[1]}:{start}:{end}"


def forecasts(points, start_date, end_date):
    unique = list(dict.fromkeys(coordinate_key(p) for p in points))
    results, missing = {}, []
    for point in unique:
        key = forecast_key(point, start_date, end_date)
        data = cache.get(key)
        if data is None:
            missing.append(point)
        else:
            results[point] = data

    def batch(chunk):
        params = {
            "latitude": ",".join(str(p[1]) for p in chunk),
            "longitude": ",".join(str(p[0]) for p in chunk),
            "hourly": "temperature_2m,rain,showers,snowfall,wind_speed_10m",
            "wind_speed_unit": "mph",
            "temperature_unit": "fahrenheit",
            "timezone": "GMT",
            "timeformat": "unixtime",
            "start_date": start_date,
            "end_date": end_date,
        }
        data = get_json(
            "https://api.open-meteo.com/v1/forecast", params, 600, "Weather service"
        )
        data = data if isinstance(data, list) else [data]
        if len(data) != len(chunk):
            raise ProviderError(
                "Weather service returned an incomplete forecast. Please try again."
            )
        values = {}
        for point, item in zip(chunk, data):
            hours = item.get("hourly", {})
            times = hours.get("time", [])
            if not times:
                raise ProviderError("No forecast is available for this trip.")
            series = {}
            for i, timestamp in enumerate(times):

                def value(field, factor=1):
                    data = hours.get(field, [])
                    # Normalize conversion noise so 2.54 cm is exactly 1 in at a risk boundary.
                    return (
                        round(data[i] * factor, 8)
                        if i < len(data) and data[i] is not None
                        else None
                    )

                rain, showers = value("rain", 1 / 25.4), value("showers", 1 / 25.4)
                series[timestamp] = {
                    "wind_mph": value("wind_speed_10m"),
                    "rain_in": round(rain + showers, 8)
                    if rain is not None and showers is not None
                    else None,
                    "snow_in": value("snowfall", 1 / 2.54),
                    "temperature_f": value("temperature_2m"),
                }
            cache.set(forecast_key(point, start_date, end_date), series, 600)
            values[point] = series
        return values

    chunks = [missing[i : i + 40] for i in range(0, len(missing), 40)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        for chunk in pool.map(batch, chunks):
            results.update(chunk)
    return results
