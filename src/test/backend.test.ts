import { afterEach, beforeEach, expect, it, vi } from "vitest";

let handler: (request: Request) => Promise<Response>;
const request = (body: unknown, authenticated = true) => handler(new Request("https://example.com/analyze", {
  method: "POST",
  headers: authenticated ? { authorization: "Bearer test" } : {},
  body: JSON.stringify(body),
}));
const sample = { district: "Hyderabad", pre_date: "2025-01-01", post_date: "2025-02-01" };
const mockFetch = vi.fn();
const env = vi.fn((key: string) => key === "SUPABASE_URL" ? "https://example.com" : "test");
const tokenUrl = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const statisticsUrl = "https://sh.dataspace.copernicus.eu/statistics/v1";
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("Deno", { serve: (fn: typeof handler) => { handler = fn; } });
  await vi.importActual("../../supabase/functions/analyze/index.ts");
});
beforeEach(() => {

  vi.stubGlobal("Deno", { env: { get: env } });
  vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  mockFetch.mockReset();
  env.mockClear();
});

it("refuses anonymous analysis before requesting satellite credentials", async () => {
  expect((await request(sample, false)).status).toBe(401);
  expect(mockFetch).not.toHaveBeenCalled();
});

it("rejects invalid sessions without calling the satellite provider", async () => {
  mockFetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect((await request(sample)).status).toBe(401);
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

it.each([{ ...sample, district: "Unknown" }, { ...sample, post_date: "2024-01-01" }, null, { ...sample, bbox: [1,2,3,4] }])(
  "rejects invalid inputs before processing", async body => {
    mockFetch.mockResolvedValueOnce(Response.json({ id: "user" }));
    expect((await request(body)).status).toBe(400);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

function stats(mean: number) {
  return Response.json({ data: [{ outputs: { ndvi: { bands: { B0: { stats: { mean, sampleCount: 50, noDataCount: 1 } } } } } }] });
}

it("calculates NDVI change using the catalogue bounds and exact interval length", async () => {
  mockFetch.mockResolvedValueOnce(Response.json({ id: "user" })).mockResolvedValueOnce(Response.json({access_token: "test"})).mockResolvedValueOnce(stats(.6)).mockResolvedValueOnce(stats(.3));
  const response = await request(sample);
  expect(await response.json()).toMatchObject({ provider: "Copernicus Data Space · Sentinel-2 L2A", fallback_reason: null, ndvi_change: -.3, relative_drop_percent: 50, classification: "Strong decline" });
  expect(env).toHaveBeenCalledWith("CDSE_CLIENT_ID");
  expect(env).toHaveBeenCalledWith("CDSE_CLIENT_SECRET");
  expect(env).not.toHaveBeenCalledWith("SH_CLIENT_ID");
  expect(env).not.toHaveBeenCalledWith("SH_CLIENT_SECRET");
  expect(mockFetch.mock.calls[1][0]).toBe(tokenUrl);
  expect(new URLSearchParams(mockFetch.mock.calls[1][1].body).get("grant_type")).toBe("client_credentials");
  expect(new URLSearchParams(mockFetch.mock.calls[1][1].body).get("client_id")).toBe("test");
  for (const i of [2, 3]) {
    expect(mockFetch.mock.calls[i][0]).toBe(statisticsUrl);
    expect(mockFetch.mock.calls[i][1].headers.Authorization).toBe("Bearer test");
    expect(mockFetch.mock.calls[i][1].redirect).toBe("error");
  }
  const input = JSON.parse(mockFetch.mock.calls[2][1].body);
  expect(input.input.data[0].type).toBe("sentinel-2-l2a");
  expect(input.input.bounds.bbox).toEqual([78.2867, 17.185, 78.6867, 17.585]);
  expect(input.aggregation.aggregationInterval.of).toBe("P15D");
});

it("returns a recoverable error when the second window has no observations", async () => {
  mockFetch.mockResolvedValueOnce(Response.json({ id: "user" })).mockResolvedValueOnce(Response.json({access_token:"test"})).mockResolvedValueOnce(stats(.6)).mockResolvedValueOnce(Response.json({data:[]})).mockResolvedValueOnce(Response.json({subset:[]})).mockResolvedValueOnce(Response.json({subset:[]}));
  expect((await (await request(sample)).json()).error).toContain("No distinct");
});

it("keeps upstream error details private", async () => {
  mockFetch.mockResolvedValueOnce(Response.json({ id: "user" })).mockResolvedValue(new Response("internal details", { status: 500 }));
  const response = await request(sample);
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("internal details");
});

it("uses actual MODIS periods for both dates when Sentinel authentication fails", async () => {
  const response = (date: string, value: number) => Response.json({
    ncols: 17, nrows: 17, cellsize: 231.66,
    subset: [{ calendar_date: date, data: [value, -3000] }],
  });
  mockFetch.mockResolvedValueOnce(Response.json({id:"user"}))
    .mockResolvedValueOnce(new Response("private response", {status:401}))
    .mockResolvedValueOnce(response("2025-01-01", 2100))
    .mockResolvedValueOnce(response("2025-02-02", 2300));
  const data = await (await request(sample)).json();
  expect(data.provider).toContain("MODIS");
  expect(data.before.mean).toBeCloseTo(.21);
  expect(data.after.mean).toBeCloseTo(.23);
  expect(data.before.valid_pixels).toBe(1);
  expect(data.fallback_reason).toContain("401");
});


function modisSample(date: string, value: number) {
  return Response.json({
    ncols: 17, nrows: 17, cellsize: 231.66,
    subset: [{ calendar_date: date, data: [value, -3000] }],
  });
}

it("skips CDSE and uses both NASA observations if either credential is missing", async () => {
  // Override all accesses to CDSE secrets; commercial credentials remain present.
  vi.stubGlobal("Deno", { env: { get: (key: string) =>
    key === "CDSE_CLIENT_SECRET" ? undefined : key === "SUPABASE_URL" ? "https://example.com" : "test" } });
  mockFetch.mockResolvedValueOnce(Response.json({ id: "user" }))
    .mockResolvedValueOnce(modisSample("2025-01-01", 2100))
    .mockResolvedValueOnce(modisSample("2025-02-02", 2300));
  const response = await request(sample);
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.provider).toContain("MODIS");
  expect(result.fallback_reason).toContain("not configured");
  expect(mockFetch.mock.calls.map(call => String(call[0]))).not.toContain(tokenUrl);
  expect(mockFetch.mock.calls.map(call => String(call[0]))).not.toContain(statisticsUrl);
});

it.each([429, 401, 503])("uses both NASA observations when the second CDSE statistics request fails (%s)", async status => {
  mockFetch.mockResolvedValueOnce(Response.json({ id: "user" }))
    .mockResolvedValueOnce(Response.json({ access_token: "test", expires_in: 600 }))
    .mockResolvedValueOnce(stats(.6))
    .mockResolvedValueOnce(new Response("private response", { status }))
    .mockResolvedValueOnce(modisSample("2025-01-01", 2100))
    .mockResolvedValueOnce(modisSample("2025-02-02", 2300));
  const response = await request(sample);
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.provider).toContain("MODIS");
  expect(result.before.mean).toBeCloseTo(.21);
  expect(result.after.mean).toBeCloseTo(.23);
  expect(result.fallback_reason).toContain(String(status));
  expect(result.fallback_reason).not.toContain("private response");
});

const fieldSample={scope:'field',points:[[78.4,17.5],[78.401,17.5],[78.401,17.501],[78.4,17.501]],pre_date:'2025-01-09',disaster_date:'2025-01-10',post_date:'2025-01-11',crop:'Maize',disaster:'Flood / waterlogging',stage:'Vegetative'};
function fieldStats(mean:number,count=100){
  return Response.json({data:[{outputs:{ndvi:{bands:{B0:{stats:{mean,sampleCount:132,noDataCount:132-count}}}}}}]});
}
it('compares the exact polygon with 10m pixels on separate sides of the disaster',async()=>{
  mockFetch.mockResolvedValueOnce(Response.json({id:'user'})).mockResolvedValueOnce(Response.json({access_token:'token',expires_in:600})).mockResolvedValueOnce(fieldStats(.6)).mockResolvedValueOnce(fieldStats(.3));
  const r=await request(fieldSample),data=await r.json();
  expect(r.status).toBe(200);
  expect(data).toMatchObject({scope:'field',provider:'Copernicus Data Space · Sentinel-2 L2A',points:fieldSample.points,ndvi_change:-.3});
  expect(data.before.to).toBe('2025-01-09');expect(data.after.from).toBe('2025-01-11');
  const input=JSON.parse(mockFetch.mock.calls[2][1].body);
  expect(input.input.bounds.geometry.coordinates[0]).toEqual([...fieldSample.points,fieldSample.points[0]]);
  expect(input.input.bounds.bbox).toBeUndefined();
  expect(input.aggregation.width).toBeLessThan(15);
  expect(input.aggregation.height).toBeLessThan(15);
  expect(input.aggregation.resx).toBeUndefined();
});
it('rejects invalid geometry before requesting credentials',async()=>{
  mockFetch.mockResolvedValueOnce(Response.json({id:'user'}));
  const r=await request({...fieldSample,points:[[78.4,17.5],[78.401,17.501],[78.4,17.501],[78.401,17.5]]});
  expect(r.status).toBe(400);expect(mockFetch).toHaveBeenCalledTimes(1);
});
it('does not substitute coarse NASA data for a failed field request',async()=>{
  mockFetch.mockResolvedValueOnce(Response.json({id:'user'})).mockResolvedValueOnce(new Response(null,{status:401}));
  const r=await request(fieldSample);
  expect(r.status).toBe(503);expect((await r.json()).error).toMatch(/never substitutes/);expect(mockFetch).toHaveBeenCalledTimes(2);
});
it('refuses field results with inadequate clear-pixel coverage',async()=>{
  mockFetch.mockResolvedValueOnce(Response.json({id:'user'})).mockResolvedValueOnce(Response.json({access_token:'token'})).mockResolvedValueOnce(fieldStats(.6,10)).mockResolvedValueOnce(fieldStats(.3));
  const r=await request(fieldSample);
  expect(r.status).toBe(422);expect((await r.json()).error).toMatch(/Too few clear pixels/);expect(mockFetch).toHaveBeenCalledTimes(4);
});
