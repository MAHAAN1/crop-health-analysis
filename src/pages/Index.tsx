import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";
import { STATES } from "../../supabase/functions/_shared/districts";
import { validDate } from "../../supabase/functions/_shared/analysis";
import Locate from "@/components/Locate";
import MethodDialog from "@/components/MethodDialog";
import { analysis, type AnalysisResult } from "@/lib/analysis";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Leaf, LogOut, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import ResultsPanel from "@/components/ResultsPanel";
import FieldWorkspace from "@/components/FieldWorkspace";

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
  const [mode, setMode] = useState<"district" | "field">("district");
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
      if (!current) {
        const failed = /[?#&]error=/.test(window.location.href);
        navigate(failed ? "/auth?error=login" : "/auth", { replace: true });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  const state = STATES.find(s => s.name === stateName);
  const region = state?.regions.find(r => r.name === regionName);
  const district = region?.districts.find(d => d.name === districtName);
  const today = new Date().toISOString().slice(0, 10);
  const problem = !validDate(before, today) || !validDate(after, today)
    ? "Select dates from 18 February 2000 through today (UTC)."
    : before >= after ? "Choose a later date for the second observation." : "";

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
        body: { district: district.name, pre_date: before, post_date: after },
      });
      if (error) {
        setError(error.context?.status === 401 ? "Your session expired. Sign in again."
          : error.context?.status === 422 ? "No distinct satellite periods found. Try older dates several weeks apart."
          : "The satellite service is unavailable. Please retry in a moment.");
        return;
      }
      const parsed = analysis.safeParse(data);
      if (data?.error || !parsed.success || parsed.data.district !== district.name ||
        parsed.data.pre_date !== before || parsed.data.post_date !== after) {
        setError("No complete comparison was returned. Try dates farther apart.");
        return;
      }
      setResult(parsed.data as AnalysisResult);
    } catch {
      setError("The comparison failed. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!session) return <p className="p-8" role="status">Checking your session…</p>;

  return (
    <div className="min-h-screen dashboard">
      <header className="border-b bg-card">
        <div className="container max-w-6xl flex items-center justify-between py-3 gap-4">
          <div className="wordmark shrink-0"><span><Leaf size={22} /></span>CropScope</div>
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden md:block [&_button]:mt-0"><MethodDialog /></div><span className="text-sm text-muted-foreground hidden sm:block truncate">{session.user.email}</span>
            <Button variant="ghost" className="h-11" onClick={signOut}><LogOut /> Sign out</Button>
          </div>
        </div>
      </header>
      <main className="container max-w-6xl py-8 sm:py-12">
        <p className="overline text-primary mb-3">Field workspace &nbsp; / &nbsp; Andhra Pradesh &amp; Telangana</p>
        <h1 className="text-4xl sm:text-5xl font-semibold leading-tight">Vegetation comparison</h1>
        <div className="md:hidden"><MethodDialog /></div>
        <p className="mt-3 text-muted-foreground">Compare district sampling centres or draw your own field for disaster assessment.</p>
        <div className="mt-6 flex flex-wrap gap-2" aria-label="Analysis mode">
          <Button type="button" variant={mode==="district"?"default":"outline"} aria-pressed={mode==="district"} onClick={()=>setMode("district")}>District overview</Button>
          <Button type="button" variant={mode==="field"?"default":"outline"} aria-pressed={mode==="field"} onClick={()=>setMode("field")}>My crop field / disaster</Button>
        </div>
        {mode==="field"?<FieldWorkspace/>:<div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.12fr] items-start">
          <Card className="p-5 sm:p-8 rounded-2xl min-w-0">
            <form onSubmit={e => { e.preventDefault(); void compare(); }}
              onChange={() => { setResult(null); setError(""); }}>
              <fieldset disabled={loading} className="space-y-4 min-w-0">
                <legend className="font-display text-2xl font-semibold">Study area</legend>
                <Locate onChoose={c => {
                  setState(c.state); setRegion(c.region); setDistrict(c.district.name);
                  setResult(null); setError("");
                }} />
                <LocationSelect label="State" value={stateName} options={STATES}
                  onChange={name => { setState(name); setRegion(""); setDistrict(""); }} />
                <LocationSelect label="Region" value={regionName} options={state?.regions}
                  onChange={name => { setRegion(name); setDistrict(""); }} />
                <LocationSelect label="District" value={districtName} options={region?.districts} onChange={setDistrict} />
                {district && <p className="text-sm text-muted-foreground">Sampling centre at {district.lat.toFixed(3)}°N, {district.lon.toFixed(3)}°E.</p>}
                <div className="grid sm:grid-cols-2 gap-4 pt-2">
                  <label className="text-sm font-semibold">Before
                    <Input type="date" value={before} min="2000-02-18" max={today} onChange={e => setBefore(e.target.value)}
                      className="mt-2 h-11 min-w-0 bg-card font-normal" required />
                  </label>
                  <label className="text-sm font-semibold">After
                    <Input type="date" value={after} min="2000-02-18" max={today} onChange={e => setAfter(e.target.value)}
                      className="mt-2 h-11 min-w-0 bg-card font-normal" required />
                  </label>
                </div>
                <p className="text-sm text-muted-foreground">Allow several weeks between dates. Each result shows the actual observation periods.</p>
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
        </div>}
      </main>
      <footer className="container max-w-6xl border-t py-6 text-sm text-muted-foreground">
        Normalized Difference Vegetation Index (NDVI) = (B08 − B04) / (B08 + B04) · Sentinel-2 L2A &amp; NASA MODIS
      </footer>
    </div>
  );
}
