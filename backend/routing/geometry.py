"""Distance sampling and elapsed time interpolation along provider road geometry."""

from bisect import bisect_right
from math import asin, cos, radians, sin, sqrt, ceil, hypot

METERS_PER_MILE = 1609.344


def haversine(a, b):
    lng1, lat1, lng2, lat2 = map(radians, (*a, *b))
    return (
        6_371_000
        * 2
        * asin(
            min(
                1,
                sqrt(
                    sin((lat2 - lat1) / 2) ** 2
                    + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2
                ),
            )
        )
    )


def sample_route(route, spacing):
    coords = route["geometry"]["coordinates"]
    distances, durations = [], []
    for leg in route["legs"]:
        annotation = leg.get("annotation", {})
        distances.extend(annotation.get("distance", []))
        durations.extend(annotation.get("duration", []))
    if len(distances) != len(coords) - 1 or len(durations) != len(distances):
        raise ValueError(
            "Routing provider omitted segment timing. Please try another trip."
        )
    cumulative, elapsed = [0.0], [0.0]
    for d, t in zip(distances, durations):
        cumulative.append(cumulative[-1] + d)
        elapsed.append(elapsed[-1] + t)
    length = cumulative[-1]
    if length < 100:
        raise ValueError("Choose locations at least a few blocks apart.")
    # Normalize annotation totals to provider totals (minor precision discrepancies).
    cumulative = [d * route["distance"] / length for d in cumulative]
    elapsed = [t * route["duration"] / elapsed[-1] for t in elapsed]
    length = route["distance"]
    targets = [
        i * spacing * METERS_PER_MILE
        for i in range(ceil(length / (spacing * METERS_PER_MILE)))
    ] + [length]
    points = []
    for target in targets:
        i = min(bisect_right(cumulative, target) - 1, len(coords) - 2)
        span = cumulative[i + 1] - cumulative[i]
        f = (target - cumulative[i]) / span if span else 0
        point = [
            coords[i][axis] + f * (coords[i + 1][axis] - coords[i][axis])
            for axis in (0, 1)
        ]
        points.append(
            {
                "coordinate": point,
                "mile": target / METERS_PER_MILE,
                "elapsed_seconds": elapsed[i] + f * (elapsed[i + 1] - elapsed[i]),
                "segment_index": i,
            }
        )
    return points


def corridor_grid(routes, max_points=60):
    # Expand real route samples across a ~50 mile corridor, not the entire viewport.
    centers = []
    for route in routes:
        coords = route["geometry"]["coordinates"]
        for i in range(0, len(coords), max(1, len(coords) // 9)):
            a, b = coords[max(0, i - 5)], coords[min(len(coords) - 1, i + 5)]
            scale = max(0.15, cos(radians(coords[i][1])))
            dx, dy = (b[0] - a[0]) * scale, b[1] - a[1]
            length = hypot(dx, dy) or 1
            centers.append((coords[i], -dy / length / scale, dx / length))
    stride = max(1, ceil(len(centers) / (max_points / 3)))
    points = []
    for (lng, lat), nx, ny in centers[::stride]:
        for shift in (-0.32, 0, 0.32):
            point = [
                round(max(-180, min(180, lng + shift * nx)), 3),
                round(max(-85, min(85, lat + shift * ny)), 3),
            ]
            if not any(haversine(point, existing) < 12_000 for existing in points):
                points.append(point)
    return points[:max_points]
