# Architecture

## Request path

```text
React trip form
  -> POST /api/plan (same origin)
  -> Django validation and rate limit
  -> OSRM alternatives / corridor waypoint candidates
  -> segment-distance and segment-duration checkpoint interpolation
  -> batch Open-Meteo forecast requests for checkpoints + corridor points
  -> unit normalization and arrival-hour matching
  -> risk classification, interval exposure, lexicographic recommendation
  -> JSON plan with road geometries, checkpoints, map segments, 49 heatmap frames
  -> React cards and details / MapLibre source updates
```

## Boundaries

- `risk.py`: pure assessment rules and ranking. Independent of Django, network providers, and the map.
- `geometry.py`: cumulative distance and time sampling, endpoint inclusion, transverse corridor samples.
- `providers.py`: fixed-host external adapters, request timeouts, in-memory caching, unit conversion, and bounded concurrency.
- `service.py`: orchestration and response assembly. Forecast slots are resolved here once per plan.
- `views.py`: HTTP contract, method/content-type checks, validation, request rate limit, and actionable errors.
- `frontend/src/Map.tsx`: a single retained MapLibre instance; selected routes and forecast hours update GeoJSON sources. It does not reinitialize the map during scrubbing.
- `frontend/src/forecast.ts`: forecast-layer normalization; unavailable data never becomes a safe-looking zero.

## APIs

`GET /api/health` returns `{status:"ok",service:"weatherwise",version:"1.0.0"}`.

`GET /api/places?q=Chicago` returns `{places:[{id,name,label,coordinate:[longitude,latitude],timezone}]}`. Suggestions load automatically after at least two characters and a 300 ms typing pause. Superseded or dismissed lookups are canceled, and late responses cannot replace the current results. Users select a location with a click or the arrow keys and Enter before planning; Escape or leaving the field closes suggestions. Reopening the same result list reuses the last lookup.

`POST /api/plan` accepts:

```json
{
  "origin": {"label": "Chicago, Illinois, United States", "coordinate": [-87.6298, 41.8781]},
  "destination": {"label": "Detroit, Michigan, United States", "coordinate": [-83.0458, 42.3314]},
  "departure": "2026-12-14T12:00:00Z",
  "load_lb": 28000,
  "spacing_miles": 25
}
```

Use a current future departure; the example is illustrative. Responses include route geometries, duration, distance, arrival, checkpoint weather/risks, risk-colored interval geometries, summaries, `recommended_id` (nullable), corridor forecasts, 49 slider timestamps, warnings, sources, and computation time. Errors use `{error:"Actionable message"}` with HTTP 400, 403, 415, 429, or 503. Unexpected errors are logged server-side and return a generic 500 message.

## Performance and operations

- Geocoding is cached for 24 hours; routes for one hour; forecasts for ten minutes. Cache keys include query coordinates and forecast dates. No permanent trip records exist.
- Weather locations are deduplicated to approximately 0.001 degree coordinate precision. Up to 40 locations are batched per HTTP call, at most three calls concurrently. Additional route candidates use two parallel calls when necessary.
- Plans are limited to 900 checkpoints, at most 60 heatmap points, drive times below 72 hours, and departures within five days. These keep provider requests and free-tier memory bounded while leaving room for a complete trip forecast.
- Connect/read timeouts are 5/35 seconds, Gunicorn timeout is 180 seconds, and the browser has a 150-second request timeout and a cancel control. Public providers are intentionally not hammered with automatic retries.
- Plan JSON uses gzip. Static files are compressed and served by WhiteNoise. MapLibre is lazy-loaded in a separate bundle. Slider playback reuses in-memory hourly data and requires no provider calls.
- Container deployments use one Gunicorn worker with four threads. The rate limit and cache are per process. A production deployment with multiple workers should use Redis-backed caching/rate limiting and providers with explicit availability guarantees.
- The live Vercel Hobby deployment uses the Django WSGI runtime with a 150-second function duration limit. React assets are built before static collection and served from the CDN; Django renders the React entry HTML and handles the API on the same origin. Serverless instances have independent in-memory caches and rate limits, and may cold-start. The app requires no persistent filesystem or database.
- The API is computation-only, unauthenticated, and same-origin. There are no authenticated writes or stored session secrets. POST is used for the larger trip payload, not persistent mutation. Origin checks reject unrelated sites; loopback origins are allowed for local Vite development.

## Accessibility and design

The map is accompanied by the complete textual route and checkpoint views. Controls have visible focus and labels, risk uses names/icons as well as color, animations respect reduced-motion preferences, and the forecast slider is keyboard accessible. The methodology uses a native modal dialog with Escape support. Layouts adapt to desktop, tablet, and narrow screens. This is an accessibility-oriented implementation; formal WCAG conformance requires a broader assistive-technology audit.

## Tradeoffs

The keyless providers make the project reproducible and easy to evaluate. They do not offer truck-specific routing or availability guarantees. Corridor waypoint routes are genuine road routes but may add detours; the UI labels them. A production truck product would add a commercial truck-routing provider, traffic/HOS timing, more detailed forecast grids, central caching, and distributed request control. Those features are outside this assessment’s stated scope.
