import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import EmailLogin from "@/components/EmailLogin";
import MethodDialog from "@/components/MethodDialog";
import { ArrowUpRight, Leaf, Satellite } from "lucide-react";
import { useNavigate } from "react-router-dom";

const Auth = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() =>
    /[?#&]error=/.test(window.location.href) ? "Sign-in did not finish. Try again." : ""
  );

  useEffect(() => {
    if (!supabase) return;
    const restore = () => setLoading(false);
    window.addEventListener("pageshow", restore);
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) navigate("/", { replace: true });
    });
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("pageshow", restore);
    };
  }, [navigate]);

  const signInWithGoogle = async () => {
    setLoading(true);
    setError("");
    try {
      const redirect = window.location.origin + "/";
      const hosted = /\.(lovable\.app|lovableproject\.com)$/.test(window.location.hostname);
      const result = hosted || import.meta.env.VITE_LOVABLE_ORIGIN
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
    <main className="sign-page">
      <section className="sign-copy">
        <div className="wordmark"><span><Leaf size={23} /></span>CropScope</div>
        <div className="intro">
          <p className="overline">Andhra Pradesh &amp; Telangana</p>
          <h1>See your land<br /> <em>from above.</em></h1>
          <p className="lead">Compare satellite observations across two dates to see where vegetation has grown greener or faded.</p>
          {supabase ? (
            <Button onClick={signInWithGoogle} disabled={loading} className="google-action">
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
              {loading ? "Connecting…" : "Continue with Google"} <ArrowUpRight />
            </Button>
          ) : <p role="alert">Set the two Supabase values in .env.example and restart the app to connect.</p>}
          {supabase && <EmailLogin />}
          {error && <p role="alert" className="mt-3 text-destructive">{error}</p>}
          <p className="mt-4 text-sm text-muted-foreground">Location sharing is optional. You can choose a district manually.</p>
          <MethodDialog />
        </div>
        <p className="inline-flex items-center gap-2 text-sm text-muted-foreground"><Satellite size={17} /> Sentinel-2 &amp; NASA MODIS</p>
      </section>
      <section className="sign-cover" aria-label="Illustrative aerial view of rice fields">
        <img fetchPriority="high" src="https://images.unsplash.com/photo-1730697897539-16a87a38be69?auto=format&fit=crop&w=1600&q=85"
          alt="A patchwork of green rice terraces seen from above" onError={e => {e.currentTarget.hidden = true;}} />
        <div className="cover-mark"><span className="size-2 rounded-full bg-[#E3F598]" /> Field guide &nbsp; / &nbsp; 01</div>
        <div className="cover-note">
          <p className="overline">Reading the landscape</p>
          <h2>What does green mean?</h2>
          <p>Satellites measure how leaves reflect red and near-infrared light. CropScope uses that difference to compare vegetation over time.</p>
        </div>
      </section>
    </main>
  );
};
export default Auth;
