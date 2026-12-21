import { afterEach, beforeEach, expect, it, vi } from "vitest";

let handler: (request: Request) => Promise<Response>;
const request = (body: unknown, authenticated = true) => handler(new Request("https://example.com/analyze", {
  method: "POST",
  headers: authenticated ? { authorization: "Bearer test" } : {},
  body: JSON.stringify(body),
}));
const sample = { district: "Hyderabad", pre_date: "2025-01-01", post_date: "2025-02-01" };
const mockFetch = vi.fn();
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("Deno", { serve: (fn: typeof handler) => { handler = fn; } });
  await vi.importActual("../../supabase/functions/analyze/index.ts");
});
beforeEach(() => {

  vi.stubGlobal("Deno", { env: { get: (key: string) => key === "SUPABASE_URL" ? "https://example.com" : "test" } });
  vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  mockFetch.mockReset();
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
  expect(await response.json()).toMatchObject({ ndvi_change: -.3, relative_drop_percent: 50, classification: "Strong decline" });
  const input = JSON.parse(mockFetch.mock.calls[2][1].body);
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
