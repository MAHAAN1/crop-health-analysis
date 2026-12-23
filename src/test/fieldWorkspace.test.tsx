import { fireEvent,render,screen,waitFor } from '@testing-library/react';
import { expect,it,vi } from 'vitest';
import FieldWorkspace from '@/components/FieldWorkspace';
import type { Point } from '../../supabase/functions/_shared/field';
const invoke=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke}}}));
const points:Point[]=[[78.4,17.5],[78.401,17.5],[78.401,17.501],[78.4,17.501]];
vi.mock('@/components/FieldMap',()=>({default:()=>null}));
vi.mock('../components/FieldMap',()=>({default:()=>null}));
it('imports boundary, submits field data and clears stale results on crop change',async()=>{
  render(<FieldWorkspace/>);
  const change=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
  expect(screen.getByRole('button',{name:'Analyse selected field'})).toBeDisabled();
  fireEvent.click(screen.getByText('Import a precise GeoJSON boundary'));
  change('GeoJSON polygon',JSON.stringify({type:'Polygon',coordinates:[[...points,points[0]]]}));
  fireEvent.click(screen.getByRole('button',{name:'Import boundary'}));
  change('Crop','Maize');change('Disaster','Flood / waterlogging');change('Growth stage','Vegetative');
  change('Before disaster','2025-01-01');change('Disaster date','2025-01-15');change('After disaster','2025-02-01');
  const button=screen.getByRole('button',{name:'Analyse selected field'});
  expect(button).toBeEnabled();
  invoke.mockResolvedValueOnce({data:{scope:'field',district:'Selected field',provider:'Copernicus Data Space · Sentinel-2 L2A',fallback_reason:null,points,area_ha:1.18,before_coverage:80,after_coverage:78,pre_date:'2025-01-01',post_date:'2025-02-01',disaster_date:'2025-01-15',crop:'Maize',disaster:'Flood / waterlogging',stage:'Vegetative',footprint:'Selected polygon only',before:{mean:.6,from:'2024-12-25',to:'2025-01-08',actual_date:null,valid_pixels:80},after:{mean:.3,from:'2025-01-25',to:'2025-02-08',actual_date:null,valid_pixels:78},ndvi_change:-.3,relative_drop_percent:50,classification:'Strong decline',color:'severe'}});
  fireEvent.click(button);
  expect(await screen.findByText('Strong decline · -0.300 NDVI')).toBeInTheDocument();
  expect(invoke).toHaveBeenCalledWith('analyze',{body:{scope:'field',points,pre_date:'2025-01-01',post_date:'2025-02-01',disaster_date:'2025-01-15',crop:'Maize',disaster:'Flood / waterlogging',stage:'Vegetative'}});
  expect(screen.getByText(/yellowing, purple leaves/)).toBeInTheDocument();
  change('Crop','Rice / paddy');
  expect(screen.queryByText('Strong decline · -0.300 NDVI')).toBeNull();
  invoke.mockResolvedValueOnce({error:{context:{status:503,json:async()=>({error:'Copernicus not configured. No coarse NASA fallback.'})}}});
  fireEvent.click(button);
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Copernicus not configured'));
});

it('allows a separate flood radar request even when optical has no usable data',async()=>{
  render(<FieldWorkspace/>);
  const change=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
  fireEvent.click(screen.getByText('Import a precise GeoJSON boundary'));
  change('GeoJSON polygon',JSON.stringify({type:'Polygon',coordinates:[[...points,points[0]]]}));
  fireEvent.click(screen.getByRole('button',{name:'Import boundary'}));
  change('Crop','Maize');change('Disaster','Flood / waterlogging');change('Growth stage','Vegetative');
  change('Before disaster','2025-01-01');change('Disaster date','2025-01-15');change('After disaster','2025-02-01');
  invoke.mockResolvedValueOnce({error:{context:{status:422,json:async()=>({error:'No cloud-free pixels'})}}});
  fireEvent.click(screen.getByRole('button',{name:'Analyse selected field'}));
  expect(await screen.findByText('No cloud-free pixels')).toBeInTheDocument();
  invoke.mockResolvedValueOnce({data:{scope:'radar',provider:'Copernicus Data Space · Sentinel-1 GRD',points,area_ha:1.18,
    pre_date:'2025-01-01',post_date:'2025-02-01',disaster_date:'2025-01-15',platform:'S1A',direction:'DESCENDING',before_scene:'scene1',after_scene:'scene2',
    before:{date:'2025-01-01',vv_db:-10,vh_db:-20,coverage:98,valid_pixels:100},after:{date:'2025-01-25',vv_db:-13,vh_db:-23,coverage:98,valid_pixels:100},vv_change_db:-3,vh_change_db:-3}});
  fireEvent.click(screen.getByRole('button',{name:'Compare Sentinel-1 radar'}));
  expect(await screen.findByText('Sentinel-1 flood screening')).toBeInTheDocument();
  expect(screen.getByText('VV -3.00 dB · VH -3.00 dB')).toBeInTheDocument();
  expect(screen.getByText('No cloud-free pixels')).toBeInTheDocument();
  expect(invoke).toHaveBeenLastCalledWith('analyze',{body:{scope:'radar',points,pre_date:'2025-01-01',post_date:'2025-02-01',disaster_date:'2025-01-15'}});
  change('After disaster','2025-02-02');
  expect(screen.queryByText('Sentinel-1 flood screening')).toBeNull();
});
