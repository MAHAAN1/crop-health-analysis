import { useState } from "react";
import { Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function EmailLogin() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "sent" | "error">("idle");

  if (!open) return <Button variant="outline" className="w-full mt-3 h-12 bg-white rounded-xl" onClick={() => setOpen(true)}>
    <Mail /> Continue with email
  </Button>;

  async function send() {
    if (status === "loading") return;
    setStatus("loading");
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(), options: { emailRedirectTo: window.location.origin + "/" },
      });
      setStatus(error ? "error" : "sent");
    } catch {
      setStatus("error");
    }
  }

  return <form className="mt-4 space-y-2" onSubmit={e => { e.preventDefault(); void send(); }}>
    {status === "sent" ? <div role="status" className="rounded-xl border p-4 text-sm">
      Check your inbox for a secure link. Open it on this device to sign in.
      <button className="block underline mt-2" type="button" onClick={() => setStatus("idle")}>Use another email</button>
    </div> : <>
      <label htmlFor="login-email" className="text-sm font-semibold">Email address</label>
      <div className="flex gap-2">
        <Input id="login-email" type="email" required autoComplete="email" className="h-12 bg-white min-w-0"
          placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} disabled={status === "loading"} />
        <Button className="h-12" disabled={status === "loading"}>{status === "loading" ? "Sending…" : "Send link"}</Button>
      </div>
      {status === "error" && <p role="alert" className="text-sm text-destructive">Unable to send the link. Check the email address and try again in a minute.</p>}
    </>}
  </form>;
}
