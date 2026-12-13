# Candidate walkthrough guide (5–10 minutes)

Record this yourself, using your own explanation of the decisions. Open [the hosted application](https://weatherwise-jet.vercel.app/) in advance and generate a trip so any serverless cold start completes before recording. Keep the GitHub repository and these notes open in another tab.

1. **0:00–0:45 — The problem.** Explain that Weatherwise compares routes using weather at the time the truck reaches each checkpoint, together with load weight. Mention React, TypeScript, Django, and MapLibre.
2. **0:45–2:00 — Plan a real trip.** Type a city name to show automatic suggestions, then select the intended city. Use Chicago to Detroit, a future departure, 28,000 lb, and 25-mile spacing. Generate routes. Show all returned routes, select alternatives, and explain the recommendation badge.
3. **2:00–3:00 — Inspect the weather.** Open the checkpoint list, select a checkpoint to show its map popup, and explain ETA versus forecast-hour rounding. Return to Overview and show the wind/rain/snow values and risk-mile summaries.
4. **3:00–4:00 — Explore the corridor.** Scrub from departure to +48 hours. Change between risk, wind, rain, and snow; show the heatmap toggle and playback. Explain that the slider is a fixed-hour corridor view and route ranking still uses arrival-time weather.
5. **4:00–5:00 — Load and safety rules.** Open “How it works.” Explain the strict 30,000/40,000 lb boundaries, maximum hazard rule, and why No Travel or unknown forecasts exclude a route. Weather may be calm during your recording; do not claim a load change must alter risk when wind is below its thresholds. Show the threshold tests instead.
6. **5:00–6:30 — Code and correctness.** Show `risk.py`, `geometry.py`, and the relevant tests. Point out segment-time interpolation, distance weighting, ranking precedence, unit conversion, and explicit handling of unavailable providers.
7. **6:30–7:30 — Engineering judgment.** Show the README and CI. Mention free-provider limits, genuine via-route alternatives, truck-clearance limitations, in-memory caching, responsive UI, and accessible textual map alternatives.
8. **Close.** Show the GitHub URL and hosted URL. Confirm that the app fulfills the brief and briefly state the documented assumptions.

Before submitting, verify the hosted app loads in a private window, GitHub is accessible, and your Loom sharing link works for a reviewer. Submit the three links through the questionnaire from the recruiter’s email. The application does not submit the assessment automatically.
