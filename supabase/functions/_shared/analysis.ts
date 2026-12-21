export const DAY = 86400000;
export type Period = { from: string; to: string };
export type Observation = Period & { mean: number; actual_date: string | null; valid_pixels: number };
export type AnalysisResult = {
  district: string; pre_date: string; post_date: string;
  provider: string; fallback_reason: string | null; footprint: string;
  before: Observation; after: Observation; ndvi_change: number;
  relative_drop_percent: number | null; classification: string; color: string;
};
export function validDate(value: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value && value <= today && value >= '2000-02-18';
}
export function windows(pre: string, post: string, today: string): [Period, Period] {
  const a = Date.parse(pre), b = Date.parse(post), end = Date.parse(today) + DAY;
  const midpoint = Math.floor((a + b) / (2 * DAY)) * DAY + DAY;
  const iso = (n: number) => new Date(n).toISOString();
  return [
    { from: iso(a - 7 * DAY), to: iso(Math.min(a + 8 * DAY, midpoint, end)) },
    { from: iso(Math.max(b - 7 * DAY, midpoint)), to: iso(Math.min(b + 8 * DAY, end)) },
  ];
}
export function modisDate(date: string) {
  const d = new Date(date), year = d.getUTCFullYear();
  return `A${year}${String(Math.floor((d.getTime() - Date.UTC(year, 0, 1)) / DAY) + 1).padStart(3, '0')}`;
}
export type ModisSubset = { calendar_date: string; modis_date: string; data: number[] };
export function modisObservations(rows: ModisSubset[], today: string): Observation[] {
  const unique = new Map<string, Observation>();
  for (const row of rows) {
    if (!validDate(row.calendar_date, today) || !Array.isArray(row.data)) continue;
    const end = new Date(Date.parse(row.calendar_date) + 15 * DAY).toISOString().slice(0, 10);
    if (end > today) continue; // Do not claim incomplete/future composites.
    const values = row.data.filter((n) => Number.isFinite(n) && n >= -2000 && n <= 10000);
    if (!values.length) continue;
    unique.set(row.calendar_date, {
      mean: values.reduce((a, b) => a + b, 0) / values.length * 0.0001,
      actual_date: row.calendar_date, from: row.calendar_date, to: end, valid_pixels: values.length,
    });
  }
  return [...unique.values()];
}
export function nearestDistinct(before: Observation[], after: Observation[], pre: string, post: string) {
  let best: [Observation, Observation] | null = null, score = Infinity;
  for (const a of before) for (const b of after) {
    if (Date.parse(b.from) - Date.parse(a.from) < 16 * DAY) continue;
    const next = Math.abs(Date.parse(a.from) - Date.parse(pre)) + Math.abs(Date.parse(b.from) - Date.parse(post));
    if (next < score) { best = [a, b]; score = next; }
  }
  return best;
}
export function metrics(pre: number, post: number) {
  const change = post - pre;
  return {
    ndvi_change: change,
    relative_drop_percent: pre >= 0.1 ? Math.max(0, Math.min(100, (pre - post) / pre * 100)) : null,
    classification: change > -0.1 ? 'Stable / greener' : change > -0.3 ? 'Moderate decline' : 'Strong decline',
    color: change > -0.1 ? 'healthy' : change > -0.3 ? 'moderate' : 'severe',
  };
}
