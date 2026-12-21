import { STATES } from '../../supabase/functions/_shared/districts';
export function distanceKm(a: number, b: number, c: number, d: number) {
  const rad = Math.PI / 180;
  const x = Math.sin((c-a)*rad/2)**2 + Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
export function nearestCentre(lat: number, lon: number, stateName?: string) {
  const all = STATES.filter(s => !stateName || s.name === stateName).flatMap(state => state.regions.flatMap(region => region.districts.map(district => ({ state: state.name, region: region.name, district, distance: distanceKm(lat,lon,district.lat,district.lon) }))));
  if (!all.length) return null;
  const best = all.reduce((a,b) => a.distance < b.distance ? a : b);
  return best.distance <= 80 ? best : null;
}
