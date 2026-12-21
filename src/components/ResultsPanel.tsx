import { Loader2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Coverage from "./Coverage";
import { analysis, summarize, interpretation, report, type AnalysisResult } from "@/lib/analysis";
import type { District } from "../../supabase/functions/_shared/districts";

type Props = { result: AnalysisResult | null; loading: boolean; selected?: District };

export default function ResultsPanel({ result, loading, selected }: Props) {
  if (loading) return (
    <Card role="status" className="min-h-64 grid place-content-center text-center px-4">
      <Loader2 className="mx-auto size-8 text-primary animate-spin motion-reduce:animate-none" />
      <p className="mt-4">Comparing Sentinel-2 imagery for {selected?.name}…</p>
    </Card>
  );
  if (!result) return <Coverage selected={selected} />;
  if (!analysis.safeParse(result).success) return <p role="alert">Incomplete comparison. Try different dates.</p>;

  const { label, drop, dates, delta } = summarize(result);
  function download() {
    const url = URL.createObjectURL(new Blob([report(result)], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `ndvi-${result.district}-${result.pre_date}-${result.post_date}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Card className="p-5 sm:p-8 rounded-2xl">
      <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Vegetation comparison</p>
      <h2 className="mt-2 text-3xl font-semibold break-words">{result.district}</h2>
      <p className="text-sm text-muted-foreground mt-2">{result.periods ? "Imagery windows" : "Requested dates"} · Mean NDVI</p>
      {[result.ndvi_pre, result.ndvi_post].map((value, i) => (
        <div className="mt-6" key={i}>
          <div className="flex items-end justify-between gap-2">
            <div>
              <strong>{i === 0 ? "Before" : "After"}</strong>
              <p className="text-sm text-muted-foreground">{dates[i]}</p>
            </div>
            <strong className="text-xl tabular-nums">{value.toFixed(4)}</strong>
          </div>
          <div aria-hidden="true" className="relative mt-2 h-3 rounded-full bg-muted">
            <div className="absolute h-full rounded-full bg-primary" style={{left: Math.min(50, 50 + value * 50) + "%", width: Math.abs(value) * 50 + "%"}} />
            <div className="absolute left-1/2 h-full border-l border-foreground" />
          </div>
        </div>
      ))}
      <div className="flex justify-between mt-1 text-xs text-muted-foreground"><span>−1</span><span>0</span><span>+1</span></div>
      <div className="mt-6 border-y py-4">
        <p className="font-semibold text-lg">{label} · {delta} NDVI</p>
        <p className="text-sm mt-1">Relative NDVI decline · {drop}</p>
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed mt-5">{interpretation}</p>
      <Button onClick={download} className="mt-6 w-full h-11" variant="outline"><Download /> Download report</Button>
    </Card>
  );
}
