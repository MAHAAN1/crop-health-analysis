const day = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function todayInIndia() {
  return iso(Date.now() + 5.5 * 3_600_000);
}

function isDay(date: string) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(date);
  return Number.isFinite(time) && iso(time) === date;
}

export function dateError(before: string, after: string) {
  if (!isDay(before) || !isDay(after)) return "Choose both dates.";
  if (after <= before) return "Choose an end date later than the start date.";
  if (after > todayInIndia()) return "Choose dates up to today.";
  return "";
}

// Split overlapping windows at the midpoint. The API end is exclusive.
export function windows(before: string, after: string) {
  const a = Date.parse(before), b = Date.parse(after);
  const split = a + Math.ceil((b - a) / (2 * day)) * day;
  const tomorrow = Date.parse(todayInIndia()) + day;
  function interval(start: number, end: number) {
    return { from: iso(start), to: iso(end), last: iso(end - day), days: (end - start) / day };
  }
  return [
    interval(a - 7 * day, Math.min(a + 8 * day, split)),
    interval(Math.max(b - 7 * day, split), Math.min(b + 8 * day, tomorrow)),
  ];
}
