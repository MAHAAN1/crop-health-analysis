import { DAY, validDate, type Period } from './analysis.ts';

export type Point = [number, number]; // GeoJSON longitude, latitude
export const FIELD_MIN_DATE = '2018-01-01';
export const MAX_VERTICES = 40;
export const CROPS = ['Rice / paddy', 'Cotton', 'Maize', 'Pulses', 'Groundnut', 'Vegetables', 'Other / unknown'] as const;
export const DISASTERS = ['Flood / waterlogging', 'Drought / heat', 'Cyclone / wind / hail', 'Other / uncertain'] as const;
export const STAGES = ['Seedling / establishment', 'Vegetative', 'Flowering / grain or fruit filling', 'Near harvest', 'Unknown'] as const;
export type Crop = typeof CROPS[number];
export type Disaster = typeof DISASTERS[number];
export type Stage = typeof STAGES[number];

const cross = (a: Point,b: Point,c: Point) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const between = (a: number,b: number,c: number) => c >= Math.min(a,b)-1e-12 && c <= Math.max(a,b)+1e-12;
function intersects(a: Point,b: Point,c: Point,d: Point) {
  const x=cross(a,b,c), y=cross(a,b,d), z=cross(c,d,a), w=cross(c,d,b);
  const on=(p: Point,q: Point,r: Point,v: number)=>Math.abs(v)<1e-12 && between(p[0],q[0],r[0]) && between(p[1],q[1],r[1]);
  return (x*y<0 && z*w<0) || on(a,b,c,x) || on(a,b,d,y) || on(c,d,a,z) || on(c,d,b,w);
}
export function fieldGeometry(points: Point[]) {
  if (!Array.isArray(points) || points.length<3 || points.length>MAX_VERTICES)
    throw new Error('Draw 3–40 field corners in order.');
  if (points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<68||p[0]>98||p[1]<6||p[1]>38))
    throw new Error('Choose a field within the supported India geographic extent (longitude 68–98, latitude 6–38).');
  if (new Set(points.map(p=>p.join(','))).size!==points.length) throw new Error('Remove duplicate corners.');
  const n=points.length;
  for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){
    if(j===i+1 || (i===0&&j===n-1))continue;
    if(intersects(points[i],points[(i+1)%n],points[j],points[(j+1)%n]))throw new Error('Your boundary crosses itself. Trace its corners in order.');
  }
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const bbox=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  const metresPerLat=111195, metresPerLon=metresPerLat*Math.cos((bbox[1]+bbox[3])/2*Math.PI/180);
  const width=Math.ceil((bbox[2]-bbox[0])*metresPerLon/10),height=Math.ceil((bbox[3]-bbox[1])*metresPerLat/10);
  const area=Math.abs(points.reduce((acc,p,i)=>{
    const q=points[(i+1)%n];
    return acc+(p[0]-bbox[0])*(q[1]-bbox[1])-(q[0]-bbox[0])*(p[1]-bbox[1]);
  },0))/2*metresPerLon*metresPerLat;
  if (area<2500 || width<3 || height<3) throw new Error('Field is too small or narrow for a reliable 10 m Sentinel-2 comparison (minimum 0.25 ha).');
  if(area>20e6||width>800||height>800)throw new Error('Choose a smaller area (up to 2,000 ha and 8 km per side).');
  const expectedPixels=area/((bbox[2]-bbox[0])*metresPerLon/width*(bbox[3]-bbox[1])*metresPerLat/height);
  return {geometry:{type:'Polygon' as const,coordinates:[[...points,points[0]]]},bbox,width,height,areaHa:area/10000,expectedPixels};
}
export function fieldWindows(pre: string, disaster: string, post: string, today: string): [Period,Period] {
  if(![pre,disaster,post].every(d=>validDate(d,today)&&d>=FIELD_MIN_DATE)||!(pre<disaster&&disaster<post))
    throw new Error('Choose valid dates since 2018: before < disaster < after; no future dates.');
  const a=Date.parse(pre), b=Date.parse(post), d=Date.parse(disaster);
  const iso=(x: number)=>new Date(x).toISOString();
  return [
    {from:iso(Math.max(a-7*DAY,Date.parse(FIELD_MIN_DATE))),to:iso(Math.min(a+8*DAY,d))},
    {from:iso(Math.max(b-7*DAY,d+DAY)),to:iso(Math.min(b+8*DAY,Date.parse(today)+DAY))},
  ];
}
export function fieldCoverage(valid: number, expected: number) {
  if(!Number.isInteger(valid)||!Number.isFinite(expected)||expected<=0||valid<9||valid<expected*.5)
    throw new Error('Too few clear pixels for a reliable field comparison. Try another date or a larger field.');
  return Math.min(100,Math.round(valid/expected*100));
}
