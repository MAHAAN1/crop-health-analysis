import type { Crop, Disaster, Stage } from '../../supabase/functions/_shared/field';
export const recoverySources = [
  {title:'Telangana agricultural university: latest district advisories',url:'https://pjtau.edu.in/agromet-advisories/'},
  {title:'PJTAU: waterlogging and crop-specific guidance (2025 bulletin 58)',url:'https://www.pjtau.edu.in/files/amadvise/2025/pjtau-weather-bulletin-2025-058.pdf#page=7'},
  {title:'PJTAU: post-hailstorm management (bulletin 23)',url:'https://www.pjtau.edu.in/files/amadvise/2023/pjtsau-weather-bulletin-2023-023.pdf#page=10'},
  {title:'ICAR-CRIDA: soil moisture and drought contingency',url:'https://www.icar.gov.in/en/icar-crida-hyderabad-organises-awareness-programme-khet-bachao-abhiyan'},
] as const;
export function recoveryTips(crop:Crop,disaster:Disaster,stage:Stage,delta:number|null) {
  const tips:string[]=[];
  if(delta!==null&&delta<-.1)tips.push('Inspect several representative locations inside the selected boundary first, including low spots and healthier plants; document symptoms and compare with an unaffected field of the same crop and stage.');
  else if(delta!==null)tips.push('A stable or greener average does not rule out local damage. Check plants, roots and soil before concluding that the crop recovered.');
  if(disaster==='Flood / waterlogging'){
    tips.push('When it is safe, clear blocked drainage outlets and remove excess standing water; avoid field traffic and further irrigation while soil is saturated.');
    const byCrop:Partial<Record<Crop,string>>={
      'Rice / paddy':'Remove excess floodwater from submerged seedlings or recently transplanted rice; restore normal water depth for the variety and stage rather than drying the paddy completely.',
      Cotton:'Check for persistent yellowing or wilt after drainage; seek local diagnosis before choosing any fungicide or nutrient treatment.',
      Maize:'Check for yellowing, purple leaves, root damage or lodging after drainage; a nutrient problem and water stress can look similar.',
      Pulses:'Scout for root and stem rot or wilt once the excess water has drained.',
      Groundnut:'Check for waterlogged patches and pod/root rot; do not dig or harvest until field access is safe.',
      Vegetables:'Check nursery seedlings for damping-off and established plants for root or fruit rot; remove affected material only after assessment.',
    };
    if(byCrop[crop])tips.push(byCrop[crop]!);
  }else if(disaster==='Drought / heat'){
    tips.push('Check root-zone moisture, soil type and available irrigation water before irrigating; conserve moisture with suitable mulch and avoid unnecessary cultivation.');
    if(crop==='Rice / paddy')tips.push('Check irrigation availability and rice growth stage; ask the local extension officer about suitable water management for your variety and soil.');
    else if(crop==='Maize'||crop==='Cotton'||crop==='Pulses'||crop==='Groundnut')tips.push('Prioritize crop water needs at flowering and grain, boll or pod development where relevant; use locally recommended scheduling and available water.');
    else if(crop==='Vegetables')tips.push('Inspect wilting and fruit damage in the morning; drip irrigation and mulch may help conserve moisture if suitable for the crop.');
  }else if(disaster==='Cyclone / wind / hail'){
    tips.push('Wait until lightning, flooding and damaged power lines are no longer a hazard. Inspect broken stems, lodging and damaged leaves; drain excess rainwater.');
    if(crop==='Maize')tips.push('Assess stand survival, cob damage and grain development before deciding whether to retain or harvest the crop.');
    if(crop==='Rice / paddy')tips.push('Check lodged plants and panicle damage; monitor grain quality and disease symptoms after rain.');
    if(crop==='Vegetables')tips.push('Check damaged fruit and growing points for secondary rot; ask whether plants can recover or need replacement.');
  }else tips.push('Record the observed symptoms and recent weather, irrigation, pest pressure and harvest activity; the satellite index cannot identify the disaster cause.');
  if(stage==='Seedling / establishment')tips.push('Count live seedlings and gaps before deciding whether to replant. Discuss remaining sowing window and suitable short-duration varieties with the local agriculture officer.');
  if(stage==='Flowering / grain or fruit filling')tips.push('Inspect flowers, panicles, pods or fruit for losses and damage; protect surviving plants with a stage-specific locally recommended recovery plan.');
  if(stage==='Near harvest')tips.push('Check maturity, grain or fruit quality and safe access; protect harvested produce from rain and arrange drying or storage as appropriate.');
  if(stage==='Unknown')tips.push('Identify the actual growth stage before deciding on irrigation, nutrients, replanting or harvesting.');
  tips.push('Use the latest district agromet bulletin or ask a local agriculture officer/KVK before applying fertilizer, pesticide or disease treatment. Do not infer a chemical dose or percentage crop loss from NDVI.');
  return tips;
}
