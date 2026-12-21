import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";
import { STATES } from "../../supabase/functions/_shared/districts";
import { dateError, todayInIndia } from "../../supabase/functions/_shared/dates";
import { analysis, type AnalysisResult } from "@/lib/analysis";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Leaf, LogOut, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import ResultsPanel from "@/components/ResultsPanel";

function LocationSelect({ label, value, options, onChange }: {
  label: string; value: string; options?: { name: string }[]; onChange: (name: string) => void;
}) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      <select className="mt-2 w-full h-11 rounded-md bg-card border border-input px-3 font-normal text-base focus-visible:outline-primary disabled:opacity-60"
        disabled={!options} value={value} onChange={e => onChange(e.target.value)} required>
        <option value="">Select {label.toLowerCase()}</option>
        {options?.map(item => <option key={item.name}>{item.name}</option>)}
      </select>
    </label>
  );
}

export default function Index() {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [stateName, setState] = useState("");
  const [regionName, setRegion] = useState("");
  const [districtName, setDistrict] = useState("");
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) {
      navigate("/auth", { replace: true });
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((_event, current) => {
      setSession(current);
      if (!current) navigate("/auth", { replace: true });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  const state = STATES.find(s => s.name === stateName);
  const region = state?.regions.find(r => r.name === regionName);
  const district = region?.districts.find(d => d.name === districtName);
  const problem = dateError(before, after);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) toast.error("Could not sign out. Try again.");
  };

  async function compare() {
    if (!district || problem || loading) return;
    setLoading(true);
    setResult(null);
    setError("");
    try {
      const { data, error } = await supabase.functions.invoke("analyze", {
        body: { district: district.name, bbox: district.bbox, pre_date: before, post_date: after },
      });
      if (error) {
        setError(error.context?.status === 401 ? "Your session expired. Sign in again."
          : "Could not reach the analysis service. Please try again.");
        return;
      }
      const parsed = analysis.safeParse(data);
      if (data?.error || !parsed.success || parsed.data.district !== district.name ||
        parsed.data.pre_date !== before || parsed.data.post_date !== after) {
        setError("No complete comparison was returned. Try dates farther apart.");
        return;
      }
      setResult(parsed.data);
    } catch {
      setError("The comparison failed. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!session) return <p className="p-8" role="status">Checking your session…</p>;

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="container max-w-6xl flex items-center justify-between py-3 gap-4">
          <div className="flex items-center gap-2 text-xl font-bold text-primary"><Leaf /> CropScope</div>
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm text-muted-foreground hidden sm:block truncate">{session.user.email}</span>
            <Button variant="ghost" className="h-11" onClick={signOut}><LogOut /> Sign out</Button>
          </div>
        </div>
      </header>
      <main className="container max-w-6xl py-8 sm:py-12">
        <h1 className="text-4xl sm:text-5xl font-semibold leading-tight">Compare vegetation health</h1>
        <p className="mt-3 text-muted-foreground">Choose a location and two dates to measure the change in greenness around a district centre.</p>
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.12fr] items-start">
          <Card className="p-5 sm:p-8 rounded-2xl min-w-0">
            <form onSubmit={e => { e.preventDefault(); void compare(); }}
              onChange={() => { setResult(null); setError(""); }}>
              <fieldset disabled={loading} className="space-y-4 min-w-0">
                <legend className="font-display text-2xl font-semibold">Study area</legend>
                <LocationSelect label="State" value={stateName} options={STATES}
                  onChange={name => { setState(name); setRegion(""); setDistrict(""); }} />
                <LocationSelect label="Region" value={regionName} options={state?.regions}
                  onChange={name => { setRegion(name); setDistrict(""); }} />
                <LocationSelect label="District" value={districtName} options={region?.districts} onChange={setDistrict} />
                {district && <p className="text-sm text-muted-foreground">0.4° × 0.4° sample centred at {district.lat.toFixed(3)}°N, {district.lon.toFixed(3)}°E.</p>}
                <div className="grid sm:grid-cols-2 gap-4 pt-2">
                  <label className="text-sm font-semibold">Before
                    <Input type="date" value={before} max={todayInIndia()} onChange={e => setBefore(e.target.value)}
                      className="mt-2 h-11 min-w-0 bg-card font-normal" required />
                  </label>
                  <label className="text-sm font-semibold">After
                    <Input type="date" value={after} max={todayInIndia()} onChange={e => setAfter(e.target.value)}
                      className="mt-2 h-11 min-w-0 bg-card font-normal" required />
                  </label>
                </div>
                <p className="text-sm text-muted-foreground">Imagery may come from up to seven days either side of each date.</p>
                {before && after && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={!district || !!problem || loading} className="w-full h-12">
                  {loading ? <><Loader2 className="animate-spin" /> Comparing…</> : <>Compare dates <ArrowRight /></>}
                </Button>
              </fieldset>
            </form>
          </Card>
          <section aria-label="Study area and results" aria-live="polite" className="min-w-0">
            <ResultsPanel result={result} loading={loading} selected={district} />
          </section>
        </div>
      </main>
      <footer className="container max-w-6xl border-t py-6 text-sm text-muted-foreground">
        Normalized Difference Vegetation Index (NDVI) = (B08 − B04) / (B08 + B04) · Copernicus Sentinel-2 L2A via Sentinel Hub
      </footer>
    </div>
  );
}
