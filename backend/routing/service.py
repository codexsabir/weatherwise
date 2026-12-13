from datetime import datetime, timedelta, timezone
from math import ceil
from . import providers
from .geometry import sample_route, corridor_grid, METERS_PER_MILE
from .risk import classify, summarize, recommend


def weather_at(series, timestamp, load):
    # Hourly precipitation describes the preceding hour; use the ending hour.
    hour = ceil(timestamp / 3600) * 3600
    weather = series.get(
        hour,
        {"wind_mph": None, "rain_in": None, "snow_in": None, "temperature_f": None},
    )
    return {
        **weather,
        "forecast_time": datetime.fromtimestamp(hour, timezone.utc).isoformat(),
        "risk": classify(
            weather["wind_mph"], weather["rain_in"], weather["snow_in"], load
        ),
    }


def build_plan(origin, destination, departure, load, spacing):
    raw = providers.route_options(origin["coordinate"], destination["coordinate"])
    if not raw:
        raise providers.ProviderError(
            "No route options were found. Please choose another trip."
        )
    sampled = [sample_route(r, spacing) for r in raw]
    if sum(len(c) for c in sampled) > 900:
        raise ValueError(
            "This trip has too many checkpoints. Choose 25 or 50 mile spacing, or a shorter trip."
        )
    if max(r["duration"] for r in raw) > 72 * 3600:
        raise ValueError("Choose a trip with an estimated drive time under 72 hours.")
    grid = corridor_grid(raw)
    end = departure + timedelta(
        seconds=max(48 * 3600, max(r["duration"] for r in raw)) + 3600
    )
    forecasts = providers.forecasts(
        [p["coordinate"] for points in sampled for p in points] + grid,
        departure.date().isoformat(),
        end.date().isoformat(),
    )
    routes = []
    for index, (route, points) in enumerate(zip(raw, sampled)):
        checkpoints = []
        for i, point in enumerate(points):
            eta = departure + timedelta(seconds=point["elapsed_seconds"])
            weather = weather_at(
                forecasts[providers.coordinate_key(point["coordinate"])],
                eta.timestamp(),
                load,
            )
            checkpoints.append(
                {
                    **point,
                    "id": f"r{index + 1}-c{i}",
                    "eta": eta.isoformat(),
                    "weather": {k: v for k, v in weather.items() if k != "risk"},
                    "risk": weather["risk"],
                }
            )
        segments = []
        coords = route["geometry"]["coordinates"]
        for a, b in zip(checkpoints, checkpoints[1:]):
            scores = (a["risk"]["score"], b["risk"]["score"])
            risk = (
                "Unknown"
                if None in scores
                else ("Low", "Moderate", "High", "Severe", "No Travel")[max(scores)]
            )
            segments.append(
                {
                    "type": "Feature",
                    "properties": {"risk": risk},
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [a["coordinate"]]
                        + coords[a["segment_index"] + 1 : b["segment_index"] + 1]
                        + [b["coordinate"]],
                    },
                }
            )
        routes.append(
            {
                "id": f"r{index + 1}",
                "name": f"Route {index + 1}",
                "via": route["via"],
                "distance_miles": route["distance"] / METERS_PER_MILE,
                "duration_seconds": route["duration"],
                "arrival": checkpoints[-1]["eta"],
                "geometry": route["geometry"],
                "checkpoints": checkpoints,
                "segments": segments,
                "summary": summarize(checkpoints),
            }
        )
    chosen = recommend(routes)
    times = [(departure + timedelta(hours=i)).isoformat() for i in range(49)]
    heatmap = []
    for point in grid:
        series = forecasts[providers.coordinate_key(point)]
        hours = [
            weather_at(series, departure.timestamp() + 3600 * i, load)
            for i in range(49)
        ]
        heatmap.append({"coordinate": point, "hours": hours})
    warnings = []
    if len(routes) < 3:
        warnings.append(
            f"The routing provider found only {len(routes)} distinct road routes. Identical routes are not duplicated."
        )
    if not chosen:
        warnings.append(
            "No route can be recommended: every option contains No Travel conditions or missing forecasts. Try a different departure time."
        )
    if any(r["summary"]["risk_miles"]["Unknown"] for r in routes):
        warnings.append(
            "Some checkpoint forecasts are unavailable. Affected routes are excluded from recommendations."
        )
    return {
        "origin": origin,
        "destination": destination,
        "departure": departure.isoformat(),
        "load_lb": load,
        "spacing_miles": spacing,
        "routes": routes,
        "recommended_id": chosen,
        "heatmap": heatmap,
        "forecast_times": times,
        "warnings": warnings,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "sources": {
            "routing": "OSRM / OpenStreetMap",
            "weather": "Open-Meteo",
            "geocoding": "Open-Meteo / GeoNames",
        },
    }
