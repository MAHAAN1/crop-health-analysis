import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { dateError, windows } from "../../supabase/functions/_shared/dates";
import { analysis, report, summarize, type AnalysisResult } from "@/lib/analysis";
import ResultsPanel from "@/components/ResultsPanel";

const observation = {
  district: "Hyderabad", pre_date: "2025-01-01", post_date: "2025-02-01",
  ndvi_pre: 0.61, ndvi_post: 0.42, ndvi_change: -0.19,
};

it("does not render a partial response as a successful comparison", () => {
  const partial = { ...observation, ndvi_post: null };
  expect(analysis.safeParse(partial).success).toBe(false);
  render(<ResultsPanel result={partial as unknown as AnalysisResult} loading={false} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Incomplete");
  expect(screen.queryByRole("button")).toBeNull();
});

it("reports the actual measurement periods, change and limitations", () => {
  const text = report({ ...observation, periods: windows(observation.pre_date, observation.post_date) });
  expect(text).toContain("2024-12-25 – 2025-01-08");
  expect(text).toContain("Moderate decline");
  expect(text).toContain("31.1%");
  expect(text).toContain("Check conditions in the field");
});

it("avoids misleading relative percentages for nonpositive baselines", () => {
  expect(summarize({ ...observation, ndvi_pre: 0 }).drop).toContain("Unavailable");
});

it.each([["2025-02-29","2025-03-01"], ["2024-04-01","2024-04-01"], ["2024-04-01","2024-02-01"],
  ["2024-04-01","9999-01-01"]])("rejects invalid or unordered dates %s and %s", (a,b) => {
  expect(dateError(a,b)).toBeTruthy();
});

it("keeps imagery windows disjoint even on adjacent dates", () => {
  const [a,b] = windows("2024-02-29","2024-03-01");
  expect(a.last).toBe("2024-02-29");
  expect(b.from).toBe("2024-03-01");
  expect(a.to).toBe(b.from);
});
