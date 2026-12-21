import { z } from "zod";

const ndvi = z.number().min(-1).max(1);
const period = z.object({ from: z.iso.date(), last: z.iso.date() });
export const analysis = z.object({
  district: z.string().min(1),
  pre_date: z.iso.date(),
  post_date: z.iso.date(),
  ndvi_pre: ndvi,
  ndvi_post: ndvi,
  ndvi_change: z.number().min(-2).max(2),
  periods: z.array(period).length(2).optional(),
});

export type AnalysisResult = z.infer<typeof analysis>;

export function summarize(result: AnalysisResult) {
  const { ndvi_pre: before, ndvi_change: change } = result;
  const label = change <= -0.3 ? "Large decline" : change <= -0.1 ? "Moderate decline"
    : change < 0 ? "Small decline" : change > 0 ? "Increase" : "No change";
  const drop = before <= 0.05 ? "Unavailable for low baseline" : Math.max(0, -100 * change / before).toFixed(1) + "%";
  const dates = result.periods?.map(p => p.from + " – " + p.last) ?? [result.pre_date, result.post_date];
  return { label, drop, dates, delta: (change > 0 ? "+" : "") + change.toFixed(4) };
}

export const interpretation = "NDVI measures vegetation greenness. Harvest, rainfall and cloud cover can affect the result. Check conditions in the field before estimating crop loss.";

export function report(result: AnalysisResult) {
  const { label, drop, dates, delta } = summarize(result);
  return [
    "CropScope | Vegetation comparison",
    result.district + " | 0.4° × 0.4° sample around the district centre",
    "Requested dates: " + result.pre_date + " and " + result.post_date,
    "Before (" + dates[0] + "): " + result.ndvi_pre.toFixed(4),
    "After (" + dates[1] + "): " + result.ndvi_post.toFixed(4),
    "NDVI change: " + delta + " (" + label + ")",
    "Relative NDVI decline: " + drop,
    "", interpretation, "Source: Copernicus Sentinel-2 L2A via Sentinel Hub",
  ].join("\n");
}
