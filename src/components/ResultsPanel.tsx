import { Loader2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { downloadReport } from "@/lib/report";
import Coverage from "./Coverage";
import { analysis, type AnalysisResult } from "@/lib/analysis";
import type { District } from "../../supabase/functions/_shared/districts";

type Props = { result: AnalysisResult | null; loading: boolean; selected?: District };

export default function ResultsPanel({ result, loading, selected }: Props) {
  if (loading) return (
    <Card role="status" className="min-h-64 grid place-content-center text-center px-4">
      <Loader2 className="mx-auto size-8 text-primary animate-spin motion-reduce:animate-none" />
      <p className="mt-4">Comparing satellite observations for {selected?.name}…</p>
    </Card>
  );
  if (!result) return <div className="space-y-3">
    <Coverage selected={selected} />
    {selected && <Button asChild className="w-full h-12" variant="outline">
      <a target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/@?api=1&map_action=map&center=${selected.lat},${selected.lon}&zoom=12&basemap=satellite`}>
        View centre on Google Maps ↗
      </a>
    </Button>}
  </div>;
  if (!analysis.safeParse(result).success) return <p role="alert">Incomplete comparison. Try different dates.</p>;

  const dates = [result.before, result.after].map(p => p.from + " – " + p.to);
  const delta = (result.ndvi_change > 0 ? "+" : "") + result.ndvi_change.toFixed(4);
  const drop = result.relative_drop_percent === null ? "Low baseline" : result.relative_drop_percent.toFixed(1) + "%";
  return (
    <Card className="p-5 sm:p-8 rounded-2xl">
      <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Vegetation comparison</p>
      <h2 className="mt-2 text-3xl font-semibold break-words">{result.district}</h2>
      <p className="text-sm text-muted-foreground mt-2">{result.provider} · Mean NDVI</p>
      {[result.before.mean, result.after.mean].map((value, i) => (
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
        <p className="font-semibold text-lg">{result.classification} · {delta} NDVI</p>
        <p className="text-sm mt-1">Relative NDVI decline · {drop}</p>
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed mt-5">{result.footprint}</p>
      {result.fallback_reason && <p className="text-sm mt-2">Both dates use MODIS. {result.fallback_reason}</p>}
      <p className="text-sm mt-3">Season and harvest affect greenness. Check field conditions before estimating crop loss.</p>
      <Button onClick={() => downloadReport(result)} className="mt-6 w-full h-11" variant="outline"><Download /> Download report</Button>
    </Card>
  );
}
