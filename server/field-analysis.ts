/// <reference types="node" />
import process from "node:process";
import { compareRadar } from '../supabase/functions/_shared/radar.ts';
import { compareField } from '../supabase/functions/_shared/compareField.ts';
import { createSentinelClient } from '../supabase/functions/_shared/sentinel.ts';

const client=createSentinelClient(key=>process.env[key]);
const json=(data:unknown,status:number)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export const config={maxDuration:60};
export default {
  async fetch(req:Request){
    if(req.method!=='POST')return json({error:'Use POST.'},405);
    const header=req.headers.get('Authorization');
    if(!header?.startsWith('Bearer ')||!header.slice(7).trim())return json({error:'Sign in to compare a field.'},401);
    const url=process.env.VITE_SUPABASE_URL,key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if(!url||!key)return json({error:'Field service authentication is not configured.'},503);
    try{
      const response=await fetch(new URL('/auth/v1/user',url),{headers:{Authorization:header,apikey:key},redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!response.ok)return json({error:'Sign in again.'},401);
      const user=await response.json();
      if(typeof user?.id!=='string'||!user.id||user.is_anonymous)return json({error:'Sign in to compare a field.'},401);
    }catch{return json({error:'Could not verify your session. Try again.'},503);}
    if(Number(req.headers.get('Content-Length'))>16000)return json({error:'Boundary request is too large.'},413);
    let body:unknown;
    try{
      const text=await req.text();
      if(text.length>16000)return json({error:'Boundary request is too large.'},413);
      body=JSON.parse(text);
    }catch{return json({error:'Send a valid field request.'},400);}
    const result=body && typeof body==='object' && 'scope' in body && body.scope==='radar' ? await compareRadar(body,client) : await compareField(body,client);
    return json(result.data,result.status);
  },
};
