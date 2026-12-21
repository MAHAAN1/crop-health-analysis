import type { AnalysisResult } from '../../supabase/functions/_shared/analysis';
export function reportText(r: AnalysisResult) {
  return ['CropScope | Satellite vegetation comparison','==========================================',
    `District centre: ${r.district}`,`Requested dates: ${r.pre_date} → ${r.post_date}`,`Source: ${r.provider}`,
    r.fallback_reason ? `Fallback reason: ${r.fallback_reason}` : '',`Spatial footprint: ${r.footprint}`,
    `Before observed period: ${r.before.from} → ${r.before.to}`,`After observed period: ${r.after.from} → ${r.after.to}`,
    `Composite dates: ${r.before.actual_date ?? 'Period mosaic; no single acquisition date'} / ${r.after.actual_date ?? 'Period mosaic; no single acquisition date'}`,
    `Mean NDVI before: ${r.before.mean.toFixed(4)}`,`Mean NDVI after: ${r.after.mean.toFixed(4)}`,
    `Signed NDVI change: ${r.ndvi_change >= 0 ? '+' : ''}${r.ndvi_change.toFixed(4)}`,
    `Relative NDVI drop: ${r.relative_drop_percent === null ? 'Not reported: baseline below 0.1' : r.relative_drop_percent.toFixed(1)+'%'}`,
    `Signal: ${r.classification}`,`Valid pixels: ${r.before.valid_pixels} / ${r.after.valid_pixels}`,
    '', 'NDVI measures greenness, not crop loss. Seasonal growth, harvest, water, clouds and land-cover differences can affect the signal. These centre samples are not district-wide cropland estimates. Validate in the field before drawing conclusions.',
    'MODIS uses nearest distinct 16-day composites within ±32 days; fill/invalid values excluded, no additional MODIS QA screening. Sentinel uses non-overlapping ±7-day windows clipped to today with SCL and dataMask filtering.',
  ].filter(Boolean).join('\n');
}
export function downloadReport(r: AnalysisResult, csv = false) {
  const url = URL.createObjectURL(new Blob([csv ? observationCsv(r) : reportText(r)],{type:csv ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8'}));
  const a = document.createElement('a'); a.href=url; a.download=`cropscope-${r.district.replace(/[^a-zA-Z0-9]/g,'_')}-${r.pre_date}-${r.post_date}.${csv ? "csv" : "txt"}`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function observationCsv(r: AnalysisResult) {
  const rows = [
    ["district", "source", "period", "requested_date", "from", "to", "mean_ndvi", "valid_pixels"],
    ...[r.before, r.after].map((o, i) => [
      r.district, r.provider, i === 0 ? "before" : "after", i === 0 ? r.pre_date : r.post_date,
      o.from, o.to, o.mean.toFixed(4), String(o.valid_pixels),
    ]),
  ];
  return rows.map(row => row.map(value => '"' + value.replace(/"/g, '""') + '"').join(",")).join("\r\n");
}
