# Weatherwise

[Live application](https://weatherwise-jet.vercel.app/) · [GitHub repository](https://github.com/codexsabir/weatherwise)

A React + Django application for comparing truck journeys using weather at estimated checkpoint arrival times, load-aware risk, and travel time. Created by Sabir Ud Din for the Spotter Full Stack Developer assessment.

## Run locally

Requires **Python 3.12+** and **Node.js 22+**. No API keys or database are required.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
npm --prefix frontend ci
npm --prefix frontend run build
python backend/manage.py collectstatic --noinput
python backend/manage.py runserver 127.0.0.1:8000
```

Open <http://127.0.0.1:8000>. Choose locations, a future departure, load in pounds, and checkpoint spacing; select **Find my routes**. The Chicago / Detroit preset is a useful first trip. Internet access is needed for road routes, city search, forecasts, and map tiles. All displayed route and weather data comes from providers; there is no synthetic fallback.

For frontend development, run Django on port 8000 and `npm --prefix frontend run dev` in a second terminal. Vite proxies `/api` to Django. Run `collectstatic` again after production frontend changes; restart the production server after collecting.

## Deploy on Vercel Hobby

Vercel's Django runtime can host the backend and serve the built React assets from its CDN. Import this repository into a personal **Hobby** project, keep the repository root as the root directory, and add a new random `SECRET_KEY` environment variable before deploying. The included `vercel.json` selects Django and builds the frontend; Vercel then collects Django's static files automatically. Do not set a frontend-only output-directory override.

The root `manage.py` is a small host-discovery wrapper around the existing backend entrypoint. Public and preview hostnames are read from Vercel's system variables. The Django function has a 150-second duration limit, and its template bundle explicitly includes the built React HTML. Caches and rate limits remain per runtime instance, not distributed. Hobby is intended for personal, noncommercial use and has finite usage limits; confirm the selected plan in the dashboard. See [Vercel's Django guide](https://vercel.com/docs/frameworks/full-stack/django) and [Hobby plan](https://vercel.com/docs/plans/hobby).

## Alternative: Railway

Railway detects the included Dockerfile and hosts Django and React as one service. No database, volume, or separate frontend service is needed.

1. Use a Railway workspace on its Free plan or eligible no-card trial. Check the workspace's actual credit allowance and network access; the app needs outbound HTTPS to OSRM and Open-Meteo.
2. Create one service from this GitHub repository. Set `SECRET_KEY` to a newly generated random value and keep `DEBUG=false`.
3. Set the health-check path to `/api/health`, enable serverless/app sleeping, and generate a `*.up.railway.app` domain. The application reads Railway's assigned `PORT` and `RAILWAY_PUBLIC_DOMAIN`; it also accepts Railway's `healthcheck.railway.app` hostname.
4. Deploy and verify a real trip. The GitHub Actions container smoke test checks both Railway health-check and public-domain host handling.

Free allowances are usage-limited, and idle services can sleep. Confirm the current plan in Railway's dashboard; this repository does not activate a paid plan. The trial may have outbound-network restrictions if Railway has not verified the account. See [Railway's Free plan documentation](https://docs.railway.com/pricing/free-plan).

## Alternative: free Render

The included `Dockerfile` builds React, collects assets, and runs Django through Gunicorn as an unprivileged user. React and the API share one origin, so there is no separate frontend deployment or CORS configuration.

1. Push this repository to GitHub.
2. In Render, create a **Blueprint** from this repository. `render.yaml` selects one **free** Docker web service, with no database or paid add-ons.
3. Render generates `SECRET_KEY`, supplies the allowed hostname, and health-checks `/api/health`.
4. If Render asks for card verification, complete it yourself before deployment. During setup it reported a temporary $1 authorization even for the $0 plan. No card information is stored in this repository.
5. Wait for the build and open the assigned `onrender.com` URL. Plan a trip to verify the full live path.

Alternatively, create a Web Service from the GitHub repository, select Docker and Free, set a random `SECRET_KEY`, and use `/api/health` as the health check. Never use the local development secret on a public server. Free services can sleep when idle; allow time for a cold start before recording the walkthrough. Public provider limits also apply.

## Verification

```sh
pytest -q
npm --prefix frontend test
npm --prefix frontend run build
python backend/manage.py check
```

GitHub Actions runs backend tests, frontend tests, the TypeScript/production build, Django checks, and static collection. Tests cover exact thresholds, strict load boundaries, unknown forecasts, weighted interval exposure, ranking precedence and ties, route interpolation, unit conversion, complete forecast horizons, input validation, provider failures, and forecast layer selection. See [verification notes](docs/VERIFICATION.md).

## Assessment coverage

| Requirement | Implementation |
| --- | --- |
| Origin and destination | Automatic city/town suggestions while typing, mouse and keyboard selection, swap and preset journeys |
| Departure date/time | Device-local input, UTC API contract, timezone displayed; next five days |
| Load weight | Validated pounds; wind/load rules evaluated on the server |
| Three road routes | OSRM alternatives, then real corridor-waypoint routes if necessary; geometry duplicates removed |
| 10 / 25 / 50 mile checkpoints | Exact cumulative provider distance, including start and finish |
| Weather at checkpoint ETA | Segment-level provider duration interpolation; hourly forecast matched to arrival |
| Weather and load risk rules | Pure `routing/risk.py` functions, exact boundary tests |
| Recommendation | Eligibility gate, then lexicographic Severe miles, High miles, mean risk, time |
| Map, risk, ETA, summaries | All road routes, colored selected-route intervals and checkpoint dots; map summary and selected-checkpoint popup; accessible comparison and checkpoint list |
| Corridor heatmap | Up to 60 corridor points, forecast data from Open-Meteo; risk, wind, rain, snow layers |
| 0–48 hour slider | 49 preloaded hourly snapshots; playback and keyboard controls; no network requests while scrubbing |
| GitHub / hosted app / Loom | Repository and Render configuration included; candidate records the 5–10 minute video using [walkthrough notes](docs/LOOM.md) |

## Rules and explicit assumptions

- Each checkpoint uses the **maximum** risk from wind, rain, and snow.
- Shared printed rain/snow endpoints use the higher band. Rain **exactly 1.00 in/hr** and snow **exactly 3.0 in/hr** are Severe; only values greater than those are No Travel. Wind bands are continuous `[25,35)`, `[35,45)`, `[45,55)`, and `55+` mph.
- Load comparisons are strict: **over** 30,000 lb or **over** 40,000 lb. Exactly those weights do not trigger their override.
- **No Travel or unknown checkpoint forecasts exclude a route.** If every route is excluded, no recommendation is made. An unsafe route is never recommended just because it has fewer Severe miles.
- Each interval is assigned the higher endpoint risk; its entire mileage contributes to that risk band. Average risk is distance weighted on scores 0–4. Ranking uses unrounded values; display values are rounded.
- ETAs use individual road-segment durations, not the fraction of total route distance. They exclude breaks and traffic. The start, every selected spacing, and the destination are sampled.
- Provider rain and showers (mm) are added and converted to inches. Snowfall is converted from cm to inches. Conversion noise is normalized to eight decimal places so a value such as 2.54 cm lands on the correct boundary. Wind is requested in mph. Hourly precipitation is the preceding-hour accumulation, so an arrival between hours uses the hour ending after that arrival.
- The heatmap is a **smoothed forecast sample visualization**, not radar or a continuous gridded model. Its fixed-hour view is separate from arrival-time checkpoint weather; moving the slider does not change route ranking. Forecast points extend across the route corridor; interpolation can blur local variations. Missing samples are omitted and reported.
- OSRM may not supply three distinct sensible routes for every origin/destination. The application requests alternatives and additional road-routed corridor waypoints, shows via-route labels, and warns if fewer than three can be obtained. It never fabricates routes or road geometry.
- The app accepts city/town locations. It does not claim street-level geocoding or truck restriction-aware navigation. The driving profile does not validate truck clearance, axle limits, restricted roads, load legality, or hours-of-service rules.

## Architecture and operational boundaries

React 19 + TypeScript + Vite; MapLibre GL renders map sources and layers. Django 5.2 LTS owns validation, routing requests, weather requests, risk calculations, and recommendations. See [architecture](docs/ARCHITECTURE.md) for request flow, caching, and tradeoffs.

No accounts, trip history, persistent user data, or database are needed. Production receives public trip inputs and returns computed data. Provider requests go to fixed HTTPS origins; no user-supplied URLs are fetched. Request sizes and trip sizes are bounded, public endpoints have simple per-process rate limits, errors do not expose provider payloads, and the frontend uses a content security policy. Free-tier shared resources and in-memory caches are appropriate for this assessment, not a high-volume dispatch platform.

## Data attribution and use

- Routing and roads: [OSRM](https://project-osrm.org/) / [OpenStreetMap](https://www.openstreetmap.org/copyright).
- Forecasts: [Open-Meteo](https://open-meteo.com/) ([API documentation](https://open-meteo.com/en/docs)); public noncommercial evaluation usage is subject to its terms and limits.
- Place search: [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) / [GeoNames](https://www.geonames.org/).
- Map tiles and style: [OpenFreeMap](https://openfreemap.org/) / [OpenMapTiles](https://openmaptiles.org/) / OpenStreetMap, with provider attribution retained on the map.

Confirm provider licenses and paid-service requirements before commercial operation. This application implements the assessment’s specified risk model; it is decision support, not a certified truck safety or navigation system.
