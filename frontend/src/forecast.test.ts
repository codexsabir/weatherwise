import { describe, it, expect } from "vitest";
import { heatmapFeatures } from "./forecast";
import { formatDuration, type Plan } from "./types";
const plan = (changes: object = {}) =>
  ({
    heatmap: [
      {
        coordinate: [-87, 42],
        hours: Array.from({ length: 49 }, (_, i) => ({
          wind_mph: i === 48 ? 110 : 27.5,
          rain_in: 0.5,
          snow_in: 1.5,
          risk: { score: 2 },
          ...changes,
        })),
      },
    ],
  }) as unknown as Plan;
describe("forecast visualization", () => {
  it("uses the selected hour and clamps extreme weather", () => {
    expect(heatmapFeatures(plan(), 0, "wind")[0].properties?.intensity).toBe(
      0.5,
    );
    expect(heatmapFeatures(plan(), 48, "wind")[0].properties?.intensity).toBe(
      1,
    );
  });
  it("omits unavailable data rather than making it look safe", () => {
    expect(heatmapFeatures(plan({ wind_mph: null }), 0, "wind")).toEqual([]);
    expect(heatmapFeatures(plan({ risk: { score: null } }), 0, "risk")).toEqual(
      [],
    );
  });
  it("keeps valid precipitation zeroes and selects the appropriate metric", () => {
    expect(
      heatmapFeatures(plan({ rain_in: 0 }), 0, "rain")[0].properties?.intensity,
    ).toBe(0);
    expect(heatmapFeatures(plan(), 0, "snow")[0].properties?.intensity).toBe(
      0.5,
    );
  });
  it("does not access hours outside the forecast horizon", () => {
    expect(heatmapFeatures(plan(), 49, "risk")).toEqual([]);
    expect(heatmapFeatures(null, 0, "risk")).toEqual([]);
  });
  it("rounds duration across hour boundaries", () => {
    expect(formatDuration(3599)).toBe("1h 00m");
  });
});
