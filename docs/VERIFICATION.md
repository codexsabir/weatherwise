# Verification

## Automated checks

- 68 backend tests cover wind, rain, snow, load boundaries, missing/nonfinite weather, worst-endpoint interval exposure, distance weighting, exclusion of No Travel/unknown routes, ranking precedence and unrounded tie breaks, segment timing, endpoint inclusion at every supported spacing, provider units, 49 forecast frames, city/coordinate/date/load validation, errors, HTTP methods, cross-origin rejection, and security headers.
- Fifteen frontend tests cover automatic location suggestions, typing debounce, mouse and keyboard selection, Escape/reopening, focus and disabled-state cancellation, out-of-order responses, empty/error recovery, preset changes, and whitespace edits, alongside the existing forecast visualization and duration tests.
- TypeScript strict mode and the production Vite build pass.
- Django system checks and static collection pass.
- Dependency installation reports no npm vulnerabilities in the locked frontend dependency tree.
- `pip-audit` reports no known vulnerabilities in the pinned production Python requirements.
- GitHub Actions has independently passed the complete quality-check workflow on the pushed repository.

## Live checks

The public Vercel Hobby application at <https://weatherwise-jet.vercel.app/> was verified without a signed-in Vercel session. The page, JavaScript/CSS assets, `/api/health`, and real city search returned HTTP 200. A production `POST /api/plan` with the real public Origin returned three eligible road routes, 40 arrival-time checkpoints, 36 corridor forecast samples with 49 hourly snapshots each, and a recommendation. That cold production test took approximately 6.8 seconds. The public application was also opened in a separate browser session for visual and interaction checks.

The Chicago–Detroit trip was tested against OSRM and Open-Meteo. The provider returned two direct alternatives, with the third obtained through a genuine road-routed corridor waypoint. A live request generated three road geometries, 40 checkpoints at 25-mile spacing, a recommendation, and the complete 48-hour corridor forecast. The initial provider-orchestration smoke test took approximately three seconds on the development connection; latency varies with providers and host cold starts.

Browser verification includes planning a trip, alternate-route selection, the +48-hour slider endpoint, map rendering, checkpoint details, search, input changes, the methodology dialog, and responsive composition. Verification results describe checks performed, not a guarantee about future public-provider availability or a formal accessibility certification.
