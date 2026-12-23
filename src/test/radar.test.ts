import {afterEach,expect,it,vi} from 'vitest';
import {compareRadar,matchRadarScenes,radarScenes,radarRequest,parseRadarStats} from '../../supabase/functions/_shared/radar';
import {fieldGeometry,fieldWindows,type Point} from '../../supabase/functions/_shared/field';
import {radarResult} from '@/lib/radarResult';

const points:Point[]=[[80.081,17.349],[80.087,17.349],[80.087,17.355],[80.081,17.355]];
const body={scope:'radar',points,pre_date:'2024-08-20',disaster_date:'2024-08-31',post_date:'2024-09-02'};
const field=fieldGeometry(points),window=fieldWindows(body.pre_date,body.disaster_date,body.post_date,'2026-01-01');
const feature=(date:string,orbit:number,direction='descending',platform='S1A')=>({id:platform+'_IW_GRDH_1SDV_'+date.replace(/-/g,'')+'T004100_'+date.replace(/-/g,'')+'T004130_'+String(orbit).padStart(6,'0')+'_000000_ABCD',properties:{datetime:date+'T00:41:00Z','sat:orbit_state':direction}});
const pre=feature('2024-08-20',10000),post=feature('2024-09-01',10175);
const one=(date:string,vv:number,vh:number,count=Math.round(field.expectedPixels))=>({data:[{interval:{from:date+'T00:00:00Z'},outputs:{vv:{bands:{B0:{stats:{mean:vv,sampleCount:count,noDataCount:0}}}},vh:{bands:{B0:{stats:{mean:vh,sampleCount:count,noDataCount:0}}}}}}]});
afterEach(()=>vi.unstubAllGlobals());
it('matches only repeat orbit, same direction and spacecraft',()=>{
  const a=radarScenes({features:[pre]},window[0]);
  const b=radarScenes({features:[post]},window[1]);
  expect(matchRadarScenes(a,b,body.pre_date,body.post_date)?.b.date).toBe('2024-09-01');
  for(const wrong of [feature('2024-09-01',10176),feature('2024-09-01',10175,'ascending'),feature('2024-09-01',10175,'descending','S1C')]){
    expect(matchRadarScenes(a,radarScenes({features:[wrong]},window[1]),body.pre_date,body.post_date)).toBeNull();
  }
  expect(matchRadarScenes(a,radarScenes({features:[post,feature('2024-09-01',10175,'descending','S1C')]},window[1]),body.pre_date,body.post_date)).toBeNull();
  expect(radarScenes({features:[feature('2024-08-31',10175)]},window[1])).toEqual([]);
});
it('requests only polygon with calibrated terrain-corrected dual-pol data',()=>{
  const s=radarScenes({features:[pre]},window[0])[0],req=radarRequest(s,field);
  expect(req.input.bounds.geometry).toEqual(field.geometry);
  expect(req.input.data[0]).toMatchObject({type:'sentinel-1-grd',dataFilter:{acquisitionMode:'IW',polarization:'DV',orbitDirection:'DESCENDING'},processing:{backCoeff:'GAMMA0_TERRAIN',orthorectify:true}});
  expect(req.aggregation.evalscript).toContain('shadowMask');
  expect(parseRadarStats(one(s.date,.1,.01),field,s.date)).toMatchObject({vv_db:-10,vh_db:-20});
  expect(()=>parseRadarStats(one(s.date,.1,.01,5),field,s.date)).toThrow(/Too few/);
  expect(()=>parseRadarStats(one(s.date,0,.01),field,s.date)).toThrow(/Too few/);
});
it('isolates radar evidence and fails closed for unavailable matched observations',async()=>{
  const token=vi.fn().mockResolvedValue('test-token');
  const fetch=vi.fn().mockResolvedValueOnce(Response.json({features:[pre]})).mockResolvedValueOnce(Response.json({features:[post]}))
    .mockResolvedValueOnce(Response.json(one('2024-08-20',.1,.01))).mockResolvedValueOnce(Response.json(one('2024-09-01',.05,.005)));
  vi.stubGlobal('fetch',fetch);
  const result=await compareRadar(body,{sentinelToken:token});
  expect(result.status).toBe(200);
  const parsed=radarResult.parse(result.data);
  expect(parsed.vv_change_db).toBeCloseTo(-3.0103);
  expect(parsed.vh_change_db).toBeCloseTo(-3.0103);
  expect(parsed).not.toHaveProperty('ndvi_change');
  expect(fetch).toHaveBeenCalledTimes(4);
  fetch.mockReset().mockResolvedValueOnce(Response.json({features:[pre]})).mockResolvedValueOnce(Response.json({features:[]}));
  expect((await compareRadar(body,{sentinelToken:token})).status).toBe(422);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect((await compareRadar({...body,extra:true},{sentinelToken:token})).status).toBe(400);
});
