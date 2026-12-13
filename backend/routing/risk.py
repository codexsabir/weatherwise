"""Pure, unit-tested assessment rules. All inputs use mph, in/hr, and lb."""

import math
from bisect import bisect_right

LEVELS = ("Low", "Moderate", "High", "Severe", "No Travel")


def classify(wind_mph, rain_in, snow_in, load_lb):
    values = (wind_mph, rain_in, snow_in, load_lb)
    if any(v is None or not math.isfinite(v) or v < 0 for v in values):
        return {"level": "Unknown", "score": None, "drivers": ["Forecast unavailable"]}
    wind = bisect_right((25, 35, 45, 55), wind_mph)
    # Shared printed endpoints belong to the higher band; No Travel is strictly >.
    rain = 4 if rain_in > 1 else bisect_right((0.1, 0.25, 0.5), rain_in)
    snow = 4 if snow_in > 3 else bisect_right((0.5, 1, 2), snow_in)
    if wind_mph >= 55 or (wind_mph >= 45 and load_lb > 30_000):
        wind = 4
    elif wind_mph >= 35 and load_lb > 40_000:
        wind = max(wind, 3)
    score = max(wind, rain, snow)
    drivers = []
    if wind == score and wind:
        drivers.append(
            "Wind + load"
            if (
                wind_mph < 55
                and (
                    (wind_mph >= 45 and load_lb > 30_000)
                    or (wind_mph >= 35 and load_lb > 40_000)
                )
            )
            else "Wind"
        )
    if rain == score and rain:
        drivers.append("Rain")
    if snow == score and snow:
        drivers.append("Snow")
    return {
        "level": LEVELS[score],
        "score": score,
        "drivers": drivers or ["Within low-risk thresholds"],
    }


def summarize(checkpoints):
    miles = {level: 0.0 for level in (*LEVELS, "Unknown")}
    weighted = total = 0.0
    for start, end in zip(checkpoints, checkpoints[1:]):
        distance = end["mile"] - start["mile"]
        scores = (start["risk"]["score"], end["risk"]["score"])
        level = "Unknown" if None in scores else LEVELS[max(scores)]
        miles[level] += distance
        total += distance
        if level != "Unknown":
            weighted += distance * max(scores)
    average = weighted / total if total and not miles["Unknown"] else None
    return {
        "risk_miles": {k: round(v, 2) for k, v in miles.items()},
        "average_risk": round(average, 3) if average is not None else None,
        "max_risk": "Unknown"
        if miles["Unknown"]
        else next((v for v in reversed(LEVELS) if miles[v] > 0), "Low"),
        "eligible": not miles["No Travel"] and not miles["Unknown"],
    }


def recommend(routes):
    eligible = [r for r in routes if r["summary"]["eligible"]]
    if not eligible:
        return None

    # Use unrounded exposure in ordering so display rounding cannot reverse a tie.
    def key(route):
        exposure = {v: 0.0 for v in LEVELS}
        weighted = 0.0
        for a, b in zip(route["checkpoints"], route["checkpoints"][1:]):
            distance = b["mile"] - a["mile"]
            score = max(a["risk"]["score"], b["risk"]["score"])
            exposure[LEVELS[score]] += distance
            weighted += score * distance
        total = sum(exposure.values())
        return (
            exposure["Severe"],
            exposure["High"],
            weighted / total if total else 0,
            route["duration_seconds"],
            route["id"],
        )

    return min(eligible, key=key)["id"]
