import { render, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Locate from "@/components/Locate";
import { nearestCentre } from "@/lib/location";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
afterEach(() => { vi.unstubAllGlobals(); invoke.mockReset(); });
function setup(coords?: { latitude: number; longitude: number }) {
  const getCurrentPosition = vi.fn((ok, fail) => coords ? ok({ coords }) : fail({code: 1}));
  vi.stubGlobal("navigator", {geolocation: { getCurrentPosition }});
  const choose = vi.fn();
  render(<Locate onChoose={choose} />);
  expect(getCurrentPosition).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Use my location"));
  return choose;
}
it("asks first, rounds coordinates and requires confirmation", async () => {
  invoke.mockResolvedValueOnce({ data: { state:"Telangana", area:"Hyderabad" } });
  const choose = setup({ latitude:17.3852, longitude:78.4867 });
  const confirm = await screen.findByText("Use this centre");
  expect(invoke).toHaveBeenCalledWith("reverse-geocode", {body:{lat:17.39,lon:78.49}});
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  expect(choose.mock.calls[0][0].district.name).toBe("Hyderabad");
});
it("never sends a lookup if permission is denied", async () => {
  setup();
  expect(await screen.findByText(/access denied/)).toBeInTheDocument();
  expect(invoke).not.toHaveBeenCalled();
});
it("rejects out of coverage before the API call", async () => {
  setup({latitude:28.61,longitude:77.23});
  expect(await screen.findByText(/No supported centre/)).toBeInTheDocument();
  expect(invoke).not.toHaveBeenCalled();
  expect(nearestCentre(17.385,78.487,"Unsupported")).toBeNull();
});
it("offers an explicitly labelled local match when maps is unavailable", async () => {
  invoke.mockResolvedValueOnce({error: {context:{status:503}}});
  setup({latitude:17.385,longitude:78.487});
  expect(await screen.findByText(/Approximate match/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Dismiss"));
  expect(screen.queryByText("Use this centre")).toBeNull();
});

it("offers the nearest centre when Maps has no district match", async () => {
  invoke.mockResolvedValueOnce({error: { context: Response.json({error: "No match"}, {status:422}) }});
  setup({latitude:17.385,longitude:78.487});
  expect(await screen.findByText(/could not verify/)).toBeInTheDocument();
  expect(screen.getByText("Use this centre")).toBeEnabled();
});

it("does not suggest an in-state centre for a confirmed out-of-state position", async () => {
  invoke.mockResolvedValueOnce({error: { context: Response.json({error: "Your location is outside AP / Telangana coverage."}, {status:422}) }});
  setup({latitude:17.385,longitude:78.487});
  expect(await screen.findByText(/Outside Andhra/)).toBeInTheDocument();
  expect(screen.queryByText("Use this centre")).toBeNull();
});
