import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { STATES } from '../_shared/districts.ts';
import { authenticated } from '../_shared/auth.ts';
import { DAY, validDate, windows, modisDate, modisObservations, nearestDistinct, metrics, type Observation } from '../_shared/analysis.ts';

import { createSentinelClient, ProviderFailure } from '../_shared/sentinel.ts';
import { compareRadar } from '../_shared/radar.ts';
import { compareField } from '../_shared/compareField.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const Schema = z.object({ district: z.string().min(1).max(100), pre_date: z.string(), post_date: z.string() }).strict();
const {sentinelToken,sentinelMean}=createSentinelClient(key=>Deno.env.get(key));
async function modis(lat: number, lon: number, date: string, today: string) {
  const start = new Date(Math.max(Date.parse('2000-02-18'), Date.parse(date) - 32*DAY)).toISOString().slice(0,10);
  const end = new Date(Math.min(Date.parse(today), Date.parse(date) + 32*DAY)).toISOString().slice(0,10);
  const params = new URLSearchParams({ latitude: String(lat), longitude: String(lon), band: '250m_16_days_NDVI', startDate: modisDate(start), endDate: modisDate(end), kmAboveBelow: '2', kmLeftRight: '2' });
  const response = await fetch(`https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset?${params}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new ProviderFailure(`NASA MODIS unavailable (HTTP ${response.status}). Try again later or choose other dates.`);
  const data = await response.json();
  if (!Array.isArray(data.subset)) throw new ProviderFailure('NASA MODIS returned no usable subset. Try other dates.');
  return { observations: modisObservations(data.subset, today), width: Number(data.ncols)*Number(data.cellsize)/1000, height: Number(data.nrows)*Number(data.cellsize)/1000 };
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST.' },405);
  if (!await authenticated(req)) return json({ error: 'Sign in with Google to compare satellite observations.' },401);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Send a valid comparison request.' },400); }
  if (body?.scope==='radar') {
    const result=await compareRadar(body,{sentinelToken});
    return json(result.data,result.status);
  }
  if (body?.scope==='field') {
    const result=await compareField(body,{sentinelToken,sentinelMean});
    return json(result.data,result.status);
  }
  const parsed = Schema.safeParse(body);
  if (!parsed.success) return json({ error: 'Choose a supported district and two valid dates. Do not send coordinates.' },400);
  const { district, pre_date, post_date } = parsed.data;
  const centre = STATES.flatMap(s => s.regions.flatMap(r => r.districts)).find(d => d.name === district);
  const today = new Date().toISOString().slice(0,10);
  if (!centre) return json({ error: 'Unknown district. Select a supported AP or Telangana centre.' },400);
  if (!validDate(pre_date,today) || !validDate(post_date,today) || pre_date >= post_date) return json({ error: 'Dates must be real, from 18 February 2000 through today, with the first before the second.' },400);
  const [first,second] = windows(pre_date,post_date,today);
  let before: Observation, after: Observation, provider = 'Copernicus Data Space · Sentinel-2 L2A', fallback_reason: string | null = null;
  let footprint = 'Centre ±0.2° bounding box (not a district boundary); ~100 m sampling. SCL cloud / shadow / snow filtering.';
  try {
    const token = await sentinelToken();
    [before,after] = await Promise.all([sentinelMean(token,centre.bbox,first),sentinelMean(token,centre.bbox,second)]);
  } catch (error) {
    fallback_reason = error instanceof ProviderFailure ? error.safeReason : 'Copernicus Data Space request could not complete.';
    try {
      const [a,b] = await Promise.all([modis(centre.lat,centre.lon,pre_date,today),modis(centre.lat,centre.lon,post_date,today)]);
      const pair = nearestDistinct(a.observations,b.observations,pre_date,post_date);
      if (!pair) return json({ error: 'No distinct usable MODIS 16-day composites near both dates (±32 days). Try dates farther apart or older dates.', sentinel_status: fallback_reason },422);
      [before,after] = pair;
      provider = 'NASA ORNL DAAC · MODIS MOD13Q1';
      footprint = `Centre sample requested ±2 km; returned ${a.width.toFixed(2)} × ${a.height.toFixed(2)} km, nominal 250 m pixels. NDVI fill values excluded; not a cropland-only or quality-screened district estimate.`;
    } catch (error) {
      return json({ error: error instanceof ProviderFailure ? error.safeReason : 'NASA MODIS request could not complete. Try again or choose other dates.', sentinel_status: fallback_reason },503);
    }
  }
  return json({ district, pre_date, post_date, provider, fallback_reason, footprint, before, after, ...metrics(before.mean,after.mean) });
});
