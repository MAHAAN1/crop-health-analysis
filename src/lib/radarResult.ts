import {z} from 'zod';
const observation=z.object({date:z.iso.date(),vv_db:z.number().finite(),vh_db:z.number().finite(),valid_pixels:z.number().int().min(9),coverage:z.number().int().min(90).max(100)});
export const radarResult=z.object({
  scope:z.literal('radar'),provider:z.literal('Copernicus Data Space · Sentinel-1 GRD'),
  points:z.array(z.tuple([z.number(),z.number()])).min(3).max(40),
  area_ha:z.number().min(.25).max(2000),pre_date:z.iso.date(),post_date:z.iso.date(),disaster_date:z.iso.date(),
  platform:z.string().regex(/^S1[A-D]$/),direction:z.enum(['ASCENDING','DESCENDING']),
  before_scene:z.string().min(1).max(150),after_scene:z.string().min(1).max(150),
  before:observation,after:observation,vv_change_db:z.number().finite(),vh_change_db:z.number().finite(),
}).refine(r=>r.before.date<r.disaster_date&&r.disaster_date<r.after.date&&
  Math.abs(r.vv_change_db-(r.after.vv_db-r.before.vv_db))<1e-8&&Math.abs(r.vh_change_db-(r.after.vh_db-r.before.vh_db))<1e-8);
export type RadarResult=z.infer<typeof radarResult>;
