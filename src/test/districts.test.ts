import { expect, it } from "vitest";
import { districts } from "../../supabase/functions/_shared/districts";

it("resolves every district name to a unique box with the expected centre", () => {
  expect(new Set(districts.map(d => d.name)).size).toBe(districts.length);
  for (const { lat, lon, bbox: [west, south, east, north] } of districts) {
    expect((west + east) / 2).toBeCloseTo(lon, 4);
    expect((south + north) / 2).toBeCloseTo(lat, 4);
    expect(east - west).toBeCloseTo(0.4, 4);
    expect(north - south).toBeCloseTo(0.4, 4);
  }
});
