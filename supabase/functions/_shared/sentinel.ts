import { DAY, type Period, type Observation } from './analysis.ts';
import type { fieldGeometry } from './field.ts';

export class ProviderFailure extends Error { constructor(public safeReason: string) { super(safeReason); } }

export function createSentinelClient(getEnv:(key:string)=>string|undefined){
  let cachedToken: { value: string; expires: number } | null = null;
  async function sentinelToken() {
    if (cachedToken && cachedToken.expires > Date.now() + 60000) return cachedToken.value;
    const id = getEnv('CDSE_CLIENT_ID'), secret = getEnv('CDSE_CLIENT_SECRET');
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
  async function sentinelMean(token: string, bbox: number[], period: Period, field?: ReturnType<typeof fieldGeometry>): Promise<Observation> {
    const response = await fetch('https://sh.dataspace.copernicus.eu/statistics/v1', {
      method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000),
      body: JSON.stringify({ input: { bounds: { ...(field ? {geometry:field.geometry}:{bbox}), properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/4326' } },
        data: [{ type: 'sentinel-2-l2a', dataFilter: { timeRange: period, maxCloudCoverage: 40, mosaickingOrder: 'leastCC' } }] },
        aggregation: { timeRange: period, aggregationInterval: { of: `P${(Date.parse(period.to)-Date.parse(period.from))/DAY}D` }, evalscript, ...(field?{width:field.width,height:field.height}:{resx:0.0009,resy:0.0009}) }, calculations: { ndvi: {} } }),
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
  return {sentinelToken,sentinelMean};
}
