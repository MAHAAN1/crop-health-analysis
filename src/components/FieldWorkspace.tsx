import { useState } from 'react';
import { LocateFixed, Loader2, Undo2, Trash2, MapPin, Download, Sprout } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { CROPS, DISASTERS, STAGES, MAX_VERTICES, FIELD_MIN_DATE, fieldGeometry, fieldWindows, type Crop, type Disaster, type Stage, type Point } from '../../supabase/functions/_shared/field';
import { fieldResult, type FieldResult } from '@/lib/fieldResult';
import { recoveryTips, recoverySources } from '@/lib/recovery';
import FieldMap from './FieldMap';
import RadarObservations from './RadarObservations';
import {radarResult,type RadarResult} from '@/lib/radarResult';

function Choice<T extends string>({label,values,value,onChange}:{label:string;values:readonly T[];value:T|'';onChange:(v:T)=>void}){
  return <label className="block text-sm font-semibold">{label}<select value={value} onChange={e=>onChange(e.target.value as T)} className="mt-2 h-11 w-full bg-card border border-input rounded-md px-3 font-normal" required>
    <option value="">Select {label.toLowerCase()}</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>;
}
function download(r:FieldResult) {
  const text=['CropScope | Field disaster assessment',r.provider,'Field area: '+r.area_ha.toFixed(2)+' ha',
    'Crop / event / stage: '+[r.crop,r.disaster,r.stage].join(' / '),'Disaster date: '+r.disaster_date,
    'Boundary (GeoJSON longitude, latitude): '+JSON.stringify([...r.points,r.points[0]]),
    'Before: '+r.before.from+' – '+r.before.to+' | Mean NDVI '+r.before.mean.toFixed(4)+' | Clear pixels '+r.before.valid_pixels+' (~'+r.before_coverage+'%)',
    'After: '+r.after.from+' – '+r.after.to+' | Mean NDVI '+r.after.mean.toFixed(4)+' | Clear pixels '+r.after.valid_pixels+' (~'+r.after_coverage+'%)',
    'NDVI change: '+r.ndvi_change.toFixed(4),'Relative NDVI decline: '+(r.relative_drop_percent===null?'Not reported':r.relative_drop_percent.toFixed(1)+'%'),
    r.footprint,'NDVI is a greenness signal, not a diagnosis or estimate of crop loss. Observations are period mosaics, not exact dates. Verify in the field.',
    '', 'Recovery checklist (conditional on reported event and crop):',...recoveryTips(r.crop,r.disaster,r.stage,r.ndvi_change).map(t=>'- '+t),'',...recoverySources.map(s=>s.title+': '+s.url)].join('\n');
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='cropscope-field-'+r.disaster_date+'.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export default function FieldWorkspace(){
  const [points,setPoints]=useState<Point[]>([]), [focus,setFocus]=useState<{lat:number;lon:number;accuracy?:number}|null>(null);
  const [gpsBusy,setGpsBusy]=useState(false),[message,setMessage]=useState(''),[lat,setLat]=useState(''),[lon,setLon]=useState(''),[paste,setPaste]=useState('');
  const [crop,setCrop]=useState<Crop|''>(''),[disaster,setDisaster]=useState<Disaster|''>(''),[stage,setStage]=useState<Stage|''>('');
  const [before,setBefore]=useState(''),[event,setEvent]=useState(''),[after,setAfter]=useState('');
  const [loading,setLoading]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<FieldResult|null>(null);
  const [radar,setRadar]=useState<RadarResult|null>(null),[radarBusy,setRadarBusy]=useState(false),[radarError,setRadarError]=useState('');
  const busy=loading||radarBusy;
  const today=new Date().toISOString().slice(0,10);
  let area:number|null=null,geometryError='';
  try{area=fieldGeometry(points).areaHa}catch(e){geometryError=(e as Error).message;}
  let dateError='';
  try{fieldWindows(before,event,after,today)}catch(e){dateError=(e as Error).message;}
  const clear=()=>{setResult(null);setError('');setRadar(null);setRadarError('')};
  const add=(p:Point)=>{setPoints(old=>old.length<MAX_VERTICES?[...old,p]:old);clear()};
  function locate(){
    if(!navigator.geolocation){setMessage('GPS unavailable. Use manual coordinates below.');return;}
    setGpsBusy(true);setMessage('');
    navigator.geolocation.getCurrentPosition(({coords})=>{
      setGpsBusy(false);setFocus({lat:coords.latitude,lon:coords.longitude,accuracy:coords.accuracy});setLat(String(coords.latitude));setLon(String(coords.longitude));
      setMessage('GPS accuracy about '+Math.round(coords.accuracy)+' m. This is a starting point only; trace your actual field, not the GPS accuracy circle.');
    },()=>{setGpsBusy(false);setMessage('Location unavailable or denied. Pan the map or enter coordinates manually.');},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  }
  function go(){
    const a=Number(lat),b=Number(lon);
    if(!lat.trim()||!lon.trim()||!Number.isFinite(a)||!Number.isFinite(b)||a<6||a>38||b<68||b>98){setMessage('Enter a valid latitude and longitude within the supported India extent.');return;}
    setFocus({lat:a,lon:b});setMessage('Map centred on your coordinates; trace the actual boundary.');
  }
  function importBoundary(){
    try{
      const data=JSON.parse(paste);
      const geom=data.type==='Feature'?data.geometry:data;
      if(geom.type!=='Polygon'||!Array.isArray(geom.coordinates)||geom.coordinates.length!==1)throw new Error('Paste one GeoJSON Polygon without holes.');
      const ring=geom.coordinates[0] as Point[];
      if(!Array.isArray(ring)||ring.length<4||JSON.stringify(ring[0])!==JSON.stringify(ring[ring.length-1]))throw new Error('Use a closed GeoJSON polygon ring.');
      const next=ring.slice(0,-1);const validated=fieldGeometry(next);
      setPoints(next);setFocus({lat:(validated.bbox[1]+validated.bbox[3])/2,lon:(validated.bbox[0]+validated.bbox[2])/2});setMessage('Imported boundary. Verify the shape on the map.');clear();
    }catch(e){setMessage((e as Error).message||'Invalid GeoJSON.');}
  }
  async function compareRadar(){
    if(area===null||dateError||busy)return;
    setRadarBusy(true);setRadar(null);setRadarError('');
    try{
      const body={scope:'radar',points,pre_date:before,post_date:after,disaster_date:event};
      let data:unknown;
      if(import.meta.env.DEV || import.meta.env.VITE_FIELD_BACKEND==='supabase'){
        const response=await supabase.functions.invoke('analyze',{body});
        if(response.error){const payload=await response.error.context?.json?.().catch(()=>null);setRadarError(response.error.context?.status===401?'Sign in again.':typeof payload?.error==='string'?payload.error:'Radar service unavailable.');return;}
        data=response.data;
      }else{
        const {data:auth}=await supabase.auth.getSession();
        const token=auth.session?.access_token;
        if(!token){setRadarError('Sign in again.');return;}
        const response=await fetch('/api/field-analysis',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
        data=await response.json().catch(()=>null);
        if(!response.ok){setRadarError(response.status===401?'Sign in again.':typeof (data as {error?:unknown})?.error==='string'?(data as {error:string}).error:'Radar service unavailable.');return;}
      }
      const parsed=radarResult.safeParse(data);
      if(!parsed.success||JSON.stringify(parsed.data.points)!==JSON.stringify(points)||parsed.data.pre_date!==before||parsed.data.post_date!==after||parsed.data.disaster_date!==event){setRadarError('No verified radar comparison returned. Try different dates.');return;}
      setRadar(parsed.data);
    }catch{setRadarError('Could not complete the radar comparison. Try again.');}finally{setRadarBusy(false);}
  }
  async function compare(){
    if(area===null||dateError||!crop||!disaster||!stage||busy)return;
    setLoading(true);setResult(null);setError('');
    try{
      const body={scope:'field',points,pre_date:before,post_date:after,disaster_date:event,crop,disaster,stage};
      let data:unknown;
      if(import.meta.env.DEV || import.meta.env.VITE_FIELD_BACKEND==='supabase'){
        const result=await supabase.functions.invoke('analyze',{body});
        if(result.error){
          const payload=await result.error.context?.json?.().catch(()=>null);
          setError(result.error.context?.status===401?'Sign in again.':typeof payload?.error==='string'?payload.error:'Field service unavailable. Configure Copernicus; no coarse fallback is used.');return;
        }
        data=result.data;
      }else{
        const {data:session}=await supabase.auth.getSession();
        const token=session.session?.access_token;
        if(!token){setError('Sign in again.');return;}
        const response=await fetch('/api/field-analysis',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
        data=await response.json().catch(()=>null);
        if(!response.ok){setError(response.status===401?'Sign in again.':typeof (data as {error?:unknown})?.error==='string'?(data as {error:string}).error:'Field service unavailable. Check backend configuration.');return;}
      }
      const value=fieldResult.safeParse(data);
      if(!value.success||JSON.stringify(value.data.points)!==JSON.stringify(points)||value.data.pre_date!==before||value.data.post_date!==after||value.data.disaster_date!==event||value.data.crop!==crop||value.data.disaster!==disaster||value.data.stage!==stage){
        setError('No verified field result returned. Try again; a district result cannot be used for this field.');return;
      }
      setResult(value.data);
    }catch{setError('Could not complete the field comparison. Check your connection or try other dates.');}finally{setLoading(false);}
  }
  return <div className="mt-8 space-y-5">
    <div className="grid xl:grid-cols-[1.45fr_1fr] gap-5 items-start">
      <Card className="rounded-2xl p-4 sm:p-6 space-y-4">
        <div><p className="overline text-primary">01 / Field boundary</p><h2 className="text-2xl font-semibold">Outline your field</h2><p className="text-sm text-muted-foreground mt-2">Zoom in and click the corners in order. The last corner connects back to the first. Use a known boundary or verified coordinates; the street map is not a cadastral or satellite image.</p></div>
        <div className="flex gap-2 flex-wrap"><Button type="button" onClick={locate} disabled={gpsBusy||busy} size="sm"><LocateFixed/>{gpsBusy?'Locating…':'Use precise GPS'}</Button><Button type="button" size="sm" variant="outline" disabled={!points.length||busy} onClick={()=>{setPoints(p=>p.slice(0,-1));clear()}}><Undo2/>Undo corner</Button><Button type="button" size="sm" variant="outline" disabled={!points.length||busy} onClick={()=>{setPoints([]);clear()}}><Trash2/>Clear boundary</Button></div>
        <FieldMap points={points} onAdd={add} focus={focus} disabled={busy}/>
        <p className="text-xs text-muted-foreground">Your device position is not sent as a separate GPS record. OpenStreetMap receives tile requests for the displayed area. When you submit, CropScope sends your selected polygon to Copernicus for satellite statistics; it does not intentionally save that polygon.</p>
        <div className="flex justify-between gap-2 text-sm"><strong>{points.length} / {MAX_VERTICES} corners</strong><strong>{area===null?'No valid boundary yet':area.toFixed(2)+' ha · '+(area*2.47105).toFixed(2)+' acres'}</strong></div>
        {points.length>0&&area===null&&<p className="text-sm text-destructive" role="status">{geometryError}</p>}
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end"><label className="text-xs font-semibold">Latitude<Input aria-label="Map latitude" value={lat} onChange={e=>setLat(e.target.value)} inputMode="decimal" placeholder="17.40" disabled={busy}/></label><label className="text-xs font-semibold">Longitude<Input aria-label="Map longitude" value={lon} onChange={e=>setLon(e.target.value)} inputMode="decimal" placeholder="78.50" disabled={busy}/></label><Button type="button" variant="outline" onClick={go} disabled={busy}><MapPin/>Go</Button></div>
        <details className="border-t pt-3"><summary className="text-sm font-semibold cursor-pointer">Import a precise GeoJSON boundary</summary><textarea aria-label="GeoJSON polygon" value={paste} onChange={e=>setPaste(e.target.value)} rows={3} className="mt-2 w-full rounded-md border p-2 text-sm font-mono" disabled={busy} placeholder='{"type":"Polygon","coordinates":[[[lon,lat],...]]}'/><Button type="button" size="sm" variant="outline" disabled={busy||!paste} onClick={importBoundary}>Import boundary</Button></details>
        {message&&<p className="text-sm" role="status">{message}</p>}
        {focus&&<a className="text-xs underline text-primary" target="_blank" rel="noopener noreferrer" href={'https://www.google.com/maps/@'+focus.lat+','+focus.lon+',18z/data=!3m1!1e3'}>Optional: inspect this location in Google satellite view (opens externally)</a>}
      </Card>
      <Card className="rounded-2xl p-5 sm:p-6">
        <form onSubmit={e=>{e.preventDefault();void compare()}} onChange={clear}><fieldset disabled={busy} className="space-y-4"><legend className="font-display text-2xl font-semibold">02 / Disaster comparison</legend>
          <Choice<Crop> label="Crop" values={CROPS} value={crop} onChange={setCrop}/><Choice<Disaster> label="Disaster" values={DISASTERS} value={disaster} onChange={setDisaster}/><Choice<Stage> label="Growth stage" values={STAGES} value={stage} onChange={setStage}/>
          {([['Before disaster',before,setBefore],['Disaster date',event,setEvent],['After disaster',after,setAfter]] as const).map(([label,value,set])=><label key={label} className="block text-sm font-semibold">{label}<Input type="date" min={FIELD_MIN_DATE} max={today} value={value} onChange={e=>set(e.target.value)} className="mt-2 h-11" required/></label>)}
          <p className="text-sm text-muted-foreground">Dates use UTC. Imagery windows are limited to the correct side of the event, exclude the disaster day, and span at most ±7 days around each chosen date.</p>
          {before&&event&&after&&dateError&&<p role="status" className="text-sm text-destructive">{dateError}</p>}
          <Button className="h-12 w-full" disabled={area===null||!!dateError||!crop||!stage||!disaster||busy}>{loading?<><Loader2 className="animate-spin"/>Comparing field…</>:'Analyse selected field'}</Button>
          <p className="text-xs text-muted-foreground">Requires Sentinel-2 Copernicus credentials and sufficient clear pixels. NASA MODIS district results cannot substitute for a field.</p>
          {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {disaster==='Flood / waterlogging'&&<><Button type="button" variant="outline" className="w-full h-12" disabled={area===null||!!dateError||busy} onClick={()=>void compareRadar()}>{radarBusy?<><Loader2 className="animate-spin"/>Comparing radar…</>:'Compare Sentinel-1 radar'}</Button>
            <p className="text-xs text-muted-foreground">Cloud-independent VV/VH backscatter. Requires repeat-orbit acquisitions; never replaces NDVI or estimates crop loss.</p>
            {radarError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{radarError}</p>}</>}
        </fieldset></form>
      </Card>
    </div>
    {result&&<Card className="rounded-2xl p-5 sm:p-8 space-y-4" aria-live="polite">
      <div className="flex justify-between flex-wrap gap-2 items-start"><div><p className="overline text-primary">03 / Field observations</p><h2 className="text-3xl font-semibold">{result.crop} · {result.area_ha.toFixed(2)} ha</h2><p className="text-sm text-muted-foreground">{result.provider} · ~10 m · {result.disaster} on {result.disaster_date}</p></div><Button variant="outline" onClick={()=>download(result)}><Download/>Download field report</Button></div>
      <div className="grid sm:grid-cols-2 gap-4">{[result.before,result.after].map((o,i)=><div key={i} className="rounded-xl bg-muted p-5"><p className="overline">{i?'After':'Before'}</p><p className="text-4xl font-bold tabular-nums mt-2">{o.mean.toFixed(3)}</p><p className="text-sm mt-1">{o.from} – {o.to}</p><div className="relative rounded h-2 mt-4 bg-card"><div className="absolute h-2 rounded bg-primary" style={{left:Math.min(50,50+o.mean*50)+'%',width:Math.abs(o.mean)*50+'%'}}/><div className="absolute left-1/2 h-2 border-l border-foreground"/></div><p className="text-sm mt-3">{o.valid_pixels} valid pixels · ~{i?result.after_coverage:result.before_coverage}% estimated coverage</p></div>)}</div>
      <p className="font-semibold text-xl">{result.classification} · {result.ndvi_change>0?'+':''}{result.ndvi_change.toFixed(3)} NDVI</p><p className="text-sm">Relative NDVI decline: {result.relative_drop_percent===null?'Not available (low baseline)':result.relative_drop_percent.toFixed(1)+'%'}; not a crop-loss percentage.</p>
      <p className="text-sm text-muted-foreground">{result.footprint} Sampling is approximate; cloud masks may differ. NDVI cannot establish the cause, yield loss, or a treatment prescription.</p>
    </Card>}
    {radar&&<RadarObservations result={radar}/>}
    {crop&&disaster&&stage&&<Card className="rounded-2xl p-5 sm:p-8 space-y-3"><div className="flex items-center gap-2 text-primary"><Sprout/><p className="overline">04 / Recovery checklist</p></div><h2 className="text-2xl font-semibold">{crop} · {disaster}</h2><p className="text-sm text-muted-foreground">{result?'Conditional guidance using the reported crop, stage, event and NDVI signal.':'Preliminary guidance from your reported crop, stage and event, not a satellite diagnosis.'}</p><ul className="list-disc pl-5 space-y-2 text-sm">{recoveryTips(crop,disaster,stage,result?.ndvi_change??null).map(t=><li key={t}>{t}</li>)}</ul><p className="text-xs font-semibold">Source material (check current local advisory before treatment)</p><ul className="text-xs space-y-2">{recoverySources.map(s=><li key={s.url}><a className="underline text-primary" target="_blank" rel="noreferrer" href={s.url}>{s.title}</a></li>)}</ul></Card>}
  </div>;
}
