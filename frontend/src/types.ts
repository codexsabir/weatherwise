import type * as GeoJSON from "geojson";
export type Coordinate = [number, number];
export type Level =
  "Low" | "Moderate" | "High" | "Severe" | "No Travel" | "Unknown";
export type Risk = { level: Level; score: number | null; drivers: string[] };
export type Weather = {
  wind_mph: number | null;
  rain_in: number | null;
  snow_in: number | null;
  temperature_f: number | null;
  forecast_time: string;
};
export type Place = {
  name: string;
  label: string;
  coordinate: Coordinate;
  id?: string;
};
export type Checkpoint = {
  id: string;
  coordinate: Coordinate;
  mile: number;
  elapsed_seconds: number;
  eta: string;
  weather: Weather;
  risk: Risk;
};
export type Route = {
  id: string;
  name: string;
  via: Coordinate | null;
  distance_miles: number;
  duration_seconds: number;
  arrival: string;
  geometry: GeoJSON.LineString;
  checkpoints: Checkpoint[];
  segments: GeoJSON.Feature<GeoJSON.LineString>[];
  summary: {
    risk_miles: Record<Level, number>;
    average_risk: number | null;
    max_risk: Level;
    eligible: boolean;
  };
};
export type Plan = {
  origin: Place;
  destination: Place;
  departure: string;
  load_lb: number;
  spacing_miles: number;
  routes: Route[];
  recommended_id: string | null;
  heatmap: { coordinate: Coordinate; hours: (Weather & { risk: Risk })[] }[];
  forecast_times: string[];
  warnings: string[];
  generated_at: string;
};
export type Layer = "risk" | "wind" | "rain" | "snow";
export const LEVELS: Level[] = [
  "Low",
  "Moderate",
  "High",
  "Severe",
  "No Travel",
  "Unknown",
];
export const COLORS: Record<Level, string> = {
  Low: "#1d7055",
  Moderate: "#876008",
  High: "#a34f0d",
  Severe: "#c24143",
  "No Travel": "#8f255b",
  Unknown: "#627087",
};
export const formatDuration = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
};
export const time = (value: string) =>
  new Date(value).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
export const dateTime = (value: string) =>
  new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export const amount = (value: number | null, digits = 0) =>
  value === null ? "—" : value.toFixed(digits);
