import {Download} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import type {RadarResult} from '@/lib/radarResult';
export const radarCaution='Lower radar backscatter can indicate smooth standing water or other surface changes; flooded vegetation can instead brighten. Radar alone cannot establish inundated area, crop identity, crop loss or treatment. Compare with flood mapping and ground observations.';
const signed=(n:number)=>(n>0?'+':'')+n.toFixed(2)+' dB';
function download(r:RadarResult){
  const content=['CropScope | Radar evidence (not NDVI)',r.provider,'Area: '+r.area_ha.toFixed(2)+' ha','Event: '+r.disaster_date,
    'Boundary (GeoJSON lon,lat): '+JSON.stringify([...r.points,r.points[0]]),'Same spacecraft and repeat orbit: '+r.platform+' '+r.direction,
    'Before: '+r.before.date+' · VV '+r.before.vv_db.toFixed(2)+' dB · VH '+r.before.vh_db.toFixed(2)+' dB · '+r.before.valid_pixels+' samples (~'+r.before.coverage+'%)',
    'After: '+r.after.date+' · VV '+r.after.vv_db.toFixed(2)+' dB · VH '+r.after.vh_db.toFixed(2)+' dB · '+r.after.valid_pixels+' samples (~'+r.after.coverage+'%)',
    'VV change: '+signed(r.vv_change_db),'VH change: '+signed(r.vh_change_db),'Catalog scenes: '+r.before_scene+' / '+r.after_scene,
    'Terrain-corrected gamma0; nominal ~10 m sample spacing, not 10 m independent resolution. Mean linear power converted to dB. Radar shadow excluded. Valid pixels may differ between periods.',
    radarCaution,'Method: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/S1GRD.html'].join('\n');
  const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='cropscope-radar-'+r.disaster_date+'.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export default function RadarObservations({result:r}:{result:RadarResult}){
  return <Card className="rounded-2xl p-5 sm:p-8 space-y-4" aria-live="polite">
    <div className="flex items-start justify-between flex-wrap gap-2"><div><p className="overline text-primary">Independent radar evidence</p><h2 className="text-2xl font-semibold">Sentinel-1 flood screening</h2>
      <p className="text-sm text-muted-foreground">{r.provider} · {r.area_ha.toFixed(2)} ha · {r.platform} · {r.direction.toLowerCase()} repeat orbit</p></div>
      <Button variant="outline" onClick={()=>download(r)}><Download/>Download radar report</Button></div>
    <div className="grid sm:grid-cols-2 gap-4">{[r.before,r.after].map((o,i)=><div className="rounded-xl bg-muted p-4" key={o.date}><p className="overline">{i?'After':'Before'} · {o.date}</p><p className="text-xl font-bold mt-2">VV {o.vv_db.toFixed(2)} dB</p><p className="text-xl font-bold">VH {o.vh_db.toFixed(2)} dB</p><p className="text-sm mt-2">{o.valid_pixels} valid samples · ~{o.coverage}% estimated coverage</p></div>)}</div>
    <p className="text-xl font-semibold">VV {signed(r.vv_change_db)} · VH {signed(r.vh_change_db)}</p>
    <p className="text-sm">Terrain-corrected backscatter, not a vegetation index. Nominal ~10 m sample spacing; radar's effective resolution is coarser. Radar shadow excluded; valid samples can differ between dates.</p>
    <p className="text-sm text-muted-foreground">{radarCaution}</p>
    <details className="text-xs"><summary>Acquisition IDs</summary><p className="break-all mt-1">{r.before_scene}</p><p className="break-all">{r.after_scene}</p></details>
    <a className="text-xs underline text-primary" href="https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/S1GRD.html" target="_blank" rel="noreferrer">Copernicus Sentinel-1 processing documentation</a>
  </Card>;
}
