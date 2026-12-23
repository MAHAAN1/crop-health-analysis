import { expect,it } from 'vitest';
import { fieldGeometry,fieldWindows,fieldCoverage,type Point } from '../../supabase/functions/_shared/field';
import { recoveryTips } from '@/lib/recovery';
const field:Point[]=[[78.4,17.5],[78.401,17.5],[78.401,17.501],[78.4,17.501]];
it('validates and closes a polygon at about 10m resolution',()=>{
  const data=fieldGeometry(field);
  expect(data.geometry.coordinates[0]).toEqual([...field,field[0]]);
  expect(data.areaHa).toBeGreaterThan(1);
  expect(data.width).toBeLessThan(15);
  expect(data.expectedPixels).toBeGreaterThan(100);
});
it.each([
  [[78.4,17.5],[78.401,17.501],[78.4,17.501],[78.401,17.5]],
  [[78.4,17.5],[78.40001,17.5],[78.40001,17.50001],[78.4,17.50001]],
  [[78.4,17.5],[78.5,17.5],[78.5,17.6],[78.4,17.6]],
  [[0,0],[0,1],[1,1]],
  [...field,field[0]],
].map(points=>[points]))('rejects crossed, tiny, oversized, unsupported and duplicate boundaries',points=>expect(()=>fieldGeometry(points as Point[])).toThrow());
it('never includes the event day in either satellite period',()=>{
  const [a,b]=fieldWindows('2025-01-09','2025-01-10','2025-01-11','2025-01-12');
  expect(a.to).toBe('2025-01-10T00:00:00.000Z');
  expect(b.from).toBe('2025-01-11T00:00:00.000Z');
  expect(b.to).toBe('2025-01-13T00:00:00.000Z');
  expect(()=>fieldWindows('2025-01-10','2025-01-10','2025-01-11','2025-01-12')).toThrow();
});
it('rejects insufficient clear pixels',()=>{
  expect(()=>fieldCoverage(10,100)).toThrow();
  expect(()=>fieldCoverage(8,10)).toThrow();
  expect(fieldCoverage(75,100)).toBe(75);
});
it('tailors recovery to crop, stage and reported event, never a chemical dose',()=>{
  const tips=recoveryTips('Maize','Flood / waterlogging','Seedling / establishment',-.2).join(' ');
  expect(tips).toMatch(/yellowing/);
  expect(tips).toMatch(/seedlings/);
  expect(tips).toMatch(/drainage/);
  expect(tips).toMatch(/before applying fertilizer/);
  expect(recoveryTips('Rice / paddy','Drought / heat','Near harvest',null).join(' ')).toMatch(/root-zone moisture/);
});
