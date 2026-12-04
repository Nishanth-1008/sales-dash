import { parseWorkbook } from '../../src/engine/parse';
import { buildModel } from '../../src/engine/model';
import { buildReport } from '../../src/engine/report';
import { saveSnapshot } from '../snapshot.mjs';
import { getDb } from '../db.mjs';
import crypto from 'node:crypto';

const MAX_BODY = 150 * 1024 * 1024;

const json = (res, code, body) => {
  const s = JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(s);
};

const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new Error('Upload is larger than 150 MB.')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
});

const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'dataset';

/** Normalise a header: trim, collapse inner whitespace, lowercase. */
function normaliseHeader(h) {
  return String(h ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Build a schema contract from a parsed workbook. */
function buildContract(seriesId, parsed) {
  const tables = parsed.tables.filter((t) => t.kind === 'source').map((t) => ({
    id: t.id,
    sheet: t.sheet,
    blockIndex: 0,
    cols: t.cols.map((c) => ({
      key: c.key,
      header: normaliseHeader(c.label),
      aliases: [],
      type: c.type === 'string' ? 'text' : c.type,
      required: true,
    })),
  }));
  return { v: 1, seriesId, lockedAt: Date.now(), tables };
}

/** Validate a parsed workbook against a schema contract. Returns { errors, warnings, stats }. */
function validateContract(parsed, contract, prevRowsByTable) {
  const errors = [];
  const warnings = [];
  const stats = { tables: [] };
  const contractByKey = new Map(contract.tables.map((t) => [`${t.sheet}::${t.blockIndex}`, t]));
  const seenHeaders = new Map();

  for (const ct of contract.tables) {
    const found = parsed.tables.find((t) => t.kind === 'source' && t.sheet === ct.sheet && t.id === ct.id);
    if (!found) {
      errors.push({ code: 'TABLE_MISSING', table: ct.id, message: `Table "${ct.id}" (sheet "${ct.sheet}") not found in uploaded workbook.` });
      continue;
    }

    // V7: duplicate headers within the table
    const normHeaders = found.cols.map((c) => normaliseHeader(c.label));
    for (let i = 0; i < normHeaders.length; i++) {
      const h = normHeaders[i];
      if (!h) continue;
      if (seenHeaders.has(h)) {
        errors.push({ code: 'DUPLICATE_HEADER', table: ct.id, column: found.cols[i].key, message: `Duplicate normalised header "${h}" in table "${ct.id}".` });
      } else {
        seenHeaders.set(h, { table: ct.id, col: found.cols[i].key });
      }
    }

    // V8: empty table
    if (found.rowCount === 0) {
      errors.push({ code: 'EMPTY_TABLE', table: ct.id, message: `Table "${ct.id}" has zero rows.` });
    }

    // V3: required columns
    const prevRows = prevRowsByTable ? prevRowsByTable.get(ct.id) : null;
    const tableStats = { id: ct.id, rows: found.rowCount, prevRows: prevRows ?? null };
    for (const cc of ct.cols) {
      const col = found.cols.find((c) => normaliseHeader(c.label) === cc.header || cc.aliases.includes(normaliseHeader(c.label)));
      if (!col) {
        errors.push({ code: 'COLUMN_MISSING', table: ct.id, column: cc.key, message: `Required column "${cc.header}" not found in table "${ct.id}".` });
      }
    }

    // V4: type match
    for (const cc of ct.cols) {
      const col = found.cols.find((c) => normaliseHeader(c.label) === cc.header || cc.aliases.includes(normaliseHeader(c.label)));
      if (!col) continue;
      const nonEmpty = col.vals ? col.vals.filter((v) => v != null && v !== '') : [];
      if (nonEmpty.length === 0) continue;
      const parseable = nonEmpty.filter((v) => {
        if (cc.type === 'number') return typeof v === 'number';
        if (cc.type === 'date') return v instanceof Date;
        return true; // text always parses
      }).length;
      if (parseable / nonEmpty.length < 0.95) {
        errors.push({ code: 'TYPE_MISMATCH', table: ct.id, column: cc.key, message: `Column "${cc.header}" values do not match type ${cc.type}.` });
      }
    }

    // V6: row count shift
    if (prevRows != null && prevRows > 0) {
      const shift = Math.abs(found.rowCount - prevRows) / prevRows;
      if (shift > 0.5) {
        warnings.push({ code: 'ROW_COUNT_SHIFT', table: ct.id, message: `Row count shifted by more than 50% (${prevRows} → ${found.rowCount}).` });
      }
    }

    stats.tables.push(tableStats);
  }

  // V1: each contract sheet exists
  const sheetsPresent = new Set(parsed.tables.filter((t) => t.kind === 'source').map((t) => t.sheet));
  for (const ct of contract.tables) {
    if (!sheetsPresent.has(ct.sheet)) {
      errors.push({ code: 'SHEET_MISSING', table: ct.id, message: `Sheet "${ct.sheet}" not found in uploaded workbook.` });
    }
  }

  // V5: extra columns (warning)
  for (const ct of contract.tables) {
    const found = parsed.tables.find((t) => t.kind === 'source' && t.sheet === ct.sheet && t.id === ct.id);
    if (!found) continue;
    const contractHeaders = new Set(ct.cols.map((c) => normaliseHeader(c.header)));
    const extra = found.cols.filter((c) => !contractHeaders.has(normaliseHeader(c.label)));
    if (extra.length) {
      warnings.push({ code: 'EXTRA_COLUMN', table: ct.id, message: `Columns not in contract: ${extra.map((c) => c.label).join(', ')}.` });
    }
  }

  return { errors, warnings, stats, ok: !errors.length };
}

export async function handleDatasets(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/datasets' && m === 'POST') {
    try {
      const buf = await readBody(req);
      if (!buf.length) return json(res, 400, { error: 'Empty upload.' });
      const businessDate = req.headers['x-business-date'] || '';
      const fileName = req.headers['x-filename'] || 'workbook.xlsx';

      const parsed = parseWorkbook(buf, fileName, buf.length);
      const model = buildModel(parsed);

      // Find or create dataset series
      const db = await getDb();
      let series = await db.query('SELECT * FROM dataset_series WHERE signature = $1', [model.signature]);
      let seriesId;
      let contract;
      let needsLock = false;

      if (series.rows.length === 0) {
        // First upload: create series and contract (needs lock)
        needsLock = true;
        seriesId = crypto.randomUUID();
        contract = buildContract(seriesId, model);
        await db.query(
          'INSERT INTO dataset_series (id, name, signature, schema_contract, locked_at, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [seriesId, fileName, model.signature, JSON.stringify(contract), null, Date.now(), Date.now()]
        );
      } else {
        seriesId = series.rows[0].id;
        contract = series.rows[0].schema_contract;
        if (series.rows[0].locked_at) needsLock = false;
      }

      // Get previous row counts for row-shift check
      const prevRows = new Map();
      if (!needsLock) {
        const { rows: prevDs } = await db.query(
          'SELECT s.id, s.snapshot_id FROM datasets s WHERE s.series_id = $1 AND s.is_active = 1 ORDER BY s.uploaded_at DESC LIMIT 1',
          [seriesId]
        );
        if (prevDs.length) {
          const prevSnap = await db.query('SELECT gzip_data FROM snapshots WHERE id = $1', [prevDs[0].snapshot_id]);
          if (prevSnap.length) {
            const prevDoc = JSON.parse(require('node:zlib').gunzipSync(Buffer.from(prevSnap.rows[0].gzip_data)).toString('utf8'));
            for (const t of prevDoc.tables || []) prevRows.set(t.id, t.rowCount);
          }
        }
      }

      // Validate against contract
      const validation = needsLock ? { errors: [], warnings: [], stats: model.tables.map((t) => ({ id: t.id, rows: t.rowCount, prevRows: null })), ok: true } : validateContract(model, contract, prevRows);

      // Store workbook + snapshot
      const workbookId = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24);
      const existing = await db.query('SELECT id FROM workbooks WHERE id = $1', [workbookId]);
      if (existing.rows.length === 0) {
        await db.query(
          'INSERT INTO workbooks (id, name, size, created_at, data, storage_status, checksum) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [workbookId, fileName, buf.length, Date.now(), buf, 'stored', crypto.createHash('sha256').update(buf).digest('hex')]
        );
      }

      const snapshotId = await saveSnapshot(model);
      const now = Date.now();
      const datasetId = crypto.randomUUID();
      await db.query(
        'INSERT INTO datasets (id, series_id, file_name, file_size, business_date, uploaded_at, snapshot_id, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [datasetId, seriesId, fileName, buf.length, businessDate || new Date().toISOString().slice(0, 10), now, snapshotId, 1]
      );
      // Deactivate previous active datasets in this series
      await db.query('UPDATE datasets SET is_active = 0 WHERE series_id = $1 AND id != $2', [seriesId, datasetId]);

      // If first upload and no errors, lock the contract
      if (needsLock && validation.ok) {
        await db.query('UPDATE dataset_series SET locked_at = $1, updated_at = $2 WHERE id = $3', [now, now, seriesId]);
      }

      const report = {
        ok: validation.ok,
        needsLock,
        errors: validation.errors,
        warnings: validation.warnings,
        stats: validation.stats,
      };
      return json(res, 200, { id: datasetId, seriesId, workbookId, snapshotId, report });
    } catch (e) {
      return json(res, 500, { error: e.message });
    }
  }

  if (p === '/api/datasets/latest/snapshot' && m === 'GET') {
    try {
      const db = await getDb();
      const { rows } = await db.query(
        'SELECT s.gzip_data FROM datasets d JOIN snapshots s ON s.id = d.snapshot_id WHERE d.is_active = 1 ORDER BY d.uploaded_at DESC LIMIT 1'
      );
      if (!rows.length) return json(res, 404, { error: 'No snapshot available.' });
      const zlib = await import('node:zlib');
      const jsonDoc = JSON.parse(zlib.gunzipSync(Buffer.from(rows[0].gzip_data)).toString('utf8'), (key, value) => {
        if (value && typeof value === 'object' && value.$d !== undefined) return new Date(value.$d);
        return value;
      });
      return json(res, 200, jsonDoc);
    } catch (e) {
      return json(res, 500, { error: e.message });
    }
  }

  return false;
}
