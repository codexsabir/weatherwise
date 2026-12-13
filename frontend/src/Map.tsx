import { useEffect, useRef, useState } from "react";
import maplibregl, {
  type GeoJSONSource,
  type Map as MapInstance,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type * as GeoJSON from "geojson";
import {
  COLORS,
  type Checkpoint,
  type Layer,
  type Plan,
  type Route,
} from "./types";
import { heatmapFeatures } from "./forecast";

type Props = {
  plan: Plan | null;
  selected: string | null;
  hour: number;
  layer: Layer;
  showHeat: boolean;
  focused: Checkpoint | null;
  onRoute: (id: string) => void;
  onCheckpoint: (cp: Checkpoint) => void;
  fitSignal: number;
};
const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features,
});
const riskColor: maplibregl.ExpressionSpecification = [
  "match",
  ["get", "risk"],
  "Low",
  COLORS.Low,
  "Moderate",
  COLORS.Moderate,
  "High",
  COLORS.High,
  "Severe",
  COLORS.Severe,
  "No Travel",
  COLORS["No Travel"],
  "Unknown",
  COLORS.Unknown,
  "#778399",
];

export default function Map({
  plan,
  selected,
  hour,
  layer,
  showHeat,
  focused,
  onRoute,
  onCheckpoint,
  fitSignal,
}: Props) {
  const container = useRef<HTMLDivElement>(null),
    map = useRef<MapInstance | null>(null);
  const callbacks = useRef({ onRoute, onCheckpoint, plan });
  callbacks.current = { onRoute, onCheckpoint, plan };
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  const markers = useRef<maplibregl.Marker[]>([]);
  const popup = useRef<maplibregl.Popup | null>(null);
  useEffect(() => {
    if (!container.current) return;
    try {
      const m = new maplibregl.Map({
        container: container.current,
        center: [-85.4, 42.0],
        zoom: 5.5,
        minZoom: 2,
        maxZoom: 14,
        attributionControl: { compact: true },
        style: {
          version: 8,
          sources: {
            basemap: {
              type: "raster",
              tiles: [
                "https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
                "https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
              ],
              tileSize: 256,
              attribution:
                '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>',
            },
          },
          layers: [
            {
              id: "basemap",
              type: "raster",
              source: "basemap",
              paint: { "raster-saturation": -0.5, "raster-opacity": 0.92 },
            },
          ],
        },
      });
      map.current = m;
      m.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "bottom-right",
      );
      m.on("load", () => {
        for (const name of [
          "routes",
          "selected",
          "segments",
          "checkpoints",
          "heat",
        ])
          m.addSource(name, { type: "geojson", data: fc([]) });
        m.addLayer({
          id: "weather-heat",
          type: "heatmap",
          source: "heat",
          maxzoom: 14,
          paint: {
            "heatmap-weight": ["get", "intensity"],
            "heatmap-intensity": 1.4,
            "heatmap-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              3,
              24,
              7,
              60,
              11,
              110,
            ],
            "heatmap-opacity": 0.55,
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0,
              "rgba(85,167,235,0)",
              0.15,
              "rgba(81,175,230,.30)",
              0.35,
              "#52bdd5",
              0.55,
              "#ebd75c",
              0.75,
              "#eb954b",
              1,
              "#cf4967",
            ],
          },
        });
        m.addLayer({
          id: "route-border",
          type: "line",
          source: "routes",
          paint: { "line-color": "#fff", "line-width": 8, "line-opacity": 0.9 },
          layout: { "line-join": "round", "line-cap": "round" },
        });
        m.addLayer({
          id: "route-alternatives",
          type: "line",
          source: "routes",
          paint: {
            "line-color": "#8995b2",
            "line-width": 4,
            "line-opacity": 0.85,
          },
          layout: { "line-join": "round", "line-cap": "round" },
        });
        m.addLayer({
          id: "selected-border",
          type: "line",
          source: "selected",
          paint: { "line-color": "#fff", "line-width": 10 },
          layout: { "line-join": "round", "line-cap": "round" },
        });
        m.addLayer({
          id: "selected-route",
          type: "line",
          source: "selected",
          paint: { "line-color": "#3275db", "line-width": 5 },
          layout: { "line-join": "round", "line-cap": "round" },
        });
        m.addLayer({
          id: "risk-segments",
          type: "line",
          source: "segments",
          filter: ["!=", ["get", "risk"], "Low"],
          paint: { "line-color": riskColor, "line-width": 5 },
          layout: { "line-join": "round", "line-cap": "round" },
        });
        m.addLayer({
          id: "checkpoint-dots",
          type: "circle",
          source: "checkpoints",
          paint: {
            "circle-color": riskColor,
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              4,
              3,
              8,
              5,
              12,
              7,
            ],
            "circle-stroke-color": "#fff",
            "circle-stroke-width": 2,
          },
        });
        m.addLayer({
          id: "route-hit",
          type: "line",
          source: "routes",
          paint: { "line-color": "#000", "line-width": 20, "line-opacity": 0 },
        });
        m.addLayer({
          id: "checkpoint-hit",
          type: "circle",
          source: "checkpoints",
          paint: { "circle-radius": 14, "circle-opacity": 0 },
        });
        m.on("click", "route-hit", (e) => {
          const id = e.features?.[0]?.properties?.id;
          if (id) callbacks.current.onRoute(id);
        });
        m.on("click", "checkpoint-hit", (e) => {
          const id = e.features?.[0]?.properties?.id;
          const cp = callbacks.current.plan?.routes
            .flatMap((r) => r.checkpoints)
            .find((c) => c.id === id);
          if (cp) callbacks.current.onCheckpoint(cp);
        });
        for (const name of ["route-hit", "checkpoint-hit"]) {
          m.on(
            "mouseenter",
            name,
            () => (m.getCanvas().style.cursor = "pointer"),
          );
          m.on("mouseleave", name, () => (m.getCanvas().style.cursor = ""));
        }
        setReady(true);
      });
      const resize = new ResizeObserver(() => m.resize());
      resize.observe(container.current);
      return () => {
        resize.disconnect();
        markers.current.forEach((v) => v.remove());
        m.remove();
        map.current = null;
      };
    } catch {
      setError(
        "The interactive map needs WebGL. All route and checkpoint details remain available below.",
      );
    }
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("routes") as GeoJSONSource).setData(
      fc(
        plan?.routes.map((r) => ({
          type: "Feature",
          geometry: r.geometry,
          properties: { id: r.id },
        })) || [],
      ),
    );
    markers.current.forEach((v) => v.remove());
    markers.current = [];
    if (plan) {
      for (const [p, text] of [
        [plan.origin, "A"],
        [plan.destination, "B"],
      ] as const) {
        const el = document.createElement("div");
        el.className = "endpoint-marker";
        el.textContent = text;
        el.setAttribute("aria-label", p.label);
        markers.current.push(
          new maplibregl.Marker({ element: el })
            .setLngLat(p.coordinate)
            .addTo(m),
        );
      }
      const bounds = new maplibregl.LngLatBounds();
      plan.routes.forEach((r) =>
        r.geometry.coordinates.forEach((c) =>
          bounds.extend(c as [number, number]),
        ),
      );
      m.fitBounds(bounds, {
        padding: 75,
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 700,
        maxZoom: 10,
      });
    }
  }, [plan, ready, fitSignal]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const route: Route | undefined = plan?.routes.find(
      (r) => r.id === selected,
    );
    (m.getSource("selected") as GeoJSONSource).setData(
      fc(
        route
          ? [{ type: "Feature", geometry: route.geometry, properties: {} }]
          : [],
      ),
    );
    (m.getSource("segments") as GeoJSONSource).setData(
      fc(route?.segments || []),
    );
    (m.getSource("checkpoints") as GeoJSONSource).setData(
      fc(
        route?.checkpoints.map((c) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: c.coordinate },
          properties: { id: c.id, risk: c.risk.level },
        })) || [],
      ),
    );
  }, [plan, selected, ready]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const features = heatmapFeatures(plan, hour, layer);
    (m.getSource("heat") as GeoJSONSource).setData(fc(features));
    m.setLayoutProperty(
      "weather-heat",
      "visibility",
      showHeat ? "visible" : "none",
    );
  }, [plan, hour, layer, showHeat, ready]);
  useEffect(() => {
    const m = map.current;
    popup.current?.remove();
    popup.current = null;
    if (!m || !focused) return;
    m.easeTo({
      center: focused.coordinate,
      zoom: Math.max(m.getZoom(), 8),
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 450,
    });
    const el = document.createElement("div");
    el.className = "checkpoint-popup";
    const heading = document.createElement("strong");
    heading.textContent = `Mile ${focused.mile.toFixed(0)} · ${focused.risk.level}`;
    el.append(heading);
    const eta = document.createElement("p");
    eta.textContent = `ETA ${new Date(focused.eta).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
    el.append(eta);
    const conditions = document.createElement("p");
    conditions.textContent = `Wind ${focused.weather.wind_mph?.toFixed(0) ?? "Unavailable"} mph · Rain ${focused.weather.rain_in?.toFixed(2) ?? "—"} in/hr · Snow ${focused.weather.snow_in?.toFixed(2) ?? "—"} in/hr`;
    el.append(conditions);
    popup.current = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 14,
      maxWidth: "250px",
    })
      .setLngLat(focused.coordinate)
      .setDOMContent(el)
      .addTo(m);
    return () => {
      popup.current?.remove();
    };
  }, [focused, ready]);
  return (
    <>
      <div
        ref={container}
        className="map-canvas"
        role="region"
        aria-label="Interactive route map. Use the route cards and checkpoint list for keyboard-accessible details."
      />
      {error && (
        <div className="map-error" role="alert">
          {error}
        </div>
      )}
    </>
  );
}
