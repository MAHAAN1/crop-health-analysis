import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { authenticated } from '../_shared/auth.ts';
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const schema = z.object({ lat: z.number().min(12).max(21), lon: z.number().min(76).max(85) }).strict();
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST.' },405);
  if (!await authenticated(req)) return json({ error: 'Sign in before using your location.' },401);
  let body;
  try { body = schema.safeParse(await req.json()); } catch { return json({ error: 'Location is invalid. Select a district manually.' },400); }
  if (!body.success) return json({ error: 'Location is outside supported coverage. Select a district manually.' },400);
  const key = Deno.env.get('GOOGLE_MAPS_API_KEY'), auth = Deno.env.get('LOVABLE_API_KEY');
  if (!key || !auth) return json({ error: 'Google Maps connection is unavailable. Select a district manually.' },503);
  // Round again server-side; never log, persist, or return these coordinates.
  const lat = Math.round(body.data.lat * 100)/100, lon = Math.round(body.data.lon * 100)/100;
  try {
    const response = await fetch(`https://connector-gateway.lovable.dev/google_maps/maps/api/geocode/json?latlng=${lat},${lon}&language=en&result_type=administrative_area_level_2`, {
      headers: { Authorization: `Bearer ${auth}`, 'X-Connection-Api-Key': key }, signal: AbortSignal.timeout(12000),
    });
    if (response.status === 403) {
      // Read only allowlisted reason codes; never log upstream bodies or GPS data.
      const data = await response.json().catch(() => ({}));
      const reason = data?.error?.details?.find((d: { reason?: string }) => d.reason)?.reason;
      return json({ error: reason === 'API_KEY_HTTP_REFERRER_BLOCKED' ? 'Google Maps server access is blocked by key website restrictions. Select a district manually.' : reason === 'API_KEY_SERVICE_BLOCKED' ? 'Google Maps connection does not permit Geocoding. Select a district manually.' : 'Google Maps denied this lookup. Select a district manually.' },403);
    }
    if (!response.ok) return json({ error: `Google Maps lookup unavailable (HTTP ${response.status}). Select a district manually.` },503);
    const data = await response.json();
    if (data.status !== 'OK') return json({ error: data.status === 'OVER_QUERY_LIMIT' ? 'Google Maps lookup allowance is exhausted. Select a district manually.' : 'Google Maps could not identify this area. Select a district manually.' },422);
    const components = data.results?.[0]?.address_components ?? [];
    const area = components.find((c: { types: string[] }) => c.types.includes('administrative_area_level_2'))?.long_name;
    const state = components.find((c: { types: string[] }) => c.types.includes('administrative_area_level_1'))?.long_name;
    if (!['Andhra Pradesh','Telangana'].includes(state)) return json({ error: 'Your location is outside AP / Telangana coverage. Select a district manually.' },422);
    return json({ area: typeof area === 'string' ? area : 'Supported area', state, attribution: 'Google Maps' });
  } catch { return json({ error: 'Location lookup timed out or could not complete. Select a district manually.' },503); }
});
