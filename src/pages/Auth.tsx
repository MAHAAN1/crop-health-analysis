import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import Coverage from "@/components/Coverage";
import { ArrowUpRight, Leaf } from "lucide-react";
import { useNavigate } from "react-router-dom";

const Auth = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) navigate("/", { replace: true });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  const signInWithGoogle = async () => {
    setLoading(true);
    setError("");
    try {
      const redirect = window.location.origin + "/";
      const hosted = /\.(lovable\.app|lovableproject\.com)$/.test(window.location.hostname);
      const result = hosted
        ? await (await import("@/integrations/lovable")).lovable.auth.signInWithOAuth("google", { redirect_uri: redirect })
        : await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirect } });
      if (result.error) throw result.error;
    } catch {
      setError("Google sign-in could not start. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="container max-w-6xl min-h-screen grid items-center gap-8 lg:grid-cols-2 lg:gap-16 py-8 sm:py-12">
      <div className="sm:pl-6">
        <div className="flex items-center gap-2 text-xl font-bold text-primary"><Leaf /> CropScope</div>
        <h1 className="mt-12 text-5xl sm:text-6xl font-semibold leading-[1.08]">See how the land<br />has changed.</h1>
        <p className="mt-6 text-lg max-w-md leading-relaxed text-muted-foreground">
          Compare vegetation before and after an event in Andhra Pradesh or Telangana using Sentinel-2 satellite data.
        </p>
        {supabase ? (
          <Button size="lg" onClick={signInWithGoogle} disabled={loading} className="mt-8 h-12 w-full sm:w-auto">
            {loading ? "Connecting…" : "Continue with Google"} <ArrowUpRight />
          </Button>
        ) : (
          <p role="status" className="mt-8 rounded-lg border bg-card p-4">Sign-in needs a Supabase connection. Add the two values from .env.example and restart the app.</p>
        )}
        {error && <p role="alert" className="mt-3 text-destructive">{error}</p>}
        <p className="mt-8 text-sm text-muted-foreground">Copernicus Sentinel-2 L2A · Sentinel Hub</p>
      </div>
      <Coverage />
    </main>
  );
};

export default Auth;
