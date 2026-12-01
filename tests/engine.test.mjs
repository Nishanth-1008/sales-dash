import fs from 'fs';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/engine/parse.js';
import { buildModel } from '../src/engine/model.js';
import { buildDefaultConfig, computeMetrics } from '../src/engine/calc.js';
import { computeSelection } from '../src/engine/query.js';

const load = (path, name) => { const b = fs.readFileSync(path); return buildModel(parseWorkbook(new Uint8Array(b), name, b.length)); };
function report(ds) {
  console.log('SHEETS', ds.sheets.map((s) => `${s.name}:${s.tableIds.length}`).join(' | '));
  for (const t of ds.tables) console.log(` T ${t.id} [${t.kind}/${t.modelRole}] rows=${t.rowCount} dup=${t.quality.duplicates} pk=${t.quality.primaryKey} cols=${t.cols.map((c) => `${c.label}:${c.role}`).join(', ').slice(0, 260)}`);
  console.log('RELS', JSON.stringify(ds.relationships.map((r) => `${r.many.table}.${r.many.col}->${r.one.table}.${r.one.col} ${r.status} ${r.matchedPct.toFixed(0)}%`)));
}
const ds = load('public/test22.xlsx', 'test22.xlsx'); report(ds);
const cfg = buildDefaultConfig(ds);
console.log('CFG measures', JSON.stringify(cfg.measures), cfg.params, 'filters', cfg.filters.map((f) => f.col), 'matrices', JSON.stringify(cfg.matrices));
const show = (m) => Object.fromEntries(['target','actual','ly','l3m','ach','growth','timelaps','cr','rr'].map((k) => [k, m[k]?.error ? 'ERR ' + m[k].error : +m[k]?.value?.toFixed(3)]));
let sel = computeSelection(ds, cfg.relationships, {});
console.log('ALL', show(computeMetrics(ds, cfg, sel)));
const tm = ds.tables.find((t) => t.id === cfg.primaryTable).cols.find((c) => c.key === 'TM').keys[0];
sel = computeSelection(ds, cfg.relationships, { [cfg.primaryTable]: { TM: { kind: 'in', values: [tm] } } });
console.log('TM=' + tm, show(computeMetrics(ds, cfg, sel)));
for (const t of ds.tables) console.log('  sel', t.id, sel[t.id] ? sel[t.id].length : 'all');
// second workbook with different structure
const wb = XLSX.utils.book_new();
const sales = []; const regions = ['N', 'S', 'E', 'W'];
for (let i = 0; i < 400; i++) sales.push({ OrderID: 1000 + i, Region_Code: regions[i % 4], Product: 'P' + (i % 7), 'Order Date': new Date(2026, i % 12, 1 + (i % 28)), Revenue: 100 + i, Budget: 90 + i, Discount: i % 5 });
sales.push({ ...sales[3] });
const reg = regions.map((r, i) => ({ Region_Code: r, 'Region Name': ['North', 'South', 'East', 'West'][i], Manager: 'M' + i }));
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sales), 'Orders');
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reg), 'Regions');
XLSX.writeFile(wb, '/tmp/second.xlsx');
const ds2 = load('/tmp/second.xlsx', 'second.xlsx'); report(ds2);
const cfg2 = buildDefaultConfig(ds2);
console.log('CFG2 measures', JSON.stringify(cfg2.measures), 'filters', cfg2.filters.map((f) => `${f.table}.${f.col}`));
const s2 = computeSelection(ds2, cfg2.relationships, { regions: { 'Region Name': { kind: 'in', values: ['North'] } } });
console.log('Orders sel after Region Name=North', s2.orders?.length, 'of', ds2.tables.find((t) => t.id === 'orders').rowCount);
console.log('M2', show(computeMetrics(ds2, cfg2, s2)));
// csv
fs.writeFileSync('/tmp/x.csv', 'a,b,c\n1,x,2\n2,y,3\n3,x,\n');
const b = fs.readFileSync('/tmp/x.csv'); console.log('CSV', parseWorkbook(new Uint8Array(b), 'x.csv').tables[0].cols.map((c) => c.label + ':' + c.role));
try { parseWorkbook(new Uint8Array([1,2,3]), 'bad.txt'); } catch (e) { console.log('BADEXT', e.message); }
