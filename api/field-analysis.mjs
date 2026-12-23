// Generated from server/field-analysis.ts by npm run build:field-api. Do not edit directly.

// server/field-analysis.ts
import process from "node:process";

// supabase/functions/_shared/analysis.ts
var DAY = 864e5;
function validDate(value, today) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value && value <= today && value >= "2000-02-18";
}
function metrics(pre, post) {
  const change = post - pre;
  return {
    ndvi_change: change,
    relative_drop_percent: pre >= 0.1 ? Math.max(0, Math.min(100, (pre - post) / pre * 100)) : null,
    classification: change > -0.1 ? "Stable / greener" : change > -0.3 ? "Moderate decline" : "Strong decline",
    color: change > -0.1 ? "healthy" : change > -0.3 ? "moderate" : "severe"
  };
}

// supabase/functions/_shared/field.ts
var FIELD_MIN_DATE = "2018-01-01";
var MAX_VERTICES = 40;
var CROPS = ["Rice / paddy", "Cotton", "Maize", "Pulses", "Groundnut", "Vegetables", "Other / unknown"];
var DISASTERS = ["Flood / waterlogging", "Drought / heat", "Cyclone / wind / hail", "Other / uncertain"];
var STAGES = ["Seedling / establishment", "Vegetative", "Flowering / grain or fruit filling", "Near harvest", "Unknown"];
var cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
var between = (a, b, c) => c >= Math.min(a, b) - 1e-12 && c <= Math.max(a, b) + 1e-12;
function intersects(a, b, c, d) {
  const x = cross(a, b, c), y = cross(a, b, d), z = cross(c, d, a), w = cross(c, d, b);
  const on = (p, q, r, v) => Math.abs(v) < 1e-12 && between(p[0], q[0], r[0]) && between(p[1], q[1], r[1]);
  return x * y < 0 && z * w < 0 || on(a, b, c, x) || on(a, b, d, y) || on(c, d, a, z) || on(c, d, b, w);
}
function fieldGeometry(points) {
  if (!Array.isArray(points) || points.length < 3 || points.length > MAX_VERTICES)
    throw new Error("Draw 3\u201340 field corners in order.");
  if (points.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || p[0] < 68 || p[0] > 98 || p[1] < 6 || p[1] > 38))
    throw new Error("Choose a field within the supported India geographic extent (longitude 68\u201398, latitude 6\u201338).");
  if (new Set(points.map((p) => p.join(","))).size !== points.length) throw new Error("Remove duplicate corners.");
  const n = points.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || i === 0 && j === n - 1) continue;
    if (intersects(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) throw new Error("Your boundary crosses itself. Trace its corners in order.");
  }
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const metresPerLat = 111195, metresPerLon = metresPerLat * Math.cos((bbox[1] + bbox[3]) / 2 * Math.PI / 180);
  const width = Math.ceil((bbox[2] - bbox[0]) * metresPerLon / 10), height = Math.ceil((bbox[3] - bbox[1]) * metresPerLat / 10);
  const area = Math.abs(points.reduce((acc, p, i) => {
    const q = points[(i + 1) % n];
    return acc + (p[0] - bbox[0]) * (q[1] - bbox[1]) - (q[0] - bbox[0]) * (p[1] - bbox[1]);
  }, 0)) / 2 * metresPerLon * metresPerLat;
  if (area < 2500 || width < 3 || height < 3) throw new Error("Field is too small or narrow for a reliable 10 m Sentinel-2 comparison (minimum 0.25 ha).");
  if (area > 2e7 || width > 800 || height > 800) throw new Error("Choose a smaller area (up to 2,000 ha and 8 km per side).");
  const expectedPixels = area / ((bbox[2] - bbox[0]) * metresPerLon / width * (bbox[3] - bbox[1]) * metresPerLat / height);
  return { geometry: { type: "Polygon", coordinates: [[...points, points[0]]] }, bbox, width, height, areaHa: area / 1e4, expectedPixels };
}
function fieldWindows(pre, disaster, post, today) {
  if (![pre, disaster, post].every((d2) => validDate(d2, today) && d2 >= FIELD_MIN_DATE) || !(pre < disaster && disaster < post))
    throw new Error("Choose valid dates since 2018: before < disaster < after; no future dates.");
  const a = Date.parse(pre), b = Date.parse(post), d = Date.parse(disaster);
  const iso = (x) => new Date(x).toISOString();
  return [
    { from: iso(Math.max(a - 7 * DAY, Date.parse(FIELD_MIN_DATE))), to: iso(Math.min(a + 8 * DAY, d)) },
    { from: iso(Math.max(b - 7 * DAY, d + DAY)), to: iso(Math.min(b + 8 * DAY, Date.parse(today) + DAY)) }
  ];
}
function fieldCoverage(valid, expected) {
  if (!Number.isInteger(valid) || !Number.isFinite(expected) || expected <= 0 || valid < 9 || valid < expected * 0.5)
    throw new Error("Too few clear pixels for a reliable field comparison. Try another date or a larger field.");
  return Math.min(100, Math.round(valid / expected * 100));
}

// supabase/functions/_shared/sentinel.ts
var ProviderFailure = class extends Error {
  constructor(safeReason) {
    super(safeReason);
    this.safeReason = safeReason;
  }
  safeReason;
};
function createSentinelClient(getEnv) {
  let cachedToken = null;
  async function sentinelToken() {
    if (cachedToken && cachedToken.expires > Date.now() + 6e4) return cachedToken.value;
    const id = getEnv("CDSE_CLIENT_ID"), secret = getEnv("CDSE_CLIENT_SECRET");
    if (!id || !secret) throw new ProviderFailure("Copernicus Data Space OAuth is not configured.");
    const response = await fetch("https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
      signal: AbortSignal.timeout(15e3)
    });
    if (!response.ok) throw new ProviderFailure(`Copernicus Data Space authentication unavailable (HTTP ${response.status}).`);
    const data = await response.json();
    if (typeof data.access_token !== "string" || !data.access_token) throw new ProviderFailure("Copernicus Data Space returned no access token.");
    const expiresIn = Number(data.expires_in);
    cachedToken = Number.isFinite(expiresIn) && expiresIn > 0 ? { value: data.access_token, expires: Date.now() + expiresIn * 1e3 } : null;
    return data.access_token;
  }
  const evalscript = `//VERSION=3
  function setup() { return { input: [{ bands: ["B04","B08","SCL","dataMask"] }], output: [{ id:"ndvi",bands:1,sampleType:"FLOAT32" },{ id:"dataMask",bands:1 }] }; }
  function evaluatePixel(s) {
    const sum = s.B08 + s.B04;
    const valid = s.dataMask === 1 && [4,5,6,7].indexOf(s.SCL) !== -1 && sum > 0;
    return { ndvi:[valid ? (s.B08-s.B04)/sum : 0], dataMask:[valid ? 1 : 0] };
  }`;
  async function sentinelMean(token, bbox, period, field) {
    const response = await fetch("https://sh.dataspace.copernicus.eu/statistics/v1", {
      method: "POST",
      redirect: "error",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(25e3),
      body: JSON.stringify({
        input: {
          bounds: { ...field ? { geometry: field.geometry } : { bbox }, properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" } },
          data: [{ type: "sentinel-2-l2a", dataFilter: { timeRange: period, maxCloudCoverage: 40, mosaickingOrder: "leastCC" } }]
        },
        aggregation: { timeRange: period, aggregationInterval: { of: `P${(Date.parse(period.to) - Date.parse(period.from)) / DAY}D` }, evalscript, ...field ? { width: field.width, height: field.height } : { resx: 9e-4, resy: 9e-4 } },
        calculations: { ndvi: {} }
      })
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
      if (Number.isFinite(s?.mean) && s.mean >= -1 && s.mean <= 1 && valid > 0) {
        sum += s.mean * valid;
        count += valid;
      }
    }
    if (!count) throw new ProviderFailure("Copernicus Data Space found no usable cloud-filtered pixels.");
    return { ...period, to: new Date(Date.parse(period.to) - DAY).toISOString().slice(0, 10), from: period.from.slice(0, 10), mean: sum / count, valid_pixels: count, actual_date: null };
  }
  return { sentinelToken, sentinelMean };
}

// supabase/functions/_shared/radar.ts
var RADAR_PROVIDER = "Copernicus Data Space \xB7 Sentinel-1 GRD";
var RADAR_SCRIPT = `//VERSION=3
function setup() {
  return {input:[{bands:["VV","VH","dataMask","shadowMask"]}],
    output:[{id:"vv",bands:1,sampleType:"FLOAT32"},{id:"vh",bands:1,sampleType:"FLOAT32"},{id:"dataMask",bands:1}]};
}
function evaluatePixel(s) {
  const valid=s.dataMask===1 && s.shadowMask===0 && s.VV>0 && s.VH>0;
  return {vv:[valid?s.VV:0],vh:[valid?s.VH:0],dataMask:[valid?1:0]};
}`;
function radarScenes(data, period) {
  if (!data || typeof data !== "object" || !("features" in data) || !Array.isArray(data.features)) return [];
  const out = [];
  for (const f of data.features) {
    const id = typeof f?.id === "string" ? f.id : "";
    const m = /^(S1[A-D])_IW_GRD[HF]_1SDV_(\d{8}T\d{6})_\d{8}T\d{6}_(\d{6})_/i.exec(id);
    const p = f?.properties;
    const direction = typeof p?.["sat:orbit_state"] === "string" ? p["sat:orbit_state"].toUpperCase() : "";
    if (!m || !["ASCENDING", "DESCENDING"].includes(direction)) continue;
    const timestamp = Date.parse(p?.datetime);
    if (!Number.isFinite(timestamp) || timestamp < Date.parse(period.from) || timestamp >= Date.parse(period.to)) continue;
    out.push({ id, date: new Date(timestamp).toISOString().slice(0, 10), timestamp, platform: m[1].toUpperCase(), orbit: Number(m[3]), direction });
  }
  return out;
}
function matchRadarScenes(before, after, pre, post) {
  const target1 = Date.parse(pre) + DAY / 2, target2 = Date.parse(post) + DAY / 2;
  const uniquePass = (scene, scenes) => scenes.filter((s) => s.date === scene.date && s.direction === scene.direction).every((s) => s.platform === scene.platform && s.orbit === scene.orbit);
  const pairs = before.filter((a) => uniquePass(a, before)).flatMap((a) => after.filter((b) => uniquePass(b, after) && a.platform === b.platform && a.direction === b.direction && b.orbit > a.orbit && (b.orbit - a.orbit) % 175 === 0 && Math.abs(b.timestamp - a.timestamp - (b.orbit - a.orbit) / 175 * 12 * DAY) < 10 * 60 * 1e3).map((b) => ({ a, b, cost: Math.abs(a.timestamp - target1) + Math.abs(b.timestamp - target2) })));
  pairs.sort((p, q) => p.cost - q.cost || p.a.id.localeCompare(q.a.id) || p.b.id.localeCompare(q.b.id));
  return pairs[0] ?? null;
}
async function catalog(token, field, period) {
  const response = await fetch("https://sh.dataspace.copernicus.eu/catalog/v1/search", {
    method: "POST",
    redirect: "error",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(12e3),
    body: JSON.stringify({
      bbox: field.bbox,
      datetime: period.from + "/" + new Date(Date.parse(period.to) - 1).toISOString(),
      collections: ["sentinel-1-grd"],
      limit: 100
    })
  });
  if (!response.ok) throw new ProviderFailure("Sentinel-1 catalog unavailable (HTTP " + response.status + ").");
  const result = await response.json();
  if (result?.context?.next !== void 0) throw new ProviderFailure("Too many Sentinel-1 catalog candidates; choose narrower dates.");
  return radarScenes(result, period);
}
function radarRequest(scene, field) {
  const from = scene.date + "T00:00:00Z", to = new Date(Date.parse(from) + DAY).toISOString();
  return {
    input: {
      bounds: { geometry: field.geometry, properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" } },
      data: [{
        type: "sentinel-1-grd",
        dataFilter: {
          acquisitionMode: "IW",
          polarization: "DV",
          orbitDirection: scene.direction,
          resolution: "HIGH",
          mosaickingOrder: "mostRecent"
        },
        processing: { backCoeff: "GAMMA0_TERRAIN", orthorectify: true, demInstance: "COPERNICUS_30", speckleFilter: { type: "LEE", windowSizeX: 3, windowSizeY: 3 } }
      }]
    },
    aggregation: { timeRange: { from, to }, aggregationInterval: { of: "P1D" }, evalscript: RADAR_SCRIPT, width: field.width, height: field.height },
    calculations: { vv: {}, vh: {} }
  };
}
function parseRadarStats(data, field, date) {
  if (!data || typeof data !== "object" || !("data" in data) || !Array.isArray(data.data)) throw new ProviderFailure("Sentinel-1 returned no usable radar samples.");
  const item = data.data.find((i) => typeof i?.interval?.from === "string" && i.interval.from.slice(0, 10) === date);
  const vv = item?.outputs?.vv?.bands?.B0?.stats, vh = item?.outputs?.vh?.bands?.B0?.stats;
  const valid = (s) => Number(s?.sampleCount) - Number(s?.noDataCount ?? 0);
  const n = valid(vv), m = valid(vh);
  if (!Number.isInteger(n) || n !== m || n < 9 || n < field.expectedPixels * 0.9 || !Number.isFinite(vv?.mean) || !Number.isFinite(vh?.mean) || vv.mean <= 0 || vh.mean <= 0)
    throw new ProviderFailure("Too few usable radar pixels across the selected field (90% estimated coverage required).");
  return { date, vv_db: 10 * Math.log10(vv.mean), vh_db: 10 * Math.log10(vh.mean), valid_pixels: n, coverage: Math.min(100, Math.round(n / field.expectedPixels * 100)) };
}
async function stats(token, scene, field) {
  const response = await fetch("https://sh.dataspace.copernicus.eu/statistics/v1", {
    method: "POST",
    redirect: "error",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(25e3),
    body: JSON.stringify(radarRequest(scene, field))
  });
  if (!response.ok) throw new ProviderFailure("Sentinel-1 statistics unavailable (HTTP " + response.status + ").");
  return parseRadarStats(await response.json(), field, scene.date);
}
async function compareRadar(body, client2) {
  const fail = (error, status) => ({ data: { error }, status });
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Choose a valid field and dates.", 400);
  const b = body;
  const keys = ["scope", "points", "pre_date", "post_date", "disaster_date"];
  if (Object.keys(b).length !== keys.length || !keys.every((k) => Object.prototype.hasOwnProperty.call(b, k)) || b.scope !== "radar" || !Array.isArray(b.points) || typeof b.pre_date !== "string" || typeof b.post_date !== "string" || typeof b.disaster_date !== "string")
    return fail("Choose a valid field boundary and event dates.", 400);
  let field, periods;
  try {
    field = fieldGeometry(b.points);
    periods = fieldWindows(b.pre_date, b.disaster_date, b.post_date, (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Invalid field or dates.", 400);
  }
  try {
    const token = await client2.sentinelToken();
    const [first, second] = await Promise.all(periods.map((p) => catalog(token, field, p)));
    const pair = matchRadarScenes(first, second, b.pre_date, b.post_date);
    if (!pair) return fail("No matching Sentinel-1 repeat-orbit acquisitions in both windows. Try dates about 12 days apart or extend the spacing. NDVI remains independent.", 422);
    const [before, after] = await Promise.all([stats(token, pair.a, field), stats(token, pair.b, field)]);
    return { data: {
      scope: "radar",
      provider: RADAR_PROVIDER,
      points: b.points,
      area_ha: field.areaHa,
      pre_date: b.pre_date,
      post_date: b.post_date,
      disaster_date: b.disaster_date,
      platform: pair.a.platform,
      direction: pair.a.direction,
      before_scene: pair.a.id,
      after_scene: pair.b.id,
      before,
      after,
      vv_change_db: after.vv_db - before.vv_db,
      vh_change_db: after.vh_db - before.vh_db
    }, status: 200 };
  } catch (e) {
    const reason = e instanceof ProviderFailure ? e.safeReason : "Sentinel-1 radar request could not complete.";
    return fail(reason + " No radar-derived NDVI or crop-loss estimate is substituted.", reason.includes("pixels") || reason.includes("samples") ? 422 : 503);
  }
}

// supabase/functions/_shared/compareField.ts
function validBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const b = body;
  const keys = ["scope", "points", "pre_date", "post_date", "disaster_date", "crop", "disaster", "stage"];
  return Object.keys(b).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(b, k)) && b.scope === "field" && Array.isArray(b.points) && ["pre_date", "post_date", "disaster_date"].every((k) => typeof b[k] === "string") && CROPS.includes(b.crop) && DISASTERS.includes(b.disaster) && STAGES.includes(b.stage);
}
async function compareField(body, client2) {
  const fail = (error, status) => ({ data: { error }, status });
  if (!validBody(body)) return fail("Choose a valid field boundary, crop, disaster, stage and dates.", 400);
  const { points, pre_date, post_date, disaster_date, crop, disaster, stage } = body;
  let field, periods;
  try {
    field = fieldGeometry(points);
    periods = fieldWindows(pre_date, disaster_date, post_date, (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Invalid field or dates.", 400);
  }
  try {
    const token = await client2.sentinelToken();
    const [before, after] = await Promise.all(periods.map((period) => client2.sentinelMean(token, field.bbox, period, field)));
    let before_coverage, after_coverage;
    try {
      before_coverage = fieldCoverage(before.valid_pixels, field.expectedPixels);
      after_coverage = fieldCoverage(after.valid_pixels, field.expectedPixels);
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Insufficient field coverage.", 422);
    }
    return { data: {
      scope: "field",
      district: "Selected field",
      pre_date,
      post_date,
      disaster_date,
      crop,
      disaster,
      stage,
      provider: "Copernicus Data Space \xB7 Sentinel-2 L2A",
      fallback_reason: null,
      footprint: "Selected polygon only, nominal 10 m sampling. Cloud and shadow mask applied; valid pixels may differ between periods.",
      points,
      area_ha: field.areaHa,
      before_coverage,
      after_coverage,
      before,
      after,
      ...metrics(before.mean, after.mean)
    }, status: 200 };
  } catch (error) {
    const reason = error instanceof ProviderFailure ? error.safeReason : "Field satellite request could not complete.";
    return fail(reason + " Field mode never substitutes coarse NASA MODIS pixels. Try another date or contact the administrator to configure Copernicus.", reason.includes("no usable cloud-filtered pixels") ? 422 : 503);
  }
}

// server/field-analysis.ts
var client = createSentinelClient((key) => process.env[key]);
var json = (data, status) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
var config = { maxDuration: 60 };
var field_analysis_default = {
  async fetch(req) {
    if (req.method !== "POST") return json({ error: "Use POST." }, 405);
    const header = req.headers.get("Authorization");
    if (!header?.startsWith("Bearer ") || !header.slice(7).trim()) return json({ error: "Sign in to compare a field." }, 401);
    const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return json({ error: "Field service authentication is not configured." }, 503);
    try {
      const response = await fetch(new URL("/auth/v1/user", url), { headers: { Authorization: header, apikey: key }, redirect: "error", signal: AbortSignal.timeout(8e3) });
      if (!response.ok) return json({ error: "Sign in again." }, 401);
      const user = await response.json();
      if (typeof user?.id !== "string" || !user.id || user.is_anonymous) return json({ error: "Sign in to compare a field." }, 401);
    } catch {
      return json({ error: "Could not verify your session. Try again." }, 503);
    }
    if (Number(req.headers.get("Content-Length")) > 16e3) return json({ error: "Boundary request is too large." }, 413);
    let body;
    try {
      const text = await req.text();
      if (text.length > 16e3) return json({ error: "Boundary request is too large." }, 413);
      body = JSON.parse(text);
    } catch {
      return json({ error: "Send a valid field request." }, 400);
    }
    const result = body && typeof body === "object" && "scope" in body && body.scope === "radar" ? await compareRadar(body, client) : await compareField(body, client);
    return json(result.data, result.status);
  }
};
export {
  config,
  field_analysis_default as default
};
