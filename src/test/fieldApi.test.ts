import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import route from '../../server/field-analysis';
const sample={scope:'field',points:[[78.4,17.5],[78.401,17.5],[78.401,17.501],[78.4,17.501]],pre_date:'2025-01-09',disaster_date:'2025-01-10',post_date:'2025-01-11',crop:'Maize',disaster:'Flood / waterlogging',stage:'Vegetative'};
const request=(body:unknown,token='test')=>new Request('https://example.com/api/field-analysis',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{},body:JSON.stringify(body)});
const f=vi.fn();
beforeEach(()=>{
  vi.stubEnv('VITE_SUPABASE_URL','https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY','public-placeholder');
  vi.stubEnv('CDSE_CLIENT_ID','');vi.stubEnv('CDSE_CLIENT_SECRET','');
  vi.stubGlobal('fetch',f);
});
afterEach(()=>{f.mockReset();vi.unstubAllGlobals();vi.unstubAllEnvs()});
it('rejects anonymous or invalid sessions before satellite calls',async()=>{
  expect((await route.fetch(request(sample,''))).status).toBe(401);
  expect(f).not.toHaveBeenCalled();
  f.mockResolvedValueOnce(new Response(null,{status:401}));
  expect((await route.fetch(request(sample))).status).toBe(401);
  expect(f).toHaveBeenCalledTimes(1);
});
it('checks real auth identity and reports missing CDSE with no coarse fallback',async()=>{
  f.mockResolvedValueOnce(Response.json({id:'test-user',is_anonymous:false}));
  const r=await route.fetch(request(sample));
  expect(String(f.mock.calls[0][0])).toBe('https://example.supabase.co/auth/v1/user');
  expect(r.status).toBe(503);
  expect(await r.json()).toMatchObject({error:expect.stringContaining('OAuth is not configured')});
  expect(f).toHaveBeenCalledTimes(1);
});
it('uses the same bounded polygon and refuses low coverage',async()=>{
  vi.stubEnv('CDSE_CLIENT_ID','test-id');vi.stubEnv('CDSE_CLIENT_SECRET','test-secret');
  const stats=(mean:number,count:number)=>Response.json({data:[{outputs:{ndvi:{bands:{B0:{stats:{mean,sampleCount:132,noDataCount:132-count}}}}}}]});
  f.mockResolvedValueOnce(Response.json({id:'test-user'})).mockResolvedValueOnce(Response.json({access_token:'test-token'})).mockResolvedValueOnce(stats(.6,100)).mockResolvedValueOnce(stats(.3,80));
  const r=await route.fetch(request(sample));expect(r.status).toBe(200);
  const result=await r.json();expect(result.scope).toBe('field');expect(result.ndvi_change).toBe(-.3);
  expect(JSON.parse(f.mock.calls[2][1].body).input.bounds.geometry.coordinates[0]).toEqual([...sample.points,sample.points[0]]);
  expect(r.headers.get('Cache-Control')).toBe('no-store');
});
