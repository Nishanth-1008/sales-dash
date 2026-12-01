export const keyOf = (v) => {
  if (v == null || v === '') return '';
  if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
  if (typeof v === 'number') return String(v);
  return String(v).trim();
};
export const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
export const monthIdx = (s) => {
  const t = String(s ?? '').trim().toLowerCase();
  if (!t || t.length > 12) return -1;
  const i = MONTHS.indexOf(t.slice(0, 3));
  return i >= 0 && /^[a-z]+$/.test(t) ? i : -1;
};
export function colLetter(i) {
  let s = '';
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}
export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const FMT = { locale: 'en-IN', decimals: 'auto', compact: 'none', pct: 1 };
export function setFmt(f) { Object.assign(FMT, { locale: 'en-IN', decimals: 'auto', compact: 'none', pct: 1 }, f || {}); }
const UNITS = { k: [1e3, 'K'], lakh: [1e5, 'L'], crore: [1e7, 'Cr'], million: [1e6, 'M'], billion: [1e9, 'B'] };
export function fmtNum(v, d) {
  if (!isNum(v)) return '–';
  let x = v, suf = '';
  const u = UNITS[FMT.compact];
  if (u && Math.abs(v) >= u[0]) { x = v / u[0]; suf = u[1]; }
  const a = Math.abs(x);
  const axis = d === 0;
  const dec = axis ? (suf ? 1 : 0) : FMT.decimals === 'auto' ? (suf ? 2 : a >= 1000 ? 0 : a >= 100 ? 1 : d ?? 2) : Number(FMT.decimals);
  return x.toLocaleString(FMT.locale, { maximumFractionDigits: dec, minimumFractionDigits: axis || FMT.decimals === 'auto' ? 0 : dec }) + suf;
}
export const fmtPct = (v, d) => (isNum(v) ? `${v.toFixed(d ?? FMT.pct)}%` : '–');
export function fmtCell(v, col) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return col?.ratio ? v.toLocaleString(FMT.locale, { maximumFractionDigits: 4 }) : fmtNum(v, 3);
  return String(v);
}
export function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }
