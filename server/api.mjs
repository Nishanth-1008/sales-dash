import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { getDb } from './db.mjs';
import { uploadObject, downloadObject, WORKBOOKS_BUCKET, isStorageConfigured } from './storage.mjs';
import { generateSalesInsights, isAiConfigured } from './ai.mjs';
import { verifyToken, makeToken, signPassword, checkRateLimit, resetRateLimit, isAuthConfigured } from './auth.mjs';
import { handleDatasets } from './routes/datasets.mjs';
import { handleSchema } from './routes/schema.mjs';

const PASSWORD = process.env.ADMIN_PASSWORD || '';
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
  if (t) {
    const actor = verifyToken(t);
    if (actor) return actor;
  }
  if (!PASSWORD) return { admin: true, actorId: 'admin' };
  return { admin: false, actorId: 'anonymous' };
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
  /* Delegate to route modules */
  if (p.startsWith('/api/datasets') || p.startsWith('/api/schema')) {
    const handled = await (p.startsWith('/api/datasets') ? handleDatasets(req, res) : handleSchema(req, res));
    if (handled !== false) return handled;
  }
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
      const ip = req.socket.remoteAddress || 'unknown';
      if (!checkRateLimit(ip)) return json(res, 429, { error: 'Too many login attempts. Try again later.' }), true;
      const { password } = await readJson(req);
      if (!PASSWORD) { resetRateLimit(ip); return json(res, 200, { token: '' }), true; }
      const expected = signPassword(PASSWORD);
      const given = signPassword(password);
      const ok = given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
      if (ok) { resetRateLimit(ip); const { token } = makeToken('admin-password'); return json(res, 200, { token }), true; }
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
      return r ? json(res, 200, rowToView(r)) : json(res, 404, { error: 'This view does not exist or is not published.' }), true;
    }
    mm = p.match(/^\/api\/workbooks\/([\w-]+)$/);
    if (mm && m === 'GET') {
      const actor = await getActor(req);
      if (!actor.admin) return json(res, 401, { error: 'Admin sign-in required.' }), true;
      const r = (await db.query('SELECT name, data, storage_bucket, storage_key, content_type FROM workbooks WHERE id = $1', [mm[1]])).rows[0];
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
        'INSERT INTO views (id, slug, name, description, published, listed, workbook_id, spec, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [id, slug, b.name.trim(), b.description || '', b.published ? 1 : 0, b.listed === false ? 0 : 1, b.workbookId || null, JSON.stringify(b.spec), now, now]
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
        'UPDATE views SET slug=$1, name=$2, description=$3, published=$4, listed=$5, workbook_id=$6, spec=$7, updated_at=$8 WHERE id=$9',
        [
          nextSlug, b.name?.trim() || cur.name, b.description ?? cur.description,
          b.published === undefined ? cur.published : b.published ? 1 : 0,
          b.listed === undefined ? cur.listed : b.listed ? 1 : 0,
          b.workbookId ?? cur.workbook_id, b.spec ? JSON.stringify(b.spec) : cur.spec, Date.now(), cur.id,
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
      return json(res, 501, { error: 'SQLite .db download is not applicable when connected to Neon Postgres.' }), true;
    }
    return json(res, 404, { error: 'Unknown API route.' }), true;
  } catch (e) { return json(res, 500, { error: e.message }), true; }
}
