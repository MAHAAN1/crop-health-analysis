import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { STATES } from '../_shared/districts.ts';
import { authenticated } from '../_shared/auth.ts';
import { DAY, validDate, windows, modisDate, modisObservations, nearestDistinct, metrics, type Period, type Observation } from '../_shared/analysis.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const Schema = z.object({ district: z.string().min(1).max(100), pre_date: z.string(), post_date: z.string() }).strict();
let cachedToken: { value: string; expires: number } | null = null;
class ProviderFailure extends Error { constructor(public safeReason: string) { super(safeReason); } }
async function sentinelToken() {
  if (cachedToken && cachedToken.expires > Date.now() + 60000) return cachedToken.value;
  const id = Deno.env.get('CDSE_CLIENT_ID'), secret = Deno.env.get('CDSE_CLIENT_SECRET');
  if (!id || !secret) throw new ProviderFailure('Copernicus Data Space OAuth is not configured.');
  const response = await fetch('https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }), signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new ProviderFailure(`Copernicus Data Space authentication unavailable (HTTP ${response.status}).`);
  const data = await response.json();
  if (typeof data.access_token !== 'string' || !data.access_token) throw new ProviderFailure('Copernicus Data Space returned no access token.');
  const expiresIn = Number(data.expires_in);
  cachedToken = Number.isFinite(expiresIn) && expiresIn > 0
    ? { value: data.access_token, expires: Date.now() + expiresIn * 1000 } : null;
  return data.access_token;
}
const evalscript = `//VERSION=3
function setup() { return { input: [{ bands: ["B04","B08","SCL","dataMask"] }], output: [{ id:"ndvi",bands:1,sampleType:"FLOAT32" },{ id:"dataMask",bands:1 }] }; }
function evaluatePixel(s) {
  const sum = s.B08 + s.B04;
  const valid = s.dataMask === 1 && [4,5,6,7].indexOf(s.SCL) !== -1 && sum > 0;
  return { ndvi:[valid ? (s.B08-s.B04)/sum : 0], dataMask:[valid ? 1 : 0] };
}`;
async function sentinelMean(token: string, bbox: number[], period: Period): Promise<Observation> {
  const response = await fetch('https://sh.dataspace.copernicus.eu/statistics/v1', {
    method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000),
    body: JSON.stringify({ input: { bounds: { bbox, properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/4326' } },
      data: [{ type: 'sentinel-2-l2a', dataFilter: { timeRange: period, maxCloudCoverage: 40, mosaickingOrder: 'leastCC' } }] },
      aggregation: { timeRange: period, aggregationInterval: { of: `P${(Date.parse(period.to)-Date.parse(period.from))/DAY}D` }, evalscript, resx: 0.0009, resy: 0.0009 }, calculations: { ndvi: {} } }),
  });
  if (!response.ok) {
    if (response.status === 401) cachedToken = null;
    throw new ProviderFailure(`Copernicus Data Space statistics unavailable (HTTP ${response.status}).`);
  }
  const data = await response.json();
  let sum = 0, count = 0;
  for (const interval of data.data ?? []) {
    const s = interval?.outputs?.ndvi?.bands?.B0?.stats;
    const valid = Number(s?.sampleCount) - Number(s?.noDataCount ?? 0);
    if (Number.isFinite(s?.mean) && s.mean >= -1 && s.mean <= 1 && valid > 0) { sum += s.mean * valid; count += valid; }
  }
  if (!count) throw new ProviderFailure('Copernicus Data Space found no usable cloud-filtered pixels.');
  return { ...period, to: new Date(Date.parse(period.to) - DAY).toISOString().slice(0,10), from: period.from.slice(0,10), mean: sum / count, valid_pixels: count, actual_date: null };
}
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
  let parsed;
  try { parsed = Schema.safeParse(await req.json()); } catch { return json({ error: 'Send a valid comparison request.' },400); }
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
