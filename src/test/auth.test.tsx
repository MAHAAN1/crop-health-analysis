import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import Auth from "@/pages/Auth";

const auth = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
  onAuthStateChange: vi.fn(),
  getSession: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth } }));

function signInPage() {
  auth.getSession.mockResolvedValue({ data: { session: null } });
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: auth.unsubscribe } } });
  return render(
    <MemoryRouter initialEntries={["/auth"]}>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route path="/" element={<h1>Signed in</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

it("allows a retry when Google sign-in fails without showing the protected page", async () => {
  const failure = { error: new Error("Connection failed") };
  auth.signInWithOAuth.mockResolvedValueOnce(failure);
  signInPage();
  const google = screen.getByRole("button", { name: /Google/i });
  await act(async () => { fireEvent.click(google); });
  expect(auth.signInWithOAuth).toHaveBeenCalledTimes(1);
  expect(google).toBeEnabled();
  expect(screen.queryByText("Signed in")).toBeNull();
});

it("returns to the workspace when a session arrives and unsubscribes on unmount", async () => {
  signInPage();
  const onChange = auth.onAuthStateChange.mock.lastCall![0];
  await act(async () => { onChange("SIGNED_IN", { user: { id: "fixture" } }); });
  expect(screen.getByText("Signed in")).toBeInTheDocument();
  expect(auth.unsubscribe).toHaveBeenCalled();
});

it("sends a sign-in link only on submit and returns to this origin", async () => {
  const send = vi.fn().mockResolvedValue({ error: null });
  Object.assign(auth, { signInWithOtp: send });
  signInPage();
  fireEvent.click(screen.getByText("Continue with email"));
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Email address"), {target:{value:"test@example.com"}});
  fireEvent.click(screen.getByText("Send link"));
  expect(await screen.findByText(/Check your inbox/)).toBeInTheDocument();
  expect(send).toHaveBeenCalledWith({ email: "test@example.com", options: { emailRedirectTo: window.location.origin + "/" } });
});
