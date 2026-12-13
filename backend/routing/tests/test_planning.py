import math
from datetime import datetime, timezone, timedelta
import pytest
from routing.geometry import sample_route, corridor_grid, METERS_PER_MILE
from routing.providers import coordinate_key
from routing.service import build_plan, weather_at
from routing import providers


def raw_route():
    return {
        "geometry": {
            "type": "LineString",
            "coordinates": [[-90, 40], [-89.9, 40], [-89.8, 40]],
        },
        "distance": 20 * METERS_PER_MILE,
        "duration": 7200,
        "legs": [
            {
                "annotation": {
                    "distance": [10 * METERS_PER_MILE] * 2,
                    "duration": [1800, 5400],
                }
            }
        ],
        "via": None,
    }


def test_sampling_uses_segment_time_instead_of_total_distance_ratio():
    points = sample_route(raw_route(), 10)
    assert [p["mile"] for p in points] == [0, 10, 20]
    assert [p["elapsed_seconds"] for p in points] == [0, 1800, 7200]
    assert points[1]["coordinate"] == [-89.9, 40]


@pytest.mark.parametrize("spacing", [10, 25, 50])
def test_origin_and_destination_are_always_included(spacing):
    points = sample_route(raw_route(), spacing)
    assert points[0]["coordinate"] == [-90, 40]
    assert points[-1]["coordinate"] == [-89.8, 40]
    assert points[-1]["elapsed_seconds"] == 7200
    assert sum(b["mile"] - a["mile"] for a, b in zip(points, points[1:])) == 20


def test_missing_timing_is_rejected():
    route = raw_route()
    route["legs"] = []
    with pytest.raises(ValueError, match="timing"):
        sample_route(route, 10)


def test_forecast_hour_rounds_up_and_missing_hour_remains_unknown():
    series = {3600: {"wind_mph": 35, "rain_in": 0, "snow_in": 0, "temperature_f": 32}}
    assert weather_at(series, 1, 0)["risk"]["level"] == "High"
    assert weather_at(series, 3600, 0)["risk"]["level"] == "High"
    assert weather_at(series, 3601, 0)["risk"]["level"] == "Unknown"


def test_provider_unit_conversion_and_showers(monkeypatch):
    monkeypatch.setattr(
        providers,
        "get_json",
        lambda *args: {
            "hourly": {
                "time": [3600],
                "wind_speed_10m": [45],
                "rain": [2.54],
                "showers": [2.54],
                "snowfall": [2.54],
                "temperature_2m": [40],
            }
        },
    )
    forecast = providers.forecasts([[-90, 40]], "2026-12-13", "2026-12-15")[(-90, 40)][
        3600
    ]
    assert forecast["rain_in"] == pytest.approx(0.2)
    assert forecast["snow_in"] == 1
    assert forecast["wind_mph"] == 45


def test_plan_combines_real_sampling_ranking_and_complete_48h_corridor(monkeypatch):
    departure = datetime(2026, 12, 13, 12, 15, tzinfo=timezone.utc)
    monkeypatch.setattr(
        providers, "route_options", lambda *_: [raw_route(), raw_route(), raw_route()]
    )

    def forecast(points, *_):
        # Storm begins after the first arrival hour; destination is severe.
        return {
            coordinate_key(p): {
                int((departure + timedelta(hours=i)).timestamp()) // 3600 * 3600: {
                    "wind_mph": 0 if i < 2 else 45,
                    "rain_in": 0,
                    "snow_in": 0,
                    "temperature_f": 40,
                }
                for i in range(52)
            }
            for p in points
        }

    monkeypatch.setattr(providers, "forecasts", forecast)
    place = {"coordinate": [-90, 40], "name": "Test", "label": "Test city"}
    plan = build_plan(place, place, departure, 28000, 10)
    assert len(plan["routes"]) == 3
    assert len(plan["forecast_times"]) == 49
    assert all(len(p["hours"]) == 49 for p in plan["heatmap"])
    assert plan["routes"][0]["checkpoints"][0]["risk"]["level"] == "Low"
    assert plan["routes"][0]["checkpoints"][-1]["risk"]["level"] == "Severe"
    assert plan["routes"][0]["summary"]["risk_miles"]["Severe"] == 10
    assert plan["recommended_id"] == "r1"
    blocked = build_plan(place, place, departure, 30001, 10)
    assert blocked["recommended_id"] is None
    assert blocked["warnings"]


def test_corridor_samples_extend_across_north_south_routes():
    r = raw_route()
    r["geometry"]["coordinates"] = [[-90, 40], [-90, 41], [-90, 42]]
    grid = corridor_grid([r])
    assert min(p[0] for p in grid) < -90 < max(p[0] for p in grid)
    assert len(grid) <= 60


def test_provider_does_not_duplicate_routes_to_make_three(monkeypatch):
    monkeypatch.setattr(providers, "_route", lambda *_args, **_kwargs: [raw_route()])
    assert len(providers.route_options([-90, 40], [-89, 40])) == 1
