import { z } from 'zod';
import { analysis } from './analysis';
import { CROPS, DISASTERS, STAGES } from '../../supabase/functions/_shared/field';
export const fieldResult=analysis.safeExtend({
  scope:z.literal('field'), provider:z.literal('Copernicus Data Space · Sentinel-2 L2A'), fallback_reason:z.null(),
  points:z.array(z.tuple([z.number(),z.number()])).min(3).max(40),
  area_ha:z.number().min(.25).max(2000),before_coverage:z.number().int().min(0).max(100),after_coverage:z.number().int().min(0).max(100),
  disaster_date:z.iso.date(), crop:z.enum(CROPS), disaster:z.enum(DISASTERS),stage:z.enum(STAGES)
}).refine(r=>r.before.to<r.disaster_date && r.disaster_date<r.after.from && r.before_coverage>=50&&r.after_coverage>=50);
export type FieldResult=z.infer<typeof fieldResult>;
