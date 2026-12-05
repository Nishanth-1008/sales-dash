import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { getDb } from './db.mjs';
import { uploadObject, downloadObject, WORKBOOKS_BUCKET, isStorageConfigured } from './storage.mjs';
import { generateSalesInsights, isAiConfigured } from './ai.mjs';
import { encodeSnapshot, decodeSnapshot, projectSnapshotForView } from './snapshot.mjs';
import { parseWorkbook } from '../src/engine/parse.ts';
import { lockSchemaContract, validateAgainstContract } from '../src/engine/contract.ts';

const PASSWORD = process.env.ADMIN_PASSWORD || '';
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(process.env.DATABASE_URL || 'dev-session-secret').digest('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const loginAttempts = new Map();

const timingSafeStrEq = (a, b) => {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
};

const signToken = () => {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
};

const verifySessionToken = (t) => {
  const parts = String(t || '').split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (!timingSafeStrEq(sig, expectedSig)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.role === 'admin' && Number(data.exp) > Date.now();
  } catch {
    return false;
  }
};
const MAX_BODY = 150 * 1024 * 1024;

const NEON_AUTH_BASE_URL = process.env.NEON_AUTH_BASE_URL || '';
const NEON_AUTH_JWKS_URL = process.env.NEON_AUTH_JWKS_URL || '';
const jwks = NEON_AUTH_JWKS_URL ? createRemoteJWKSet(new URL(NEON_AUTH_JWKS_URL)) : null;

const json = (res, code, body) => { const s = JSON.stringify(body); res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(s); };
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new Error('Upload is larger than 150 MB.')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
});
const readJson = async (req) => { const b = await readBody(req); return b.length ? JSON.parse(b.toString('utf8')) : {}; };

const getActor = async (req) => {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (jwks && t) {
    try {
      const { payload } = await jwtVerify(t, jwks);
      return { admin: true, actorId: payload.sub || payload.email || 'neon-auth-user' };
    } catch {
      // fall through
    }
  }
  if (!PASSWORD) return { admin: true, actorId: 'admin' };
  const ok = verifySessionToken(t);
  return { admin: ok, actorId: ok ? 'admin-password' : 'anonymous' };
};

const isAdmin = async (req) => (await getActor(req)).admin;

const logAudit = async (db, actorId, action, resourceType, resourceId, metadata = {}) => {
  try {
    await db.query(
      'INSERT INTO audit_logs (id, actor_id, action, resource_type, resource_id, metadata, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [crypto.randomUUID(), actorId, action, resourceType, resourceId || null, JSON.stringify(metadata), Date.now()]
    );
  } catch {
    // non-fatal audit log
  }
};

const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'view';
const rowToView = (r, withSpec = true) => r && ({
  id: r.id, slug: r.slug, name: r.name, description: r.description,
  published: !!r.published, listed: !!r.listed, workbookId: r.workbook_id,
  datasetPolicy: r.dataset_policy ?? 'latest',
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  ...(withSpec ? { spec: JSON.parse(r.spec) } : {})
});

const uniqueSlug = async (db, base, selfId) => {
  let s = base, i = 2;
  while ((await db.query('SELECT id FROM views WHERE slug = $1 AND id != $2', [s, selfId || ''])).rows.length > 0) {
    s = `${base}-${i++}`;
  }
  return s;
};

/** Handles /api/* requests. Returns false when the URL is not an API route. */
export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  if (!p.startsWith('/api/')) return false;
  try {
    const db = await getDb(); const m = req.method;
    if (p === '/api/session' && m === 'GET') {
      return json(res, 200, {
        admin: await isAdmin(req),
        authRequired: !!PASSWORD,
        neonAuthUrl: NEON_AUTH_BASE_URL || null,
        storageEnabled: isStorageConfigured(),
        aiEnabled: isAiConfigured(),
      }), true;
    }
    if (p === '/api/login' && m === 'POST') {
      const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local';
      const now = Date.now();
      const rec = loginAttempts.get(ip) || { count: 0, resetAt: now + 60_000 };
      if (now > rec.resetAt) { rec.count = 0; rec.resetAt = now + 60_000; }
      if (rec.count >= 10) return json(res, 429, { error: 'Too many login attempts. Try again in a minute.' }), true;
      const { password } = await readJson(req);
      if (!PASSWORD || timingSafeStrEq(password || '', PASSWORD)) {
        loginAttempts.delete(ip);
        return json(res, 200, { token: PASSWORD ? signToken() : '' }), true;
      }
      rec.count++;
      loginAttempts.set(ip, rec);
      return json(res, 401, { error: 'Wrong password.' }), true;
    }
    /* public, read-only */
    if (p === '/api/public/views' && m === 'GET') {
      const { rows } = await db.query('SELECT * FROM views WHERE published = 1 AND listed = 1 ORDER BY name');
      return json(res, 200, rows.map((r) => rowToView(r, false))), true;
    }
    let mm = p.match(/^\/api\/public\/views\/([^/]+)$/);
    if (mm && m === 'GET') {
      const { rows } = await db.query('SELECT * FROM views WHERE slug = $1 AND published = 1', [decodeURIComponent(mm[1])]);
      const r = rows[0];
      if (!r) return json(res, 404, { error: 'This view does not exist or is not published.' }), true;
      res.setHeader('Cache-Control', 'no-store');
      return json(res, 200, rowToView(r)), true;
    }
    mm = p.match(/^\/api\/public\/views\/([^/]+)\/data$/);
    if (mm && m === 'GET') {
      const { rows } = await db.query('SELECT * FROM views WHERE slug = $1 AND published = 1', [decodeURIComponent(mm[1])]);
      const view = rows[0];
      if (!view) return json(res, 404, { error: 'This view does not exist or is not published.' }), true;
      const spec = JSON.parse(view.spec || '{}');
      let snapRow = (await db.query('SELECT snapshot FROM datasets WHERE workbook_id = $1 ORDER BY created_at DESC LIMIT 1', [spec.workbookId || view.workbook_id])).rows[0];
      if (!snapRow) snapRow = (await db.query('SELECT snapshot FROM datasets ORDER BY created_at DESC LIMIT 1')).rows[0];
      if (!snapRow) return json(res, 404, { error: 'No data available for this view.' }), true;
      const parsed = decodeSnapshot(Buffer.from(snapRow.snapshot));
      const projected = projectSnapshotForView(parsed, spec);
      res.setHeader('Cache-Control', 'no-store');
      return json(res, 200, projected), true;
    }
    mm = p.match(/^\/api\/workbooks\/([\w-]+)$/);
    if (mm && m === 'GET') {
      const ok = (await isAdmin(req)) || (await db.query('SELECT 1 FROM views WHERE workbook_id = $1 AND published = 1', [mm[1]])).rows.length > 0;
      const r = ok ? (await db.query('SELECT name, data, storage_bucket, storage_key, content_type FROM workbooks WHERE id = $1', [mm[1]])).rows[0] : null;
      if (!r) return json(res, 404, { error: 'Workbook not found.' }), true;
      let fileBuf = r.data;
      if (r.storage_key && r.storage_bucket && isStorageConfigured()) {
        fileBuf = await downloadObject(r.storage_bucket, r.storage_key);
      }
      if (!fileBuf) return json(res, 404, { error: 'Workbook data unavailable.' }), true;
      res.writeHead(200, { 'Content-Type': r.content_type || 'application/octet-stream', 'X-Filename': encodeURIComponent(r.name), 'Cache-Control': 'private, max-age=3600' });
      res.end(fileBuf); return true;
    }

    /* everything below needs the admin */
    const actor = await getActor(req);
    if (!actor.admin) return json(res, 401, { error: 'Admin sign-in required.' }), true;

    if (p === '/api/views' && m === 'GET') {
      const { rows } = await db.query('SELECT * FROM views ORDER BY updated_at DESC');
      return json(res, 200, rows.map((r) => rowToView(r))), true;
    }
    if (p === '/api/views' && m === 'POST') {
      const b = await readJson(req); if (!b.name?.trim() || !b.spec) return json(res, 400, { error: 'A view needs a name and a spec.' }), true;
      const id = crypto.randomUUID(); const now = Date.now();
      const slug = await uniqueSlug(db, slugify(b.slug || b.name));
      await db.query(
        'INSERT INTO views (id, slug, name, description, published, listed, workbook_id, dataset_policy, spec, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [id, slug, b.name.trim(), b.description || '', b.published ? 1 : 0, b.listed === false ? 0 : 1, b.workbookId || null, b.datasetPolicy ?? 'latest', JSON.stringify(b.spec), now, now]
      );
      await logAudit(db, actor.actorId, 'view.create', 'view', id, { slug, published: !!b.published });
      const { rows } = await db.query('SELECT * FROM views WHERE id = $1', [id]);
      return json(res, 201, rowToView(rows[0])), true;
    }
    mm = p.match(/^\/api\/views\/([\w-]+)$/);
    if (mm && m === 'GET') {
      const { rows } = await db.query('SELECT * FROM views WHERE id = $1', [mm[1]]);
      return rows[0] ? json(res, 200, rowToView(rows[0])) : json(res, 404, { error: 'View not found.' }), true;
    }
    if (mm && m === 'PUT') {
      const cur = (await db.query('SELECT * FROM views WHERE id = $1', [mm[1]])).rows[0];
      if (!cur) return json(res, 404, { error: 'View not found.' }), true;
      const b = await readJson(req);
      const nextSlug = b.slug ? await uniqueSlug(db, slugify(b.slug), cur.id) : cur.slug;
      await db.query(
        'UPDATE views SET slug=$1, name=$2, description=$3, published=$4, listed=$5, workbook_id=$6, dataset_policy=$7, spec=$8, updated_at=$9 WHERE id=$10',
        [
          nextSlug, b.name?.trim() || cur.name, b.description ?? cur.description,
          b.published === undefined ? cur.published : b.published ? 1 : 0,
          b.listed === undefined ? cur.listed : b.listed ? 1 : 0,
          b.workbookId ?? cur.workbook_id, b.datasetPolicy ?? cur.dataset_policy ?? 'latest',
          b.spec ? JSON.stringify(b.spec) : cur.spec, Date.now(), cur.id,
        ]
      );
      await logAudit(db, actor.actorId, 'view.update', 'view', cur.id, { slug: nextSlug });
      const { rows } = await db.query('SELECT * FROM views WHERE id = $1', [cur.id]);
      return json(res, 200, rowToView(rows[0])), true;
    }
    if (mm && m === 'DELETE') {
      await db.query('DELETE FROM views WHERE id = $1', [mm[1]]);
      await logAudit(db, actor.actorId, 'view.delete', 'view', mm[1]);
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/api/workbooks' && m === 'POST') {
      const buf = await readBody(req); if (!buf.length) return json(res, 400, { error: 'Empty upload.' }), true;
      const checksum = crypto.createHash('sha256').update(buf).digest('hex');
      const id = checksum.slice(0, 24);
      const name = decodeURIComponent(req.headers['x-filename'] || 'workbook');
      const contentType = req.headers['content-type'] || 'application/octet-stream';
      const existing = await db.query('SELECT id, storage_status FROM workbooks WHERE id = $1', [id]);

      if (existing.rows.length === 0) {
        let storageKey = null;
        let storageBucket = null;
        let storageStatus = 'pending';
        if (isStorageConfigured()) {
          const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
          storageKey = `workbooks/${id}/${safeName}`;
          storageBucket = WORKBOOKS_BUCKET;
          await uploadObject(storageBucket, storageKey, buf, contentType);
          storageStatus = 'uploaded';
        }
        await db.query(
          'INSERT INTO workbooks (id, name, size, created_at, data, storage_key, storage_bucket, content_type, checksum, storage_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [id, name, buf.length, Date.now(), storageStatus === 'uploaded' ? null : buf, storageKey, storageBucket, contentType, checksum, storageStatus]
        );
        await logAudit(db, actor.actorId, 'workbook.upload', 'workbook', id, { name, size: buf.length, storageStatus });
      }
      return json(res, 200, { id }), true;
    }

    /* Datasets (P1: server-side parse, contract validation, gzip snapshot) */
    if (p === '/api/datasets' && m === 'POST') {
      const buf = await readBody(req);
      if (!buf.length) return json(res, 400, { error: 'Empty upload.' }), true;
      const name = decodeURIComponent(req.headers['x-filename'] || 'workbook.xlsx');
      const businessDate = String(url.searchParams.get('date') || new Date().toISOString().slice(0, 10));
      const lock = url.searchParams.get('lock') === '1';
      const seriesId = String(url.searchParams.get('seriesId') || 'default');

      const parsed = parseWorkbook(new Uint8Array(buf), name, buf.length);
      const seriesRow = (await db.query('SELECT * FROM dataset_series WHERE id = $1', [seriesId])).rows[0];
      let contract = seriesRow?.schema_contract || null;
      const prevDs = seriesRow?.active_dataset_id
        ? (await db.query('SELECT stats FROM datasets WHERE id = $1', [seriesRow.active_dataset_id])).rows[0]
        : null;
      const prevRows = prevDs?.stats?.tables
        ? Object.fromEntries(prevDs.stats.tables.map((t) => [t.id, t.rows]))
        : {};

      const report = validateAgainstContract(parsed, contract, prevRows);
      if (!report.ok) {
        return json(res, 422, { error: 'Schema validation failed.', report }), true;
      }

      if (!contract && lock) {
        contract = lockSchemaContract(parsed, seriesId);
      }

      const checksum = crypto.createHash('sha256').update(buf).digest('hex');
      const workbookId = checksum.slice(0, 24);
      const existingWb = await db.query('SELECT id FROM workbooks WHERE id = $1', [workbookId]);
      if (existingWb.rows.length === 0) {
        let storageKey = null;
        let storageBucket = null;
        let storageStatus = 'pending';
        if (isStorageConfigured()) {
          const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
          storageKey = `workbooks/${workbookId}/${safeName}`;
          storageBucket = WORKBOOKS_BUCKET;
          await uploadObject(storageBucket, storageKey, buf, req.headers['content-type'] || 'application/octet-stream');
          storageStatus = 'uploaded';
        }
        await db.query(
          'INSERT INTO workbooks (id, name, size, created_at, data, storage_key, storage_bucket, content_type, checksum, storage_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [workbookId, name, buf.length, Date.now(), storageStatus === 'uploaded' ? null : buf, storageKey, storageBucket, req.headers['content-type'] || 'application/octet-stream', checksum, storageStatus]
        );
      }

      const datasetId = crypto.randomUUID();
      const now = Date.now();
      const snapBuf = encodeSnapshot(parsed);
      if (!seriesRow) {
        await db.query(
          'INSERT INTO dataset_series (id, name, schema_contract, active_dataset_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)',
          [seriesId, name, contract ? JSON.stringify(contract) : null, datasetId, now, now]
        );
      } else {
        await db.query(
          'UPDATE dataset_series SET schema_contract = COALESCE($1, schema_contract), active_dataset_id = $2, updated_at = $3 WHERE id = $4',
          [contract ? JSON.stringify(contract) : null, datasetId, now, seriesId]
        );
      }
      await db.query(
        'INSERT INTO datasets (id, series_id, workbook_id, business_date, snapshot, stats, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [datasetId, seriesId, workbookId, businessDate, snapBuf, JSON.stringify(report.stats), now]
      );
      await logAudit(db, actor.actorId, 'dataset.upload', 'dataset', datasetId, { workbookId, businessDate, rows: report.stats.tables.length });
      return json(res, 200, { ok: true, datasetId, workbookId, businessDate, report }), true;
    }

    if (p === '/api/datasets/latest/snapshot' && m === 'GET') {
      const row = (await db.query('SELECT id, series_id, workbook_id, business_date, snapshot, created_at FROM datasets ORDER BY created_at DESC LIMIT 1')).rows[0];
      if (!row) return json(res, 404, { error: 'No datasets uploaded yet.' }), true;
      return json(res, 200, {
        datasetId: row.id,
        seriesId: row.series_id,
        workbookId: row.workbook_id,
        businessDate: row.business_date,
        parsed: decodeSnapshot(Buffer.from(row.snapshot)),
      }), true;
    }

    if (p === '/api/config' && m === 'GET') {
      const sig = url.searchParams.get('signature');
      if (!sig) return json(res, 400, { error: 'signature required' }), true;
      let row = (await db.query('SELECT measures, metrics, updated_at FROM dashboard_configs WHERE signature = $1', [sig])).rows[0];
      if (!row) row = (await db.query('SELECT measures, metrics, updated_at FROM dashboard_configs ORDER BY updated_at DESC LIMIT 1')).rows[0];
      return json(res, 200, row ? { measures: row.measures, metrics: row.metrics, updatedAt: Number(row.updated_at) } : null), true;
    }

    if (p === '/api/config' && m === 'PUT') {
      const b = await readJson(req);
      if (!b.signature) return json(res, 400, { error: 'signature required' }), true;
      const now = Date.now();
      await db.query(
        'INSERT INTO dashboard_configs (signature, measures, metrics, updated_at) VALUES ($1,$2,$3,$4) ON CONFLICT (signature) DO UPDATE SET measures = EXCLUDED.measures, metrics = EXCLUDED.metrics, updated_at = EXCLUDED.updated_at',
        [String(b.signature), JSON.stringify(b.measures || {}), JSON.stringify(b.metrics || []), now]
      );
      return json(res, 200, { ok: true, updatedAt: now }), true;
    }

    /* AI Insights & Reports */
    if (p === '/api/ai/insights' && m === 'POST') {
      const b = await readJson(req);
      if (!b.question && !b.summary) return json(res, 400, { error: 'Provide a question or aggregated summary.' }), true;
      const result = await generateSalesInsights({ question: b.question, summary: b.summary, model: b.model });
      const reportId = crypto.randomUUID();
      await db.query(
        'INSERT INTO ai_reports (id, workbook_id, report_type, model, result, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [reportId, b.workbookId || null, b.reportType || 'insights', result.model, JSON.stringify(result), actor.actorId, Date.now()]
      );
      await logAudit(db, actor.actorId, 'ai.insights', 'ai_report', reportId, { model: result.model });
      return json(res, 200, { id: reportId, ...result }), true;
    }
    if (p === '/api/ai/reports' && m === 'GET') {
      const { rows } = await db.query('SELECT id, workbook_id, report_type, model, result, created_by, created_at FROM ai_reports ORDER BY created_at DESC LIMIT 20');
      return json(res, 200, rows.map((r) => ({ ...r, created_at: Number(r.created_at) }))), true;
    }
    mm = p.match(/^\/api\/processing\/([\w-]+)$/);
    if (mm && m === 'GET') {
      const { rows } = await db.query('SELECT * FROM processing_jobs WHERE id = $1', [mm[1]]);
      return rows[0] ? json(res, 200, rows[0]) : json(res, 404, { error: 'Job not found.' }), true;
    }
    if (p === '/api/db/download' && m === 'GET') {
      return json(res, 200, { ok: true, message: 'No SQLite .db file — data lives in Neon Postgres; there is no single database file to download.' }), true;
    }
    return json(res, 404, { error: 'Unknown API route.' }), true;
  } catch (e) { return json(res, 500, { error: e.message }), true; }
}
