import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import Index from "@/pages/Index";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange(callback: (event: string, session: object) => void) {
        callback("INITIAL_SESSION", { user: { email: "tester@example.com" } });
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    functions: { invoke },
  },
}));

it("compares a selected district, clears stale results on edit and recovers from missing data", async () => {
  render(<MemoryRouter><Index /></MemoryRouter>);
  const change = (name: RegExp, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
  const compare = screen.getByRole("button", { name: "Compare dates" });
  expect(compare).toBeDisabled();
  change(/^State/, "Telangana");
  change(/^Region/, "Hyderabad Region");
  change(/^District/, "Hyderabad");
  change(/^Before/, "2025-01-01");
  change(/^After/, "2024-12-01");
  expect(compare).toBeDisabled();
  change(/^After/, "2025-02-01");
  expect(compare).toBeEnabled();
  invoke.mockResolvedValueOnce({ data: {
    district: "Hyderabad", pre_date: "2025-01-01", post_date: "2025-02-01",
    before: { mean: .51, from: "2025-01-01", to: "2025-01-16", valid_pixels: 5, actual_date: "2025-01-01" },
    after: { mean: .62, from: "2025-02-02", to: "2025-02-17", valid_pixels: 4, actual_date: "2025-02-02" },
    classification: "Stable / greener", provider: "NASA MODIS", color: "healthy", footprint: "4 km",
    fallback_reason: "No Sentinel imagery", ndvi_change: .11, relative_drop_percent: 0,
  } });
  fireEvent.click(compare);
  expect(await screen.findByText("Stable / greener · +0.1100 NDVI")).toBeInTheDocument();
  expect(screen.getByText("Download report")).toBeInTheDocument();
  change(/^After/, "2025-03-01");
  expect(screen.queryByText("Download report")).toBeNull();
  invoke.mockResolvedValueOnce({ data: { ndvi_pre: .51, ndvi_post: null, error: "No usable imagery" } });
  fireEvent.click(compare);
  expect(await screen.findByRole("alert")).toHaveTextContent("No complete comparison");
  expect(compare).toBeEnabled();
  change(/^State/, "Andhra Pradesh");
  expect(screen.getByLabelText(/^District/)).toBeDisabled();
  expect(screen.queryByRole("alert")).toBeNull();
});
