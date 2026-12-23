import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Point } from '../../supabase/functions/_shared/field';

type Props={points:Point[];onAdd:(p:Point)=>void;focus:{lat:number;lon:number;accuracy?:number}|null;disabled:boolean};
export default function FieldMap({points,onAdd,focus,disabled}:Props){
  const host=useRef<HTMLDivElement>(null), map=useRef<L.Map|null>(null), marks=useRef<L.LayerGroup|null>(null), position=useRef<L.LayerGroup|null>(null);
  const active=useRef({onAdd,disabled});
  useEffect(()=>{active.current={onAdd,disabled}},[onAdd,disabled]);
  useEffect(()=>{
    if(!host.current)return;
    const m=L.map(host.current,{maxZoom:19,scrollWheelZoom:false,preferCanvas:true}).setView([17.4,78.5],10);
    map.current=m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',updateWhenIdle:true}).addTo(m);
    marks.current=L.layerGroup().addTo(m);
    position.current=L.layerGroup().addTo(m);
    m.on('click',(event:L.LeafletMouseEvent)=>{
      if(!active.current.disabled)active.current.onAdd([+event.latlng.lng.toFixed(6),+event.latlng.lat.toFixed(6)]);
    });
    const resize=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>m.invalidateSize()):null;
    resize?.observe(host.current);
    return ()=>{resize?.disconnect();m.remove();map.current=null;marks.current=null;position.current=null};
  },[]);
  useEffect(()=>{
    const group=marks.current;if(!group)return;
    group.clearLayers();
    const coords=points.map(([lon,lat])=>L.latLng(lat,lon));
    if(coords.length>=3)L.polygon(coords,{color:'#166534',weight:3,fillOpacity:.20,interactive:false}).addTo(group);
    else if(coords.length===2)L.polyline(coords,{color:'#166534',weight:3,interactive:false}).addTo(group);
    coords.forEach((p,i)=>L.circleMarker(p,{color:'#fff',fillColor:'#166534',fillOpacity:1,radius:5,weight:2,interactive:false}).bindTooltip(String(i+1),{permanent:true,direction:'top',className:'field-corner'}).addTo(group));
  },[points]);
  useEffect(()=>{
    const m=map.current, group=position.current;if(!m||!group||!focus)return;
    m.setView([focus.lat,focus.lon],17);group.clearLayers();
    if(focus.accuracy!==undefined){
      L.circle([focus.lat,focus.lon],{radius:Math.max(1,focus.accuracy),color:'#2563eb',fillOpacity:.13,interactive:false}).addTo(group);
      L.circleMarker([focus.lat,focus.lon],{radius:6,color:'#fff',fillColor:'#2563eb',fillOpacity:1,interactive:false}).addTo(group);
    }
  },[focus]);
  return <div className="relative isolate rounded-xl overflow-hidden border bg-muted"><div ref={host} style={{height:'clamp(320px,48vh,500px)'}} aria-label="Interactive field boundary map" />
    <div className="absolute top-2 right-2 z-[500] pointer-events-none rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold shadow text-foreground">Click to add field corners</div></div>;
}
