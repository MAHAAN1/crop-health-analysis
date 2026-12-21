import { z } from "zod";
const observation = z.object({
  mean: z.number().min(-1).max(1),
  from: z.iso.date(), to: z.iso.date(),
  actual_date: z.iso.date().nullable(), valid_pixels: z.number().int().positive(),
});
export const analysis = z.object({
  district: z.string().min(1), pre_date: z.iso.date(), post_date: z.iso.date(),
  provider: z.string().min(1), footprint: z.string(), fallback_reason: z.string().nullable(),
  before: observation, after: observation,
  ndvi_change: z.number().min(-2).max(2), relative_drop_percent: z.number().min(0).max(100).nullable(),
  classification: z.string(), color: z.string(),
}).refine(r => r.before.from <= r.before.to && r.before.to < r.after.from && r.after.from <= r.after.to
  && Math.abs(r.ndvi_change - (r.after.mean - r.before.mean)) < 0.0001);

export type { AnalysisResult } from "../../supabase/functions/_shared/analysis";
