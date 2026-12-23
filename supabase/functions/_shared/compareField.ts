import { metrics, type Period } from './analysis.ts';
import { fieldGeometry,fieldCoverage,fieldWindows,CROPS,DISASTERS,STAGES, type Point } from './field.ts';
import { ProviderFailure, type createSentinelClient } from './sentinel.ts';

function validBody(body:unknown):body is {scope:'field';points:Point[];pre_date:string;post_date:string;disaster_date:string;crop:string;disaster:string;stage:string}{
  if(!body||typeof body!=='object'||Array.isArray(body))return false;
  const b=body as Record<string,unknown>;
  const keys=['scope','points','pre_date','post_date','disaster_date','crop','disaster','stage'];
  return Object.keys(b).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k))&&b.scope==='field'&&Array.isArray(b.points)&&
    ['pre_date','post_date','disaster_date'].every(k=>typeof b[k]==='string')&&
    (CROPS as readonly unknown[]).includes(b.crop)&&(DISASTERS as readonly unknown[]).includes(b.disaster)&&(STAGES as readonly unknown[]).includes(b.stage);
}
export async function compareField(body:unknown,client:ReturnType<typeof createSentinelClient>){
  const fail=(error:string,status:number)=>({data:{error},status});
  if(!validBody(body))return fail('Choose a valid field boundary, crop, disaster, stage and dates.',400);
  const {points,pre_date,post_date,disaster_date,crop,disaster,stage}=body;
  let field:ReturnType<typeof fieldGeometry>,periods:[Period,Period];
  try{
    field=fieldGeometry(points);
    periods=fieldWindows(pre_date,disaster_date,post_date,new Date().toISOString().slice(0,10));
  }catch(error){return fail(error instanceof Error?error.message:'Invalid field or dates.',400);}
  try{
    const token=await client.sentinelToken();
    const [before,after]=await Promise.all(periods.map(period=>client.sentinelMean(token,field.bbox,period,field)));
    let before_coverage:number,after_coverage:number;
    try{
      before_coverage=fieldCoverage(before.valid_pixels,field.expectedPixels);
      after_coverage=fieldCoverage(after.valid_pixels,field.expectedPixels);
    }catch(error){return fail(error instanceof Error?error.message:'Insufficient field coverage.',422);}
    return {data:{scope:'field',district:'Selected field',pre_date,post_date,disaster_date,crop,disaster,stage,
      provider:'Copernicus Data Space · Sentinel-2 L2A',fallback_reason:null,
      footprint:'Selected polygon only, nominal 10 m sampling. Cloud and shadow mask applied; valid pixels may differ between periods.',
      points,area_ha:field.areaHa,before_coverage,after_coverage,before,after,...metrics(before.mean,after.mean)},status:200};
  }catch(error){
    const reason=error instanceof ProviderFailure?error.safeReason:'Field satellite request could not complete.';
    return fail(reason+' Field mode never substitutes coarse NASA MODIS pixels. Try another date or contact the administrator to configure Copernicus.',reason.includes('no usable cloud-filtered pixels')?422:503);
  }
}
