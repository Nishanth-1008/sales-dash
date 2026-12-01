import crypto from 'node:crypto';
import { getDb, DB_PATH } from './db.mjs';
import fs from 'node:fs';

const PASSWORD = process.env.ADMIN_PASSWORD || '';
const SECRET = crypto.randomBytes(32).toString('hex');
const sign = () => crypto.createHmac('sha256', SECRET).update(PASSWORD).digest('hex');
const MAX_BODY = 150 * 1024 * 1024;

const json = (res, code, body) => { const s = JSON.stringify(body); res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(s); };
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new Error('Upload is larger than 150 MB.')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
});
const readJson = async (req) => { const b = await readBody(req); return b.length ? JSON.parse(b.toString('utf8')) : {}; };
const isAdmin = (req) => {
  if (!PASSWORD) return true;
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return t.length === sign().length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(sign()));
};
const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'view';
const rowToView = (r, withSpec = true) => r && ({ id: r.id, slug: r.slug, name: r.name, description: r.description, published: !!r.published, listed: !!r.listed, workbookId: r.workbook_id, createdAt: r.created_at, updatedAt: r.updated_at, ...(withSpec ? { spec: JSON.parse(r.spec) } : {}) });
const uniqueSlug = (db, base, selfId) => { let s = base, i = 2; while (db.prepare('SELECT id FROM views WHERE slug = ? AND id != ?').get(s, selfId || '')) s = `${base}-${i++}`; return s; };

/** Handles /api/* requests. Returns false when the URL is not an API route. */
export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  if (!p.startsWith('/api/')) return false;
  try {
    const db = getDb(); const m = req.method;
    if (p === '/api/session' && m === 'GET') return json(res, 200, { admin: isAdmin(req), authRequired: !!PASSWORD }), true;
    if (p === '/api/login' && m === 'POST') {
      const { password } = await readJson(req);
      if (!PASSWORD || password === PASSWORD) return json(res, 200, { token: PASSWORD ? sign() : '' }), true;
      return json(res, 401, { error: 'Wrong password.' }), true;
    }
    /* public, read-only */
    if (p === '/api/public/views' && m === 'GET') return json(res, 200, db.prepare('SELECT * FROM views WHERE published = 1 AND listed = 1 ORDER BY name').all().map((r) => rowToView(r, false))), true;
    let mm = p.match(/^\/api\/public\/views\/([^/]+)$/);
    if (mm && m === 'GET') { const r = db.prepare('SELECT * FROM views WHERE slug = ? AND published = 1').get(decodeURIComponent(mm[1])); return r ? json(res, 200, rowToView(r)) : json(res, 404, { error: 'This view does not exist or is not published.' }), true; }
    mm = p.match(/^\/api\/workbooks\/([\w-]+)$/);
    if (mm && m === 'GET') {
      const ok = isAdmin(req) || db.prepare('SELECT 1 FROM views WHERE workbook_id = ? AND published = 1').get(mm[1]);
      const r = ok && db.prepare('SELECT name, data FROM workbooks WHERE id = ?').get(mm[1]);
      if (!r) return json(res, 404, { error: 'Workbook not found.' }), true;
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(r.name), 'Cache-Control': 'private, max-age=3600' }); res.end(r.data); return true;
    }
    /* everything below needs the admin */
    if (!isAdmin(req)) return json(res, 401, { error: 'Admin sign-in required.' }), true;
    if (p === '/api/views' && m === 'GET') return json(res, 200, db.prepare('SELECT * FROM views ORDER BY updated_at DESC').all().map((r) => rowToView(r))), true;
    if (p === '/api/views' && m === 'POST') {
      const b = await readJson(req); if (!b.name?.trim() || !b.spec) return json(res, 400, { error: 'A view needs a name and a spec.' }), true;
      const id = crypto.randomUUID(); const now = Date.now();
      db.prepare('INSERT INTO views (id, slug, name, description, published, listed, workbook_id, spec, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id, uniqueSlug(db, slugify(b.slug || b.name)), b.name.trim(), b.description || '', b.published ? 1 : 0, b.listed === false ? 0 : 1, b.workbookId || null, JSON.stringify(b.spec), now, now);
      return json(res, 201, rowToView(db.prepare('SELECT * FROM views WHERE id = ?').get(id))), true;
    }
    mm = p.match(/^\/api\/views\/([\w-]+)$/);
    if (mm && m === 'GET') { const r = db.prepare('SELECT * FROM views WHERE id = ?').get(mm[1]); return r ? json(res, 200, rowToView(r)) : json(res, 404, { error: 'View not found.' }), true; }
    if (mm && m === 'PUT') {
      const cur = db.prepare('SELECT * FROM views WHERE id = ?').get(mm[1]); if (!cur) return json(res, 404, { error: 'View not found.' }), true;
      const b = await readJson(req);
      db.prepare('UPDATE views SET slug=?, name=?, description=?, published=?, listed=?, workbook_id=?, spec=?, updated_at=? WHERE id=?')
        .run(b.slug ? uniqueSlug(db, slugify(b.slug), cur.id) : cur.slug, b.name?.trim() || cur.name, b.description ?? cur.description, b.published === undefined ? cur.published : b.published ? 1 : 0, b.listed === undefined ? cur.listed : b.listed ? 1 : 0, b.workbookId ?? cur.workbook_id, b.spec ? JSON.stringify(b.spec) : cur.spec, Date.now(), cur.id);
      return json(res, 200, rowToView(db.prepare('SELECT * FROM views WHERE id = ?').get(cur.id))), true;
    }
    if (mm && m === 'DELETE') { db.prepare('DELETE FROM views WHERE id = ?').run(mm[1]); return json(res, 200, { ok: true }), true; }
    if (p === '/api/workbooks' && m === 'POST') {
      const buf = await readBody(req); if (!buf.length) return json(res, 400, { error: 'Empty upload.' }), true;
      const id = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24);
      if (!db.prepare('SELECT 1 FROM workbooks WHERE id = ?').get(id)) db.prepare('INSERT INTO workbooks (id, name, size, created_at, data) VALUES (?,?,?,?,?)').run(id, decodeURIComponent(req.headers['x-filename'] || 'workbook'), buf.length, Date.now(), buf);
      return json(res, 200, { id }), true;
    }
    if (p === '/api/db/download' && m === 'GET') {
      db.pragma('wal_checkpoint(TRUNCATE)');
      res.writeHead(200, { 'Content-Type': 'application/vnd.sqlite3', 'Content-Disposition': 'attachment; filename="dashboard.db"' }); fs.createReadStream(DB_PATH).pipe(res); return true;
    }
    return json(res, 404, { error: 'Unknown API route.' }), true;
  } catch (e) { return json(res, 500, { error: e.message }), true; }
}
