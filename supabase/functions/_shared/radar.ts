import { DAY, type Period } from './analysis.ts';
import { fieldGeometry, fieldWindows, type Point } from './field.ts';
import { ProviderFailure, type createSentinelClient } from './sentinel.ts';

export const RADAR_PROVIDER = 'Copernicus Data Space · Sentinel-1 GRD' as const;
type Field = ReturnType<typeof fieldGeometry>;
type Direction = 'ASCENDING'|'DESCENDING';
type Scene = { id:string; date:string; timestamp:number; platform:string; orbit:number; direction:Direction };

export const RADAR_SCRIPT = `//VERSION=3
function setup() {
  return {input:[{bands:["VV","VH","dataMask","shadowMask"]}],
    output:[{id:"vv",bands:1,sampleType:"FLOAT32"},{id:"vh",bands:1,sampleType:"FLOAT32"},{id:"dataMask",bands:1}]};
}
function evaluatePixel(s) {
  const valid=s.dataMask===1 && s.shadowMask===0 && s.VV>0 && s.VH>0;
  return {vv:[valid?s.VV:0],vh:[valid?s.VH:0],dataMask:[valid?1:0]};
}`;

// The GRD product identifier contains the spacecraft and absolute orbit.
// Repeat tracks on the SAME spacecraft repeat every 175 orbits / 12 days.
// Never compare opposite look directions, or different tracks/platforms.
export function radarScenes(data:unknown,period:Period):Scene[] {
  if(!data||typeof data!=='object'||!('features' in data)||!Array.isArray(data.features))return [];
  const out:Scene[]=[];
  for(const f of data.features){
    const id=typeof f?.id==='string'?f.id:'';
    const m=/^(S1[A-D])_IW_GRD[HF]_1SDV_(\d{8}T\d{6})_\d{8}T\d{6}_(\d{6})_/i.exec(id);
    const p=f?.properties;
    const direction=typeof p?.['sat:orbit_state']==='string'?p['sat:orbit_state'].toUpperCase():'';
    if(!m||!['ASCENDING','DESCENDING'].includes(direction))continue;
    const timestamp=Date.parse(p?.datetime);
    if(!Number.isFinite(timestamp)||timestamp<Date.parse(period.from)||timestamp>=Date.parse(period.to))continue;
    out.push({id,date:new Date(timestamp).toISOString().slice(0,10),timestamp,platform:m[1].toUpperCase(),orbit:Number(m[3]),direction:direction as Direction});
  }
  return out;
}

export function matchRadarScenes(before:Scene[],after:Scene[],pre:string,post:string){
  const target1=Date.parse(pre)+DAY/2,target2=Date.parse(post)+DAY/2;
  const uniquePass=(scene:Scene,scenes:Scene[])=>scenes.filter(s=>s.date===scene.date&&s.direction===scene.direction).every(s=>s.platform===scene.platform&&s.orbit===scene.orbit);
  const pairs=before.filter(a=>uniquePass(a,before)).flatMap(a=>after.filter(b=>uniquePass(b,after)&&a.platform===b.platform && a.direction===b.direction &&
    b.orbit>a.orbit && (b.orbit-a.orbit)%175===0 &&
    Math.abs((b.timestamp-a.timestamp)-(b.orbit-a.orbit)/175*12*DAY)<10*60*1000)
    .map(b=>({a,b,cost:Math.abs(a.timestamp-target1)+Math.abs(b.timestamp-target2)})));
  pairs.sort((p,q)=>p.cost-q.cost||p.a.id.localeCompare(q.a.id)||p.b.id.localeCompare(q.b.id));
  return pairs[0]??null;
}

async function catalog(token:string,field:Field,period:Period){
  const response=await fetch('https://sh.dataspace.copernicus.eu/catalog/v1/search',{
    method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
    body:JSON.stringify({bbox:field.bbox,datetime:period.from+'/'+new Date(Date.parse(period.to)-1).toISOString(),
      collections:['sentinel-1-grd'],limit:100}),
  });
  if(!response.ok)throw new ProviderFailure('Sentinel-1 catalog unavailable (HTTP '+response.status+').');
  const result=await response.json();
  if(result?.context?.next!==undefined)throw new ProviderFailure('Too many Sentinel-1 catalog candidates; choose narrower dates.');
  return radarScenes(result,period);
}

export function radarRequest(scene:Scene,field:Field) {
  // One UTC day on the selected spacecraft's repeat pass direction. A repeat
  // orbit cannot revisit this small AOI on the same day. Adjacent GRD slices
  // from the same pass may mosaic, which avoids cutting fields at slice edges.
  const from=scene.date+'T00:00:00Z',to=new Date(Date.parse(from)+DAY).toISOString();
  return {input:{bounds:{geometry:field.geometry,properties:{crs:'http://www.opengis.net/def/crs/EPSG/0/4326'}},
    data:[{type:'sentinel-1-grd',dataFilter:{acquisitionMode:'IW',polarization:'DV',orbitDirection:scene.direction,
      resolution:'HIGH',mosaickingOrder:'mostRecent'},
      processing:{backCoeff:'GAMMA0_TERRAIN',orthorectify:true,demInstance:'COPERNICUS_30',speckleFilter:{type:'LEE',windowSizeX:3,windowSizeY:3}}}]},
    aggregation:{timeRange:{from,to},aggregationInterval:{of:'P1D'},evalscript:RADAR_SCRIPT,width:field.width,height:field.height},
    calculations:{vv:{},vh:{}}};
}
export function parseRadarStats(data:unknown,field:Field,date:string){
  if(!data||typeof data!=='object'||!('data' in data)||!Array.isArray(data.data))throw new ProviderFailure('Sentinel-1 returned no usable radar samples.');
  const item=data.data.find(i=>typeof i?.interval?.from==='string'&&i.interval.from.slice(0,10)===date);
  const vv=item?.outputs?.vv?.bands?.B0?.stats,vh=item?.outputs?.vh?.bands?.B0?.stats;
  const valid=(s:typeof vv)=>Number(s?.sampleCount)-Number(s?.noDataCount??0);
  const n=valid(vv),m=valid(vh);
  if(!Number.isInteger(n)||n!==m||n<9||n<field.expectedPixels*.9||!Number.isFinite(vv?.mean)||!Number.isFinite(vh?.mean)||vv.mean<=0||vh.mean<=0)
    throw new ProviderFailure('Too few usable radar pixels across the selected field (90% estimated coverage required).');
  return {date,vv_db:10*Math.log10(vv.mean),vh_db:10*Math.log10(vh.mean),valid_pixels:n,coverage:Math.min(100,Math.round(n/field.expectedPixels*100))};
}

async function stats(token:string,scene:Scene,field:Field){
  const response=await fetch('https://sh.dataspace.copernicus.eu/statistics/v1',{
    method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    signal:AbortSignal.timeout(25000),body:JSON.stringify(radarRequest(scene,field)),
  });
  if(!response.ok)throw new ProviderFailure('Sentinel-1 statistics unavailable (HTTP '+response.status+').');
  return parseRadarStats(await response.json(),field,scene.date);
}

export async function compareRadar(body:unknown,client:Pick<ReturnType<typeof createSentinelClient>,'sentinelToken'>){
  const fail=(error:string,status:number)=>({data:{error},status});
  if(!body||typeof body!=='object'||Array.isArray(body))return fail('Choose a valid field and dates.',400);
  const b=body as Record<string,unknown>;
  const keys=['scope','points','pre_date','post_date','disaster_date'];
  if(Object.keys(b).length!==keys.length||!keys.every(k=>Object.prototype.hasOwnProperty.call(b,k))||b.scope!=='radar'||
    !Array.isArray(b.points)||typeof b.pre_date!=='string'||typeof b.post_date!=='string'||typeof b.disaster_date!=='string')
    return fail('Choose a valid field boundary and event dates.',400);
  let field:Field,periods:[Period,Period];
  try{field=fieldGeometry(b.points as Point[]);periods=fieldWindows(b.pre_date,b.disaster_date,b.post_date,new Date().toISOString().slice(0,10))}
  catch(e){return fail(e instanceof Error?e.message:'Invalid field or dates.',400);}
  try{
    const token=await client.sentinelToken();
    const [first,second]=await Promise.all(periods.map(p=>catalog(token,field,p)));
    const pair=matchRadarScenes(first,second,b.pre_date,b.post_date);
    if(!pair)return fail('No matching Sentinel-1 repeat-orbit acquisitions in both windows. Try dates about 12 days apart or extend the spacing. NDVI remains independent.',422);
    const [before,after]=await Promise.all([stats(token,pair.a,field),stats(token,pair.b,field)]);
    return {data:{scope:'radar',provider:RADAR_PROVIDER,points:b.points,area_ha:field.areaHa,
      pre_date:b.pre_date,post_date:b.post_date,disaster_date:b.disaster_date,platform:pair.a.platform,
      direction:pair.a.direction,before_scene:pair.a.id,after_scene:pair.b.id,before,after,
      vv_change_db:after.vv_db-before.vv_db,vh_change_db:after.vh_db-before.vh_db},status:200};
  }catch(e){
    const reason=e instanceof ProviderFailure?e.safeReason:'Sentinel-1 radar request could not complete.';
    return fail(reason+' No radar-derived NDVI or crop-loss estimate is substituted.',reason.includes('pixels')||reason.includes('samples')?422:503);
  }
}
