from datetime import datetime, timedelta, timezone
import pytest
from routing import providers


def payload():
    return {
        "origin": {"label": "Chicago", "coordinate": [-87, 41]},
        "destination": {"label": "Detroit", "coordinate": [-83, 42]},
        "departure": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "load_lb": 28000,
        "spacing_miles": 25,
    }


@pytest.mark.parametrize(
    "field,value",
    [
        ("load_lb", True),
        ("load_lb", -1),
        ("load_lb", float("nan")),
        ("spacing_miles", True),
        ("spacing_miles", 20),
        ("departure", "bad"),
        ("departure", "2026-01-01T10:00:00"),
        ("origin", {"label": "x", "coordinate": [181, 40]}),
        ("destination", {"label": "x", "coordinate": [0, 91]}),
    ],
)
def test_invalid_trip_is_rejected_before_provider_calls(
    client, monkeypatch, field, value
):
    monkeypatch.setattr(
        providers,
        "route_options",
        lambda *_: pytest.fail("Provider must not run for invalid input"),
    )
    data = payload()
    data[field] = value
    response = client.post("/api/plan", data, content_type="application/json")
    assert response.status_code == 400
    assert response.json()["error"]


def test_provider_failure_has_actionable_error(client, monkeypatch):
    def unavailable(*_):
        raise providers.ProviderError(
            "Weather service is temporarily unavailable. Please try again shortly."
        )

    monkeypatch.setattr(providers, "route_options", unavailable)
    response = client.post("/api/plan", payload(), content_type="application/json")
    assert response.status_code == 503
    assert "temporarily unavailable" in response.json()["error"]


def test_api_contract_methods_content_type_and_health(client):
    assert client.get("/api/plan").status_code == 405
    assert client.post("/api/plan", "{}", content_type="text/plain").status_code == 415
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.get("/api/places?q=x").status_code == 400


def test_cross_origin_requests_rejected(client):
    assert (
        client.post(
            "/api/plan",
            payload(),
            content_type="application/json",
            HTTP_ORIGIN="https://unrelated.example",
        ).status_code
        == 403
    )


def test_production_security_headers(client):
    response = client.get("/api/health")
    assert response["X-Frame-Options"] == "DENY"
    assert "object-src 'none'" in response["Content-Security-Policy"]
    assert response["Cache-Control"] == "no-store"
