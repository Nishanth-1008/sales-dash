import * as XLSX from 'xlsx';
import { keyOf, colLetter, monthIdx, hashString, isNum, slug } from './util.ts';

const ERR = /^#(DIV\/0!|N\/A|REF!|VALUE!|NAME\?|NUM!|NULL!)$/;
const NUMLIKE = /^-?\d+(\.\d+)?$/;
const DATE_ISO = /^\d{4}-\d{1,2}-\d{1,2}([T ]|$)/;
const TOTAL = /^\s*(grand\s*total|sub\s*-?\s*total|overall\s*total|total)\s*$/i;
const DATE_DMY = /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/;
export const SUPPORTED = ['.xlsx', '.xls', '.xlsb', '.xlsm', '.csv'];

const empty = (v: unknown) => v == null || (typeof v === 'string' && v.trim() === '');

function cleanCell(v: unknown, stats: { errors: number }) {
  if (v == null) return null;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return null;
    if (ERR.test(t)) { stats.errors++; return null; }
    return t;
  }
  if (typeof v === 'number' && !Number.isFinite(v)) { stats.errors++; return null; }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return v;
}

function detectBlocks(aoa: any[][]) {
  const width = aoa.reduce((m: number, r: any[]) => Math.max(m, r.length), 0);
  const has = Array(width).fill(false);
  aoa.forEach((r: any[]) => r.forEach((v: unknown, c: number) => { if (!empty(v)) has[c] = true; }));
  const groups: [number, number][] = [];
  for (let c = 0; c < width; c++) {
    if (!has[c]) continue;
    let e = c;
    while (e + 1 < width && has[e + 1]) e++;
    groups.push([c, e]);
    c = e;
  }
  const blocks: any[] = [];
  for (const [c0, c1] of groups) {
    const rows = aoa.map((r: any[]) => { const o: any[] = []; for (let c = c0; c <= c1; c++) o.push(r[c] ?? null); return o; });
    const need = Math.min(2, c1 - c0 + 1);
    let h = rows.findIndex((r: any[]) => {
      const ne = r.filter((v: unknown) => !empty(v));
      if (ne.length < need) return false;
      const strs = ne.filter((v: unknown) => typeof v === 'string' && !NUMLIKE.test(v.trim())).length;
      return strs / ne.length >= 0.6;
    });
    if (h < 0) h = rows.findIndex((r: any[]) => r.some((v: unknown) => !empty(v)));
    if (h < 0) continue;
    const data: any[] = []; const dataIdx: number[] = [];
    rows.forEach((r: any[], ri: number) => { if (ri > h && r.some((v: unknown) => !empty(v))) { data.push(r); dataIdx.push(ri); } });
    blocks.push({ c0, c1, headerRow: h, header: rows[h], data, dataIdx });
  }
  return blocks;
}

function uniqueLabels(header: any[], c0: number) {
  const seen = new Map<string, number>();
  return header.map((h: unknown, i: number) => {
    let l = empty(h) ? `Column ${colLetter(c0 + i)}` : String(h instanceof Date ? keyOf(h) : h).replace(/\s+/g, ' ').trim();
    const n = (seen.get(l) || 0) + 1;
    seen.set(l, n);
    return n > 1 ? `${l} (${n})` : l;
  });
}

function parseDate(s: string) {
  if (DATE_ISO.test(s)) { const d = new Date(s); return isNaN(d.getTime()) ? null : d; }
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) { const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])); return isNaN(d.getTime()) ? null : d; }
  return null;
}

/** Build a typed table from header labels and raw row arrays. */
export function buildTable({ id, name, sheet, range, labels, matrix, kind = 'source', extra = {} }: { id: string; name: string; sheet: string; range: string; labels: string[]; matrix: any[][]; kind?: string; extra?: any }) {
  const errStats = { errors: 0 };
  const rawRows = matrix.map((r: any[]) => r.map((v: unknown) => cleanCell(v, errStats)));
  const n = rawRows.length;
  const cols: any[] = labels.map((label: string, ci: number) => {
    let vals = rawRows.map((r: any[]) => r[ci] ?? null);
    const nn = vals.filter((v: unknown) => v != null);
    const nums = nn.filter(isNum).length;
    const dates = nn.filter((v: unknown) => v instanceof Date).length;
    const strs = nn.filter((v: unknown) => typeof v === 'string');
    const numStr = strs.filter((s: string) => NUMLIKE.test(s) && !/^0\d/.test(s)).length;
    const dateStr = strs.filter((s: string) => DATE_ISO.test(s) || DATE_DMY.test(s)).length;
    let type = 'empty';
    if (nn.length) {
      if (dates / nn.length >= 0.95) type = 'date';
      else if ((nums + numStr) / nn.length >= 0.95 && nums > 0) type = 'number';
      else if (nums === 0 && dateStr / nn.length >= 0.95) type = 'date';
      else type = 'string';
    }
    let invalid = 0;
    if (type === 'number') vals = vals.map((v: unknown) => (isNum(v) ? v : typeof v === 'string' && NUMLIKE.test(v) ? Number(v) : v == null ? null : (invalid++, null)));
    if (type === 'date') vals = vals.map((v: unknown) => (v instanceof Date ? v : typeof v === 'string' ? parseDate(v) : null));
    if (type === 'string') vals = vals.map((v: unknown) => (v == null ? null : v instanceof Date ? keyOf(v) : String(v)));
    const keys = vals.map(keyOf);
    const distinctSet = new Set<string>();
    let missing = 0, sum = 0, min = Infinity, max = -Infinity;
    for (let i = 0; i < n; i++) {
      if (keys[i] === '') { missing++; continue; }
      distinctSet.add(keys[i]);
      const v = vals[i];
      if (type === 'number') { sum += v; if (v < min) min = v; if (v > max) max = v; }
      else if (type === 'date') { const t = v.getTime(); if (t < min) min = t; if (t > max) max = t; }
    }
    const distinct = distinctSet.size;
    const present = n - missing;
    const unique = present > 1 && missing === 0 && distinct === n;
    const intOnly = type === 'number' && vals.every((v: unknown) => v == null || Number.isInteger(v));
    const ratio = /%|\bpct\b|percent|gr%|ach/i.test(label) && type === 'number';
    const monthShare = type === 'string' && present ? keys.filter((k: string) => monthIdx(k) >= 0).length / present : 0;
    const dayLike = (type === 'string' || type === 'number') && present > 1 && /date|day/i.test(label) && keys.every((k: string) => k === '' || (/^\d{1,2}$/.test(k) && +k >= 1 && +k <= 31));
    let role = 'ignore';
    if (type === 'date') role = 'date';
    else if (dayLike) role = 'day';
    else if (type === 'number') {
      if (intOnly && distinct >= 2 && distinct <= 12 && n >= distinct * 2 && /\b(fy|year|yr|qtr|quarter|week|month|class|grade|tier|zone)\b|^fy|year$/i.test(label)) role = 'dimension';
      else if ((unique || distinct / Math.max(present, 1) > 0.9) && intOnly && /(^|[\s_])(id|code|sku|key|no|number)$|[a-z]ID$/i.test(label)) role = 'id';
      else role = 'measure';
    } else if (type === 'string') {
      if (distinct <= 50 || distinct / Math.max(present, 1) <= 0.5) role = distinct <= 2000 ? 'dimension' : 'text';
      else if (unique || distinct / Math.max(present, 1) > 0.9) role = 'id';
      else role = 'text';
    }
    return {
      key: label, label, index: ci, type, role, detectedRole: role, vals, keys, ratio,
      isMonth: monthShare >= 0.8,
      stats: { n, missing, distinct, unique, invalid, min: isFinite(min) ? min : null, max: isFinite(max) ? max : null, sum: type === 'number' ? sum : null },
    };
  });
  const rows: any[] = new Array(n);
  for (let i = 0; i < n; i++) { const o: any = {}; for (const c of cols) o[c.key] = c.vals[i]; rows[i] = o; }
  cols.forEach((c: any) => { delete c.vals; });
  const seen = new Set<string>(); const dupMask = new Uint8Array(n); let duplicates = 0;
  for (let i = 0; i < n; i++) {
    const k = cols.map((c: any) => c.keys[i]).join('\u0001');
    if (seen.has(k)) { dupMask[i] = 1; duplicates++; } else seen.add(k);
  }
  let pk: any[] = cols.filter((c: any) => c.stats.unique && ['id', 'dimension', 'day', 'text'].includes(c.role)).map((c: any) => [c.key]);
  if (!pk.length && n > 1) {
    const cand = cols.filter((c: any) => ['dimension', 'id', 'day', 'date'].includes(c.role) && c.stats.missing === 0).slice(0, 8);
    outer: for (let size = 2; size <= 4; size++) {
      const combos: any[][] = []; const rec = (s: number, cur: any[]) => { if (cur.length === size) { combos.push(cur); return; } for (let i = s; i < cand.length; i++) rec(i + 1, [...cur, cand[i]]); }; rec(0, []);
      for (const combo of combos.slice(0, 300)) {
        const set = new Set<string>();
        for (let i = 0; i < n; i++) set.add(combo.map((c: any) => c.keys[i]).join('\u0001'));
        if (set.size === n) { pk = [combo.map((c: any) => c.key)]; break outer; }
      }
    }
  }
  const totalCells = n * cols.length;
  const missingCells = cols.reduce((s: number, c: any) => s + c.stats.missing, 0);
  return {
    id, name, sheet, range, kind, rows, cols, rowCount: n, ...extra,
    allIdx: Array.from({ length: n }, (_, i) => i), dupMask,
    quality: { duplicates, missingCells, totalCells, errorCells: errStats.errors, primaryKey: pk[0] || null, invalidNumbers: cols.reduce((s: number, c: any) => s + c.stats.invalid, 0) },
  };
}

export function parseWorkbook(buffer: Uint8Array | ArrayBuffer, fileName = 'workbook', fileSize = 0) {
  const ext = (fileName.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  if (!SUPPORTED.includes(ext)) throw new Error(`Unsupported file type "${ext || fileName}". Use ${SUPPORTED.join(', ')}.`);
  let wb: XLSX.WorkBook;
  try { wb = XLSX.read(buffer, { type: 'array', cellDates: true }); }
  catch (e) {
    throw new Error(ext === '.xlsb' ? 'This .xlsb file could not be read in the browser. Open it in Excel and save as .xlsx, then upload again.' : `Could not read the file: ${(e as Error).message}`);
  }
  if (!wb.SheetNames.length) throw new Error('The workbook contains no sheets.');
  const tables: any[] = []; const sheets: any[] = []; const warnings: string[] = [];
  for (const sn of wb.SheetNames) {
    const ws = wb.Sheets[sn];
    if (!ws || !ws['!ref']) { sheets.push({ name: sn, rows: 0, cols: 0, tableIds: [] }); warnings.push(`Sheet "${sn}" is empty.`); continue; }
    const r0 = XLSX.utils.decode_range(ws['!ref']);
    const aoa: any[] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    const blocks = detectBlocks(aoa);
    const ids: string[] = [];
    blocks.forEach((b: any, bi: number) => {
      const labels = uniqueLabels(b.header, r0.s.c + b.c0);
      let matrix = b.data.map((r: any[]) => r.slice());
      const totalRows: any[] = [];
      if (matrix.length >= 5) {
        const keep: any[] = [];
        matrix.forEach((r: any[], i: number) => {
          const isTotal = r.slice(0, 4).some((v: unknown) => typeof v === 'string' && TOTAL.test(v));
          if (isTotal) totalRows.push({ rowNumber: r0.s.r + b.headerRow + b.dataIdx[i] + 1, label: r.find((v: unknown) => typeof v === 'string' && TOTAL.test(v)).trim(), values: Object.fromEntries(labels.map((l: string, k: number) => [l, r[k]])) });
          else keep.push(r);
        });
        matrix = keep;
        if (totalRows.length) warnings.push(`Sheet "${sn}": excluded ${totalRows.length} total row${totalRows.length > 1 ? 's' : ''} (${totalRows.map((t: any) => `row ${t.rowNumber} "${t.label}"`).join(', ')}) so values are not double-counted. They are used only to reconcile against detail sums.`);
      }
      if (!matrix.length) { warnings.push(`Sheet "${sn}" block has headers but no data rows.`); return; }
      const rangeTxt = `${colLetter(r0.s.c + b.c0)}${r0.s.r + b.headerRow + 1}:${colLetter(r0.s.c + b.c1)}${r0.s.r + b.headerRow + 1 + matrix.length}`;
      const name = blocks.length > 1 ? `${sn} · block ${bi + 1} (${colLetter(r0.s.c + b.c0)}–${colLetter(r0.s.c + b.c1)})` : sn;
      const id = slug(name) || `t${tables.length}`;
      tables.push(buildTable({ id, name, sheet: sn, range: rangeTxt, labels, matrix, extra: { totalRows } }));
      ids.push(id);
    });
    sheets.push({ name: sn, rows: aoa.length, cols: r0.e.c - r0.s.c + 1, tableIds: ids, blocks: blocks.length });
  }
  if (!tables.length) throw new Error('No tabular data was found in this workbook.');
  const signature = hashString(tables.map((t: any) => `${t.name}|${t.cols.map((c: any) => c.label).join(',')}`).join('||'));
  return { id: `${Date.now()}`, fileName, fileSize, loadedAt: new Date().toISOString(), signature, sheets, tables, warnings };
}
