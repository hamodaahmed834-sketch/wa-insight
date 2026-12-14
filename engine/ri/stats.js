// Small statistics helpers. Everything here is deterministic: same messages in,
// same numbers out. No sampling, no randomness, no model.

export const HOUR = 3600000;
export const DAY = 86400000;

export function time(t) {
  const v = Date.parse(t);
  return Number.isFinite(v) ? v : null;
}

export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function percentile(values, p) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const i = Math.min(v.length - 1, Math.max(0, Math.round((p / 100) * (v.length - 1))));
  return v[i];
}

export function mean(values) {
  const v = values.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function stdev(values) {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return null;
  const m = mean(v);
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
}

export function cv(values) {
  const m = mean(values);
  const s = stdev(values);
  if (m === null || s === null || m === 0) return null;
  return s / Math.abs(m);
}

export function share(part, whole) {
  return whole ? Number((part / whole).toFixed(3)) : 0;
}

export function round(x, d = 2) {
  return x === null || x === undefined || Number.isNaN(x) ? null : Number(x.toFixed(d));
}

export function dayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function weekKey(ms) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

export function monthKey(ms) {
  return new Date(ms).toISOString().slice(0, 7);
}

export function clamp(x, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, x));
}

// A 0-100 balance score: 50 means an even split between the two parties.
export function balanceScore(a, b) {
  const total = a + b;
  if (!total) return null;
  return round(clamp(100 * (1 - Math.abs(a - b) / total), 0, 100), 1);
}
