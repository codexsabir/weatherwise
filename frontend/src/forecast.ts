import type * as GeoJSON from "geojson";
import type { Layer, Plan } from "./types";

export function heatmapFeatures(
  plan: Plan | null,
  hour: number,
  layer: Layer,
): GeoJSON.Feature[] {
  if (!plan || hour < 0 || hour > 48) return [];
  return plan.heatmap.flatMap((p) => {
    const w = p.hours[hour];
    if (!w) return [];
    const metric =
      layer === "risk"
        ? w.risk.score
        : layer === "wind"
          ? w.wind_mph
          : layer === "rain"
            ? w.rain_in
            : w.snow_in;
    // Missing forecasts are omitted, never painted as low-risk weather.
    if (metric === null || !Number.isFinite(metric)) return [];
    const normalized =
      layer === "risk"
        ? (metric + 1) / 5
        : layer === "wind"
          ? metric / 55
          : layer === "rain"
            ? metric
            : metric / 3;
    return [
      {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: p.coordinate },
        properties: { intensity: Math.min(1, Math.max(0, normalized)) },
      },
    ];
  });
}
