import * as XLSX from 'xlsx';
import { keyOf } from './util';

const cell = (v: unknown) => (v instanceof Date ? keyOf(v) : v ?? '');
export function tableToAoA(table: any, idx: number[], colKeys?: string[]) {
  const cols = table.cols.filter((c: any) => !colKeys || colKeys.includes(c.key));
  return [cols.map((c: any) => c.label), ...idx.map((i: number) => cols.map((c: any) => cell(table.rows[i][c.key])))];
}
function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export function downloadCSV(aoa: any[][], name: string) {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  save(new Blob(['﻿' + XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv;charset=utf-8' }), name.endsWith('.csv') ? name : `${name}.csv`);
}
const safeSheet = (n: string, used: Set<string>) => { let s = n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet'; let k = 2; const base = s; while (used.has(s.toLowerCase())) s = `${base.slice(0, 28)} ${k++}`; used.add(s.toLowerCase()); return s; };
export function downloadXLSX(sheets: { name: string; aoa: any[][] }[], name: string) {
  const wb = XLSX.utils.book_new(); const used = new Set<string>();
  sheets.forEach(({ name: n, aoa }) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), safeSheet(n, used)));
  XLSX.writeFile(wb, name.endsWith('.xlsx') ? name : `${name}.xlsx`);
}

/** Empty workbook with the same sheets/headers as the loaded one, to use as a fill-in template. */
export function downloadTemplate(ds: any, name = 'data-template.xlsx') {
  const bySheet = new Map<string, any[]>(); ds.tables.filter((t: any) => t.kind === 'source').forEach((t: any) => { const arr = bySheet.get(t.sheet) || []; arr.push(t); bySheet.set(t.sheet, arr); });
  const sheets: { name: string; aoa: any[][] }[] = [];
  bySheet.forEach((ts, sheet) => ts.forEach((t: any) => sheets.push({ name: ts.length > 1 ? t.name : sheet, aoa: [t.cols.map((c: any) => c.origLabel || c.label)] })));
  downloadXLSX(sheets, name);
}
