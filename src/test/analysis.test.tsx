import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { validDate, windows, metrics, modisObservations, nearestDistinct } from "../../supabase/functions/_shared/analysis";
import { analysis, type AnalysisResult } from "@/lib/analysis";
import { reportText, observationCsv } from "@/lib/report";
import ResultsPanel from "@/components/ResultsPanel";

const today = "2025-05-01";
const before = { mean: 0.61, from: "2025-01-01", to: "2025-01-16", actual_date: "2025-01-01", valid_pixels: 8 };
const after = { mean: 0.42, from: "2025-02-02", to: "2025-02-17", actual_date: "2025-02-02", valid_pixels: 10 };
const sample = {
  district: "Hyderabad", pre_date: "2025-01-01", post_date: "2025-02-01",
  before, after, provider: "NASA MODIS", footprint: "Sample", fallback_reason: "Clouds",
  ...metrics(before.mean, after.mean),
};

it("does not render a partial response as a successful comparison", () => {
  const partial = { ...sample, after: null };
  expect(analysis.safeParse(partial).success).toBe(false);
  render(<ResultsPanel result={partial as unknown as AnalysisResult} loading={false} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Incomplete");
  expect(screen.queryByRole("button")).toBeNull();
});
it("reports actual periods, provider, change and limitations", () => {
  const text = reportText(sample);
  for (const label of ["NASA MODIS", "2025-02-02", "Moderate decline", "31.1%", "Validate in the field"]) expect(text).toContain(label);
});
it("omits relative change for low baselines", () => {
  expect(metrics(0, -.3).relative_drop_percent).toBeNull();
});
it.each(["2025-02-29", "1999-01-01", "2025-05-02", ""])("rejects invalid dates %s", date => {
  expect(validDate(date,today)).toBe(false);
});
it("keeps adjacent imagery windows disjoint", () => {
  const [a,b] = windows("2024-02-29","2024-03-01",today);
  expect(a.to).toBe(b.from);
  expect(b.from.slice(0,10)).toBe("2024-03-01");
});
it("filters fill pixels and never pairs the same observation twice", () => {
  const obs = modisObservations([{calendar_date:"2025-01-01",modis_date:"A2025001",data:[-3000,5000,7000]}],today);
  expect(obs[0].mean).toBeCloseTo(.6);
  expect(nearestDistinct(obs,obs,sample.pre_date,sample.post_date)).toBeNull();
});

it("exports both measurements with observation dates, source and sample counts", () => {
  const rows = observationCsv(sample).split("\r\n");
  expect(rows).toHaveLength(3);
  expect(rows[1]).toContain('"NASA MODIS","before"');
  expect(rows[2]).toContain('"2025-02-02","2025-02-17","0.4200","10"');
});
