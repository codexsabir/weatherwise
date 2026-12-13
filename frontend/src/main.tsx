import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownUp,
  Check,
  CheckCheck,
  ChevronRight,
  CloudRain,
  CloudSun,
  Clock3,
  ExternalLink,
  Focus,
  Info,
  Layers3,
  LoaderCircle,
  MapPinned,
  Navigation,
  Pause,
  Play,
  Route as RouteIcon,
  ShieldCheck,
  Snowflake,
  Sparkles,
  TriangleAlert,
  Truck,
  Weight,
  Wind,
  X,
} from "lucide-react";
import PlaceSearch from "./PlaceSearch";
import {
  amount,
  COLORS,
  dateTime,
  formatDuration,
  LEVELS,
  time,
  type Checkpoint,
  type Layer,
  type Level,
  type Place,
  type Plan,
  type Route,
} from "./types";
import "./styles.css";

const RouteMap = lazy(() => import("./Map"));
const CHICAGO: Place = {
  name: "Chicago",
  label: "Chicago, Illinois, United States",
  coordinate: [-87.6298, 41.8781],
};
const DETROIT: Place = {
  name: "Detroit",
  label: "Detroit, Michigan, United States",
  coordinate: [-83.0458, 42.3314],
};
const DALLAS: Place = {
  name: "Dallas",
  label: "Dallas, Texas, United States",
  coordinate: [-96.797, 32.7767],
};
const AUSTIN: Place = {
  name: "Austin",
  label: "Austin, Texas, United States",
  coordinate: [-97.7431, 30.2672],
};
const localInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
const nextHour = () =>
  localInput(
    new Date(Math.ceil((Date.now() + 5 * 60_000) / 3_600_000) * 3_600_000),
  );
const layerLabels: Record<Layer, string> = {
  risk: "Weather risk",
  wind: "Wind",
  rain: "Rain",
  snow: "Snow",
};
const phaseMessages = [
  "Finding distinct road routes",
  "Sampling weather at arrival times",
  "Checking wind, rain, snow, and load",
  "Comparing risk exposure along every route",
];

function RiskBadge({ level }: { level: Level }) {
  return (
    <span
      className="risk-badge"
      style={{ "--risk": COLORS[level] } as React.CSSProperties}
    >
      {level === "Low" ? (
        <ShieldCheck size={13} />
      ) : level === "Unknown" ? (
        <Info size={13} />
      ) : (
        <TriangleAlert size={13} />
      )}{" "}
      {level}
    </span>
  );
}
function RiskBar({ route }: { route: Route }) {
  return (
    <div
      className="risk-bar"
      aria-label={LEVELS.filter((k) => route.summary.risk_miles[k] > 0)
        .map((k) => `${route.summary.risk_miles[k]} ${k} miles`)
        .join(", ")}
    >
      {LEVELS.map(
        (k) =>
          route.summary.risk_miles[k] > 0 && (
            <span
              key={k}
              style={{
                width: `${(route.summary.risk_miles[k] / route.distance_miles) * 100}%`,
                background: COLORS[k],
              }}
            />
          ),
      )}
    </div>
  );
}

function RouteCard({
  route,
  selected,
  recommended,
  onClick,
}: {
  route: Route;
  selected: boolean;
  recommended: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`route-card ${selected ? "selected" : ""}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      <div className="route-card-top">
        <span className="route-name">
          <RouteIcon size={15} />
          {route.name}
        </span>
        <span className={`radio-mark ${selected ? "checked" : ""}`}>
          {selected && <Check size={11} />}
        </span>
      </div>
      <div className="route-time">{formatDuration(route.duration_seconds)}</div>
      <div className="route-distance">
        {Math.round(route.distance_miles).toLocaleString()} mi <span>·</span>{" "}
        Arrive {time(route.arrival)}
      </div>
      <RiskBar route={route} />
      <div className="route-card-bottom">
        {recommended ? (
          <span className="recommended">
            <Sparkles size={13} />
            Recommended
          </span>
        ) : (
          <RiskBadge level={route.summary.max_risk} />
        )}
      </div>
      <div className="route-exposure">
        {amount(route.summary.risk_miles.Severe)} severe mi <span>·</span>{" "}
        {amount(route.summary.risk_miles.High)} high mi
      </div>
      {!route.summary.eligible && (
        <span className="route-ineligible">Excluded from recommendation</span>
      )}
      {route.via && (
        <span className="via-label">Alternative via corridor waypoint</span>
      )}
    </button>
  );
}

function Methodology({
  dialog,
}: {
  dialog: React.RefObject<HTMLDialogElement | null>;
}) {
  return (
    <dialog
      ref={dialog}
      className="method-dialog"
      aria-labelledby="method-title"
    >
      <div className="dialog-heading">
        <div>
          <span className="eyebrow">TRANSPARENT BY DESIGN</span>
          <h2 id="method-title">How Weatherwise decides.</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => dialog.current?.close()}
          aria-label="Close explanation"
        >
          <X size={20} />
        </button>
      </div>
      <p>
        Weather is matched to each checkpoint’s estimated arrival time. Your
        load can raise wind risk. The highest of wind, rain, and snow becomes
        the checkpoint’s risk.
      </p>
      <div className="table-scroll">
        <table className="rules-table">
          <caption>Assessment weather thresholds</caption>
          <thead>
            <tr>
              <th>Condition</th>
              <th>Low</th>
              <th>Moderate</th>
              <th>High</th>
              <th>Severe</th>
              <th>No Travel</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Wind, mph</th>
              <td>&lt;25</td>
              <td>25–&lt;35</td>
              <td>35–&lt;45</td>
              <td>45–&lt;55</td>
              <td>≥55</td>
            </tr>
            <tr>
              <th>Rain, in/hr</th>
              <td>&lt;0.10</td>
              <td>0.10–&lt;0.25</td>
              <td>0.25–&lt;0.50</td>
              <td>0.50–1.00</td>
              <td>&gt;1.00</td>
            </tr>
            <tr>
              <th>Snow, in/hr</th>
              <td>&lt;0.5</td>
              <td>0.5–&lt;1.0</td>
              <td>1.0–&lt;2.0</td>
              <td>2.0–3.0</td>
              <td>&gt;3.0</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h3>Load changes the picture</h3>
      <ul>
        <li>Wind ≥55 mph: No Travel for every load.</li>
        <li>Wind 45–&lt;55 mph and load &gt;30,000 lb: No Travel.</li>
        <li>Wind 35–&lt;45 mph and load &gt;40,000 lb: at least Severe.</li>
      </ul>
      <h3>Safety first. Then efficiency.</h3>
      <p>
        Routes with No Travel conditions or missing checkpoint forecasts are
        excluded. Remaining routes are ranked in this exact order: fewest Severe
        miles, fewest High miles, lowest distance-weighted average risk, then
        shortest travel time.
      </p>
      <p>
        Each interval uses the higher risk of its two checkpoints. Shared rain
        and snow threshold endpoints use the higher band. Exactly 1.00 in/hr
        rain and 3.0 in/hr snow remain Severe. Hourly precipitation is matched
        to the hour ending after arrival, with rain and showers combined. All
        forecasts and ETAs are calculated in UTC; displayed times use your
        device timezone.
      </p>
      <h3>Know the limits</h3>
      <p>
        Forecasts are estimates. The heatmap is a smoothed visualization of
        sampled corridor forecasts, not a radar image. Its selected hour is
        separate from the arrival-time forecasts used for ranking. Road routes
        use a driving profile; truck height, weight restrictions, traffic,
        breaks, and legal driving hours are not evaluated. Confirm road
        conditions and commercial vehicle restrictions before travel.
      </p>
      <div className="source-links">
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo <ExternalLink size={13} />
        </a>
        <a href="https://project-osrm.org/" target="_blank" rel="noreferrer">
          OSRM <ExternalLink size={13} />
        </a>
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames <ExternalLink size={13} />
        </a>
      </div>
    </dialog>
  );
}

function App() {
  const [origin, setOrigin] = useState<Place | null>(CHICAGO),
    [destination, setDestination] = useState<Place | null>(DETROIT),
    [departure, setDeparture] = useState(nextHour),
    [load, setLoad] = useState("28000"),
    [spacing, setSpacing] = useState(25);
  const [plan, setPlan] = useState<Plan | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [focused, setFocused] = useState<Checkpoint | null>(null),
    [hour, setHour] = useState(0),
    [layer, setLayer] = useState<Layer>("risk"),
    [showHeat, setShowHeat] = useState(true),
    [playing, setPlaying] = useState(false),
    [fitSignal, setFitSignal] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [phase, setPhase] = useState(0),
    [tab, setTab] = useState<"overview" | "checkpoints">("overview");
  const method = useRef<HTMLDialogElement>(null),
    resultsHeading = useRef<HTMLHeadingElement>(null),
    controller = useRef<AbortController | null>(null);
  const route = plan?.routes.find((r) => r.id === selected) || null;
  const cp = focused || route?.checkpoints[0] || null;
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dirty =
    !!plan &&
    (JSON.stringify(origin?.coordinate) !==
      JSON.stringify(plan.origin.coordinate) ||
      JSON.stringify(destination?.coordinate) !==
        JSON.stringify(plan.destination.coordinate) ||
      Number(load) !== plan.load_lb ||
      spacing !== plan.spacing_miles ||
      new Date(departure).getTime() !== new Date(plan.departure).getTime());
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(
      () => setPhase((p) => (p + 1) % phaseMessages.length),
      4000,
    );
    return () => clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () =>
        setHour((h) => {
          if (h >= 48) {
            setPlaying(false);
            return 48;
          }
          return h + 1;
        }),
      900,
    );
    return () => clearInterval(timer);
  }, [playing]);
  useEffect(() => () => controller.current?.abort(), []);
  const selectRoute = (id: string) => {
    setSelected(id);
    setFocused(null);
  };
  function cancel() {
    controller.current?.abort();
    setBusy(false);
  }
  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPlaying(false);
    if (!origin || !destination) {
      setError("Search and choose both your origin and destination.");
      return;
    }
    const date = new Date(departure);
    if (!Number.isFinite(date.getTime())) {
      setError("Choose a valid departure date and time.");
      return;
    }
    if (
      !load.trim() ||
      !Number.isFinite(Number(load)) ||
      Number(load) < 0 ||
      Number(load) > 200000
    ) {
      setError("Enter a load between 0 and 200,000 lb.");
      return;
    }
    setBusy(true);
    setPhase(0);
    const ac = new AbortController();
    controller.current = ac;
    const timeout = setTimeout(() => ac.abort("timeout"), 150_000);
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          destination,
          departure: date.toISOString(),
          load_lb: Number(load),
          spacing_miles: spacing,
        }),
        signal: ac.signal,
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error || "We could not plan this trip.");
      setPlan(data);
      setSelected(data.recommended_id || data.routes[0]?.id || null);
      setFocused(null);
      setHour(0);
      setTab("overview");
      requestAnimationFrame(() =>
        resultsHeading.current?.focus({ preventScroll: true }),
      );
    } catch (e) {
      if (ac.signal.reason === "timeout")
        setError(
          "This request took too long. Try again with wider checkpoint spacing.",
        );
      else if (!(e instanceof DOMException && e.name === "AbortError"))
        setError(
          e instanceof Error
            ? e.message
            : "Connection failed. Check your internet and try again.",
        );
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }
  const heatGaps =
    plan?.heatmap.filter((p) => p.hours[hour]?.risk.score === null).length || 0;
  const heatStamp = plan?.forecast_times[hour];
  return (
    <>
      <a className="skip-link" href="#trip-form">
        Skip to trip planner
      </a>
      <header className="app-header">
        <a href="/" className="brand" aria-label="Weatherwise home">
          <span className="brand-icon">
            <Navigation size={23} strokeWidth={2.3} />
          </span>
          <span>
            weatherwise<span className="brand-period">.</span>
          </span>
        </a>
        <nav aria-label="Main navigation">
          <span className="nav-active">
            <MapPinned size={16} />
            Route planner
          </span>
          <button type="button" onClick={() => method.current?.showModal()}>
            <Info size={16} />
            How it works
          </button>
        </nav>
        <div className="header-label">
          <Truck size={17} />
          <span>Built for the road ahead</span>
        </div>
      </header>
      <main>
        <section className="page-intro">
          <div>
            <span className="eyebrow">A LITTLE FORESIGHT GOES A LONG WAY</span>
            <h1>A clearer way forward.</h1>
            <p>See the weather ahead. Choose your route with confidence.</p>
          </div>
          <span className="intro-note">
            <CloudSun size={22} />
            <span>
              Weather-aware routing
              <br />
              <strong>For every mile that matters.</strong>
            </span>
          </span>
        </section>
        <div className="workspace">
          <aside className="planning-sidebar">
            <section className="planner-card">
              <div className="section-heading">
                <span className="square-icon">
                  <RouteIcon size={19} />
                </span>
                <div>
                  <h2>Your next journey</h2>
                  <p>Let’s find your best way there.</p>
                </div>
              </div>
              <form id="trip-form" onSubmit={(e) => void calculate(e)}>
                <div className="location-group">
                  <PlaceSearch
                    label="From"
                    value={origin}
                    onChange={setOrigin}
                    disabled={busy}
                  />
                  <div className="journey-connector" />
                  <button
                    type="button"
                    className="swap-button icon-button"
                    disabled={busy || !origin || !destination}
                    aria-label="Swap origin and destination"
                    onClick={() => {
                      setOrigin(destination);
                      setDestination(origin);
                    }}
                  >
                    <ArrowDownUp size={15} />
                  </button>
                  <PlaceSearch
                    label="To"
                    value={destination}
                    onChange={setDestination}
                    disabled={busy}
                  />
                </div>
                <div className="form-divider" />
                <label className="field-label" htmlFor="departure">
                  <Clock3 size={15} />
                  Departure
                </label>
                <input
                  id="departure"
                  className="standard-input"
                  type="datetime-local"
                  required
                  value={departure}
                  disabled={busy}
                  min={localInput(new Date())}
                  max={localInput(new Date(Date.now() + 5 * 86400_000))}
                  onChange={(e) => setDeparture(e.target.value)}
                />
                <span className="field-hint">
                  Your timezone: {timezone.replaceAll("_", " ")}
                </span>
                <label className="field-label weight-label" htmlFor="weight">
                  <Weight size={15} />
                  Load weight
                </label>
                <div className="unit-input">
                  <input
                    id="weight"
                    type="number"
                    min="0"
                    max="200000"
                    step="1"
                    required
                    value={load}
                    disabled={busy}
                    onChange={(e) => setLoad(e.target.value)}
                  />
                  <span>lb</span>
                </div>
                <fieldset className="spacing">
                  <legend>Weather checkpoint spacing</legend>
                  <div className="segmented-control">
                    {[10, 25, 50].map((v) => (
                      <button
                        type="button"
                        key={v}
                        aria-pressed={spacing === v}
                        className={spacing === v ? "active" : ""}
                        disabled={busy}
                        onClick={() => setSpacing(v)}
                      >
                        {v} <span>mi</span>
                      </button>
                    ))}
                  </div>
                  <p>Closer checkpoints give a more detailed picture.</p>
                </fieldset>
                {error && (
                  <div className="error-message" role="alert">
                    <TriangleAlert size={18} />
                    <span>{error}</span>
                  </div>
                )}
                <button
                  className="primary-button"
                  type="submit"
                  disabled={busy}
                >
                  {busy ? (
                    <LoaderCircle size={19} className="spin" />
                  ) : (
                    <Sparkles size={18} />
                  )}{" "}
                  {busy
                    ? "Planning your journey…"
                    : plan
                      ? "Update routes"
                      : "Find my routes"}
                </button>
                {busy ? (
                  <div className="loading-status" role="status">
                    <span>{phaseMessages[phase]}…</span>
                    <button type="button" onClick={cancel}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <p className="form-footnote">
                    <ShieldCheck size={13} />
                    Weather, weight, and time. Considered together.
                  </p>
                )}
              </form>
            </section>
            {!plan && (
              <section className="sample-trips">
                <span className="eyebrow">START WITH A JOURNEY</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setOrigin(CHICAGO);
                    setDestination(DETROIT);
                  }}
                >
                  <span>
                    Chicago <span className="trip-separator">/</span> Detroit
                  </span>
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setOrigin(DALLAS);
                    setDestination(AUSTIN);
                  }}
                >
                  <span>
                    Dallas <span className="trip-separator">/</span> Austin
                  </span>
                  <ChevronRight size={16} />
                </button>
              </section>
            )}
            <section className="safety-note">
              <span className="safety-icon">
                <ShieldCheck size={22} />
              </span>
              <div>
                <h3>Good judgment, built in.</h3>
                <p>
                  Severe weather and heavier loads change what a safe journey
                  looks like. We account for both.
                </p>
                <button
                  type="button"
                  onClick={() => method.current?.showModal()}
                >
                  Explore the risk rules <ChevronRight size={13} />
                </button>
              </div>
            </section>
          </aside>
          <div className="results-area" aria-busy={busy}>
            <section
              className="map-panel"
              aria-label="Route and forecast workspace"
            >
              <div className="map-topbar">
                <div>
                  <span className="eyebrow">THE BIG PICTURE</span>
                  <h2>
                    {plan
                      ? `${plan.origin.name} to ${plan.destination.name}`
                      : "A better view of what’s ahead."}
                  </h2>
                </div>
                <div className="map-actions">
                  {plan && (
                    <span className="data-tag">
                      {dirty ? "Previous result" : "Live forecast"}
                    </span>
                  )}
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Fit all routes on map"
                    disabled={!plan}
                    onClick={() => setFitSignal((v) => v + 1)}
                  >
                    <Focus size={19} />
                  </button>
                </div>
              </div>
              <div className="map-stage">
                <Suspense
                  fallback={
                    <div className="map-loading">
                      <LoaderCircle className="spin" />
                      Preparing your map
                    </div>
                  }
                >
                  <RouteMap
                    plan={plan}
                    selected={selected}
                    hour={hour}
                    layer={layer}
                    showHeat={showHeat}
                    focused={focused}
                    onRoute={selectRoute}
                    onCheckpoint={(p) => {
                      setFocused(p);
                      setTab("overview");
                    }}
                    fitSignal={fitSignal}
                  />
                </Suspense>
                {!plan && !busy && (
                  <div className="map-welcome">
                    <div className="welcome-symbol">
                      <CloudSun size={30} />
                    </div>
                    <h3>
                      The road ahead,
                      <br />
                      with a little more clarity.
                    </h3>
                    <p>
                      Plan a trip to explore route options
                      <br />
                      and the weather along the way.
                    </p>
                    <span>
                      <MapPinned size={14} />
                      Real routes. Arrival-time forecasts.
                    </span>
                  </div>
                )}
                {busy && (
                  <div className="map-busy">
                    <div className="pulse-orbit">
                      <Navigation size={26} />
                    </div>
                    <h3>Looking a little further ahead.</h3>
                    <p>{phaseMessages[phase]}…</p>
                    <div className="loading-track">
                      <span />
                    </div>
                  </div>
                )}
                {plan && !busy && (
                  <div className="map-layer-control">
                    <Layers3 size={16} />
                    <label className="sr-only" htmlFor="weather-layer">
                      Weather heatmap layer
                    </label>
                    <select
                      id="weather-layer"
                      value={layer}
                      onChange={(e) => setLayer(e.target.value as Layer)}
                    >
                      {Object.entries(layerLabels).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showHeat}
                      aria-label="Show weather heatmap"
                      className={`toggle ${showHeat ? "on" : ""}`}
                      onClick={() => setShowHeat((v) => !v)}
                    >
                      <span />
                    </button>
                  </div>
                )}
                {route && !busy && (
                  <div className="map-route-summary">
                    <strong>
                      {route.name}
                      <RiskBadge level={route.summary.max_risk} />
                    </strong>
                    <span>
                      {Math.round(route.distance_miles)} mi ·{" "}
                      {formatDuration(route.duration_seconds)}
                    </span>
                    <span>Arrive {dateTime(route.arrival)}</span>
                  </div>
                )}
                {plan && (
                  <div className="map-key">
                    <span className="key-line" />
                    Selected route
                    <span className="key-point" />
                    Weather checkpoint
                  </div>
                )}
              </div>
              <div className={`forecast-panel ${!plan ? "inactive" : ""}`}>
                <div className="forecast-top">
                  <div className="forecast-label">
                    <CloudSun size={18} />
                    <span>Corridor forecast</span>
                    <span className="forecast-caption">Next 48 hours</span>
                  </div>
                  <span className="forecast-time" aria-live="polite">
                    {heatStamp
                      ? `${dateTime(heatStamp)} · +${hour}h`
                      : "Ready when you are"}
                  </span>
                </div>
                <div className="timeline">
                  <button
                    type="button"
                    className="play-button icon-button"
                    aria-label={
                      playing
                        ? "Pause forecast animation"
                        : "Play forecast animation"
                    }
                    disabled={!plan || busy}
                    onClick={() => {
                      if (hour === 48) setHour(0);
                      setPlaying((v) => !v);
                    }}
                  >
                    {playing ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <div className="timeline-track">
                    <label className="sr-only" htmlFor="forecast-hour">
                      Forecast hours after departure
                    </label>
                    <input
                      id="forecast-hour"
                      type="range"
                      min="0"
                      max="48"
                      step="1"
                      value={hour}
                      disabled={!plan || busy}
                      onChange={(e) => {
                        setHour(Number(e.target.value));
                        setPlaying(false);
                      }}
                      aria-valuetext={`${hour} hours after departure${heatStamp ? ", " + dateTime(heatStamp) : ""}`}
                    />
                    <div className="timeline-ticks">
                      <span>Departure</span>
                      <span>+12h</span>
                      <span>+24h</span>
                      <span>+36h</span>
                      <span>+48h</span>
                    </div>
                  </div>
                </div>
                <div className="heat-legend">
                  <span>Lower {layer === "risk" ? "risk" : layer}</span>
                  <span className="heat-gradient" />
                  <span>Higher</span>
                  <small>
                    {plan
                      ? `${plan.heatmap.length} corridor samples${heatGaps ? ` · ${heatGaps} unavailable` : ""}`
                      : "A forecast at every step."}
                  </small>
                </div>
              </div>
            </section>
            <section className="route-section" aria-labelledby="routes-heading">
              <div className="results-heading">
                <div>
                  <h2 id="routes-heading" ref={resultsHeading} tabIndex={-1}>
                    {plan
                      ? `${plan.routes.length} ways forward.`
                      : "Your options, thoughtfully compared."}
                  </h2>
                  <p>
                    {plan
                      ? "Weather risk first. Travel time second."
                      : "Plan your journey to compare three road routes."}
                  </p>
                </div>
                {plan && (
                  <span className="results-count">
                    <CheckCheck size={15} />
                    {plan.routes.reduce(
                      (n, r) => n + r.checkpoints.length,
                      0,
                    )}{" "}
                    checkpoints analyzed
                  </span>
                )}
              </div>
              {plan ? (
                <>
                  <div className="route-cards">
                    {plan.routes.map((r) => (
                      <RouteCard
                        key={r.id}
                        route={r}
                        selected={r.id === selected}
                        recommended={r.id === plan.recommended_id}
                        onClick={() => selectRoute(r.id)}
                      />
                    ))}
                  </div>
                  {plan.warnings.map((w) => (
                    <div className="warning-message" key={w}>
                      <TriangleAlert size={18} />
                      <span>{w}</span>
                    </div>
                  ))}
                  {dirty && (
                    <div className="changed-note">
                      <Info size={15} />
                      Trip details changed. Update routes to apply your changes.
                    </div>
                  )}
                </>
              ) : (
                <div className="empty-routes">
                  <span className="empty-icon">
                    <RouteIcon size={23} />
                  </span>
                  <div>
                    <h3>One trip. A more informed choice.</h3>
                    <p>
                      Compare drive time, weather exposure, and load-aware risk
                      side by side.
                    </p>
                  </div>
                  <span className="empty-badge">3 route options</span>
                </div>
              )}
            </section>
            {plan && route && (
              <section
                className="route-detail"
                aria-label="Selected route details"
              >
                <div className="detail-header">
                  <div>
                    <span className="eyebrow">A CLOSER LOOK</span>
                    <h2>
                      {route.name}
                      {route.id === plan.recommended_id && (
                        <span className="recommended">
                          <Sparkles size={13} />
                          Recommended
                        </span>
                      )}
                    </h2>
                  </div>
                  <div
                    className="detail-tabs"
                    role="group"
                    aria-label="Route detail view"
                  >
                    <button
                      type="button"
                      aria-pressed={tab === "overview"}
                      className={tab === "overview" ? "active" : ""}
                      onClick={() => setTab("overview")}
                    >
                      Overview
                    </button>
                    <button
                      type="button"
                      aria-pressed={tab === "checkpoints"}
                      className={tab === "checkpoints" ? "active" : ""}
                      onClick={() => setTab("checkpoints")}
                    >
                      Checkpoints <span>{route.checkpoints.length}</span>
                    </button>
                  </div>
                </div>
                {tab === "overview" ? (
                  <>
                    <div className="recommendation-note">
                      <ShieldCheck size={20} />
                      <p>
                        {route.id === plan.recommended_id
                          ? "The strongest choice among eligible routes, ranked by Severe miles, High miles, average risk, then drive time."
                          : route.summary.eligible
                            ? "An eligible alternative. Compare weather exposure and travel time with the recommended route."
                            : "This route contains No Travel conditions or unavailable forecasts and cannot be recommended."}
                      </p>
                    </div>
                    <div className="exposure-grid">
                      {(
                        ["Severe", "High", "No Travel", "Unknown"] as Level[]
                      ).map((level) => (
                        <div key={level}>
                          <span className="exposure-title">
                            <span style={{ background: COLORS[level] }} />
                            {level === "Unknown" ? "Unassessed" : level} miles
                          </span>
                          <strong>
                            {amount(route.summary.risk_miles[level], 1)}
                            <small> mi</small>
                          </strong>
                        </div>
                      ))}
                    </div>
                    <div className="route-facts">
                      <span>
                        <Clock3 size={14} />
                        Arrival {dateTime(route.arrival)}
                      </span>
                      <span>
                        <Weight size={14} />
                        {plan.load_lb.toLocaleString()} lb
                      </span>
                      <span>
                        <MapPinned size={14} />
                        {plan.spacing_miles} mi sampling
                      </span>
                      <span>
                        Average risk {amount(route.summary.average_risk, 2)} / 4
                      </span>
                    </div>
                    {cp && (
                      <div className="checkpoint-preview">
                        <div className="checkpoint-preview-heading">
                          <div>
                            <span className="eyebrow">
                              {focused
                                ? "SELECTED CHECKPOINT"
                                : "DEPARTURE CHECKPOINT"}
                            </span>
                            <h3>
                              Mile {amount(cp.mile)} <span>·</span>{" "}
                              {dateTime(cp.eta)}
                            </h3>
                          </div>
                          <RiskBadge level={cp.risk.level} />
                        </div>
                        <WeatherMetrics checkpoint={cp} />
                        <p className="checkpoint-driver">
                          {cp.risk.drivers.join(" + ")}
                          <span>
                            Hourly forecast ending{" "}
                            {time(cp.weather.forecast_time)}
                          </span>
                        </p>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setTab("checkpoints")}
                        >
                          Explore every checkpoint <ChevronRight size={14} />
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="checkpoint-list">
                    <div className="checkpoint-list-heading">
                      <span>Location / ETA</span>
                      <span>Wind · Rain · Snow</span>
                      <span>Risk</span>
                    </div>
                    {route.checkpoints.map((p, i) => (
                      <button
                        type="button"
                        key={p.id}
                        className={`checkpoint-row ${focused?.id === p.id ? "focused" : ""}`}
                        onClick={() => setFocused(p)}
                        aria-pressed={focused?.id === p.id}
                      >
                        <span className="checkpoint-location">
                          <span className="checkpoint-number">
                            {i === 0
                              ? "A"
                              : i === route.checkpoints.length - 1
                                ? "B"
                                : i}
                          </span>
                          <span>
                            <strong>Mile {amount(p.mile)}</strong>
                            <small>{dateTime(p.eta)}</small>
                          </span>
                        </span>
                        <span className="checkpoint-conditions">
                          {amount(p.weather.wind_mph)} mph <span>·</span>{" "}
                          {amount(p.weather.rain_in, 2)} in/hr <span>·</span>{" "}
                          {amount(p.weather.snow_in, 2)} in/hr
                        </span>
                        <RiskBadge level={p.risk.level} />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
        <footer className="app-footer">
          <span>
            <Navigation size={14} />A little foresight. A better journey.
          </span>
          <p>
            Weather guidance, not a guarantee. Verify truck restrictions and
            road conditions.
          </p>
          <button type="button" onClick={() => method.current?.showModal()}>
            Data & methodology <Info size={13} />
          </button>
        </footer>
      </main>
      <Methodology dialog={method} />
    </>
  );
}

function WeatherMetrics({ checkpoint: p }: { checkpoint: Checkpoint }) {
  return (
    <div className="weather-metrics">
      <div>
        <Wind size={18} />
        <strong>
          {amount(p.weather.wind_mph)}
          <small> mph</small>
        </strong>
        <span>Wind</span>
      </div>
      <div>
        <CloudRain size={18} />
        <strong>
          {amount(p.weather.rain_in, 2)}
          <small> in/hr</small>
        </strong>
        <span>Rain + showers</span>
      </div>
      <div>
        <Snowflake size={18} />
        <strong>
          {amount(p.weather.snow_in, 2)}
          <small> in/hr</small>
        </strong>
        <span>Snow</span>
      </div>
      <div>
        <CloudSun size={18} />
        <strong>
          {amount(p.weather.temperature_f)}
          <small> °F</small>
        </strong>
        <span>Temperature</span>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
