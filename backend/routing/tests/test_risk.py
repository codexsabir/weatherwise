from copy import deepcopy
import pytest
from routing.risk import classify, summarize, recommend


@pytest.mark.parametrize(
    "wind,expected",
    [
        (0, "Low"),
        (24.999, "Low"),
        (25, "Moderate"),
        (34.999, "Moderate"),
        (35, "High"),
        (44.999, "High"),
        (45, "Severe"),
        (54.999, "Severe"),
        (55, "No Travel"),
        (80, "No Travel"),
    ],
)
def test_wind_boundaries(wind, expected):
    assert classify(wind, 0, 0, 0)["level"] == expected


@pytest.mark.parametrize(
    "rain,expected",
    [
        (0, "Low"),
        (0.0999, "Low"),
        (0.1, "Moderate"),
        (0.2499, "Moderate"),
        (0.25, "High"),
        (0.4999, "High"),
        (0.5, "Severe"),
        (1, "Severe"),
        (1.0001, "No Travel"),
    ],
)
def test_rain_boundaries(rain, expected):
    assert classify(0, rain, 0, 0)["level"] == expected


@pytest.mark.parametrize(
    "snow,expected",
    [
        (0, "Low"),
        (0.4999, "Low"),
        (0.5, "Moderate"),
        (0.9999, "Moderate"),
        (1, "High"),
        (1.9999, "High"),
        (2, "Severe"),
        (3, "Severe"),
        (3.0001, "No Travel"),
    ],
)
def test_snow_boundaries(snow, expected):
    assert classify(0, 0, snow, 0)["level"] == expected


@pytest.mark.parametrize(
    "wind,load,expected",
    [
        (45, 30000, "Severe"),
        (45, 30001, "No Travel"),
        (54.9, 30001, "No Travel"),
        (35, 40000, "High"),
        (35, 40001, "Severe"),
        (44.9, 40001, "Severe"),
        (34.9, 100000, "Moderate"),
        (55, 0, "No Travel"),
    ],
)
def test_load_overrides_and_strict_weight_boundaries(wind, load, expected):
    assert classify(wind, 0, 0, load)["level"] == expected


@pytest.mark.parametrize("bad", [None, float("nan"), float("inf"), -1])
def test_unavailable_or_invalid_weather_never_becomes_safe(bad):
    assert classify(bad, 0, 0, 28000)["level"] == "Unknown"


def cp(mile, wind):
    return {"mile": mile, "risk": classify(wind, 0, 0, 0)}


def test_worst_endpoint_and_distance_weighting():
    summary = summarize([cp(0, 0), cp(10, 35), cp(30, 0)])
    assert summary["risk_miles"]["High"] == 30
    assert summary["average_risk"] == 2
    assert sum(summary["risk_miles"].values()) == 30


def test_unknown_interval_excludes_route():
    summary = summarize([cp(0, None), cp(10, 0)])
    assert not summary["eligible"]
    assert summary["average_risk"] is None
    assert summary["risk_miles"]["Unknown"] == 10


def route(id, points, duration=100):
    return {
        "id": id,
        "checkpoints": points,
        "summary": summarize(points),
        "duration_seconds": duration,
    }


def test_no_travel_is_excluded_even_when_faster():
    blocked = route("blocked", [cp(0, 55), cp(1, 0)], 1)
    safe = route("safe", [cp(0, 0), cp(100, 0)], 10000)
    assert recommend([blocked, safe]) == "safe"
    assert recommend([blocked]) is None


def test_lexicographic_ranking_severe_before_high_before_average_before_time():
    severe = route("severe", [cp(0, 45), cp(1, 45)], 1)
    high = route("high", [cp(0, 35), cp(100, 35)], 200)
    moderate = route("moderate", [cp(0, 25), cp(100, 25)], 300)
    low = route("low", [cp(0, 0), cp(100, 0)], 400)
    fast_low = route("fast-low", [cp(0, 0), cp(100, 0)], 350)
    assert recommend([severe, high]) == "high"
    assert recommend([high, moderate]) == "moderate"
    assert recommend([moderate, low]) == "low"
    assert recommend([low, fast_low]) == "fast-low"


def test_unrounded_exposure_controls_ranking():
    a = route("a", [cp(0, 45), cp(1.004, 45)], 100)
    b = route("b", [cp(0, 45), cp(1.001, 45)], 200)
    assert a["summary"]["risk_miles"]["Severe"] == b["summary"]["risk_miles"]["Severe"]
    assert recommend([a, b]) == "b"
