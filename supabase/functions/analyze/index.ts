import { dateError, windows } from "../_shared/dates.ts";
import { districts, type District } from "../_shared/districts.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const hub = "https://services.sentinel-hub.com";
let cached: { value: string; expiresAt: number } | undefined;

async function signedIn(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.match(/^Bearer \S+$/i)) return false;
  const response = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
    headers: { authorization, apikey: Deno.env.get("SUPABASE_ANON_KEY")! },
    signal: AbortSignal.timeout(8000),
  });
  return response.ok && Boolean((await response.json()).id);
}

async function getAccessToken(): Promise<string> {
  const clientId = Deno.env.get("SH_CLIENT_ID");
  const secret = Deno.env.get("SH_CLIENT_SECRET");
  if (!clientId || !secret) {
    const token = Deno.env.get("SENTINEL_HUB_API_KEY");
    if (token) return token;
    throw new Error("Missing satellite credentials");
  }
  const now = Date.now();
  if (cached && cached.expiresAt > now + 60_000) return cached.value;
  const response = await fetch(hub + "/auth/realms/main/protocol/openid-connect/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "client_credentials", client_id: clientId, client_secret: secret,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Satellite authentication failed");
  const data = await response.json();
  if (!data.access_token) throw new Error("Missing access token");
  cached = { value: data.access_token, expiresAt: now + data.expires_in * 1000 };
  return cached.value;
}

const evalscript = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "SCL", "dataMask"] }],
    output: [{ id: "ndvi", bands: 1, sampleType: "FLOAT32" }, { id: "dataMask", bands: 1 }]
  };
}
function evaluatePixel(s) {
  const sum = s.B08 + s.B04;
  const valid = s.dataMask && sum > 0 && [4, 5, 6].includes(s.SCL);
  return { ndvi: [valid ? (s.B08 - s.B04) / sum : 0], dataMask: [valid ? 1 : 0] };
}`;

async function meanNdvi(token: string, bbox: District["bbox"], period: ReturnType<typeof windows>[number]) {
  const timeRange = { from: period.from + "T00:00:00Z", to: period.to + "T00:00:00Z" };
  const response = await fetch(hub + "/api/v1/statistics", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      input: {
        bounds: { bbox, properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" } },
        data: [{ type: "sentinel-2-l2a", dataFilter: { maxCloudCoverage: 40, mosaickingOrder: "leastCC" } }],
      },
      aggregation: {
        timeRange, aggregationInterval: { of: "P" + period.days + "D" }, evalscript,
        resx: 0.0009, resy: 0.0009,
      },
    }),
  });
  if (!response.ok) throw new Error("Statistics request failed");
  const interval = (await response.json()).data?.[0];
  if (interval?.error) throw new Error("Statistics calculation failed");
  const stats = interval?.outputs?.ndvi?.bands?.B0?.stats;
  const value = stats?.mean;
  if (!Number.isFinite(value) || Math.abs(value) > 1 || stats.sampleCount <= stats.noDataCount) return null;
  return Number(value.toFixed(4));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  try {
    if (!await signedIn(req)) return json({ error: "Sign in to compare dates." }, 401);
    const body = await req.json().catch(() => null);
    const district = districts.find(d => d.name === body?.district);
    if (!district) return json({ error: "Choose a supported district." }, 400);
    const { pre_date, post_date } = body;
    const error = dateError(pre_date, post_date);
    if (error) return json({ error }, 400);

    // Look up the sampling box on the server. Never use client-supplied coordinates.
    const periods = windows(pre_date, post_date);
    const token = await getAccessToken();
    const [pre, post] = await Promise.all(periods.map(p => meanNdvi(token, district.bbox, p)));
    if (pre === null || post === null) {
      return json({ error: "No usable imagery for one or both dates. Try dates farther apart." });
    }

    const change = Number((post - pre).toFixed(4));
    const color = change <= -0.3 ? "severe" : change <= -0.1 ? "moderate" : "healthy";
    return json({
      district: district.name, pre_date, post_date, periods,
      ndvi_pre: pre, ndvi_post: post, ndvi_change: change,
      damage_percent: pre > 0.05 ? Number(Math.max(0, -100 * change / pre).toFixed(1)) : null,
      color, classification: { severe: "Large decline", moderate: "Moderate decline", healthy: "Small or no decline" }[color],
    });
  } catch {
    return json({ error: "Analysis is temporarily unavailable. Please try again later." }, 502);
  }
});
