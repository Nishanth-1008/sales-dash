import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { getDb } from './db.mjs';
import { uploadObject, downloadObject, WORKBOOKS_BUCKET, isStorageConfigured } from './storage.mjs';
import { generateSalesInsights, isAiConfigured } from './ai.mjs';
import { encodeSnapshot, decodeSnapshot, projectSnapshotForView } from './snapshot.mjs';
import { registerPushToken, notifyPushSubscribers } from './push.mjs';
import { parseWorkbook } from '../src/engine/parse.ts';
import { lockSchemaContract, validateAgainstContract } from '../src/engine/contract.ts';

import {
  SESSION_COOKIE, VIEWER_COOKIE, SESSION_TTL_MS, MFA_CHALLENGE_TTL_MS,
  hashPassword, verifyPassword, verifyTotp, signToken, verifyToken,
  parseCookies, isHttpsReq, cookieHeader, sessionCookieHeader, hashIp, lockoutDurationMs,
} from './auth.mjs';

const PASSWORD = process.env.ADMIN_PASSWORD || '';
const PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || '';
const TOTP_SECRET = process.env.ADMIN_TOTP_SECRET || '';
const AUTH_REQUIRED = !!(PASSWORD || PASSWORD_HASH);
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(process.env.DATABASE_URL || 'dev-session-secret').digest('hex');
const MAX_BODY = 150 * 1024 * 1024;

const NEON_AUTH_BASE_URL = process.env.NEON_AUTH_BASE_URL || '';
const NEON_AUTH_JWKS_URL = process.env.NEON_AUTH_JWKS_URL || '';
const jwks = NEON_AUTH_JWKS_URL ? createRemoteJWKSet(new URL(NEON_AUTH_JWKS_URL)) : null;

const SEC_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};
const json = (res, code, body, extraHeaders = {}) => {
  const s = JSON.stringify(body);
  res.writeHead(code, { ...SEC_HEADERS, ...extraHeaders });
  res.end(s);
};
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new Error('Upload is larger than 150 MB.')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
});
const readJson = async (req) => { const b = await readBody(req); return b.length ? JSON.parse(b.toString('utf8')) : {}; };

const getActor = async (req, db) => {
  const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (jwks && bearer) {
    try {
      const { payload } = await jwtVerify(bearer, jwks);
      return { admin: true, actorId: payload.sub || payload.email || 'neon-auth-user' };
    } catch {
      // fall through
    }
  }
  if (!AUTH_REQUIRED) return { admin: true, actorId: 'admin' };
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE] || bearer;
  const data = verifyToken(rawToken, SECRET);
  if (!data || data.role !== 'admin' || !data.jti) return { admin: false, actorId: 'anonymous' };
  try {
    const { rows } = await db.query(
      'SELECT id FROM auth_sessions WHERE id = $1 AND revoked_at IS NULL AND expires_at > $2',
      [data.jti, Date.now()]
    );
    if (!rows.length) return { admin: false, actorId: 'anonymous' };
    return { admin: true, actorId: 'admin-session', sessionId: data.jti };
  } catch {
    return { admin: false, actorId: 'anonymous' };
  }
};

const isAdmin = async (req, db) => (await getActor(req, db)).admin;

const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();

const issueSession = async (req, res, db, ipHash) => {
  const jti = crypto.randomUUID();
  const now = Date.now();
  const exp = now + SESSION_TTL_MS;
  const ua = String(req.headers['user-agent'] || '').slice(0, 240);
  await db.query(
    'INSERT INTO auth_sessions (id, created_at, expires_at, ip_hash, user_agent) VALUES ($1,$2,$3,$4,$5)',
    [jti, now, exp, ipHash, ua]
  );
  const tok = signToken({ role: 'admin', jti }, SECRET, SESSION_TTL_MS);
  return sessionCookieHeader(tok, Math.floor(SESSION_TTL_MS / 1000), isHttpsReq(req));
};

const checkLockout = async (db, ipHash) => {
  const { rows } = await db.query('SELECT fail_count, locked_until FROM auth_attempts WHERE ip_hash = $1', [ipHash]);
  const rec = rows[0];
  if (!rec) return { locked: false, retryAfterSec: 0, failCount: 0 };
  const now = Date.now();
  if (Number(rec.locked_until) > now) {
    return { locked: true, retryAfterSec: Math.ceil((Number(rec.locked_until) - now) / 1000), failCount: rec.fail_count };
  }
  return { locked: false, retryAfterSec: 0, failCount: rec.fail_count };
};

const recordFailedAttempt = async (db, ipHash, prevCount) => {
  const nextCount = (prevCount || 0) + 1;
  const lockMs = lockoutDurationMs(nextCount);
  const now = Date.now();
  const lockedUntil = lockMs ? now + lockMs : 0;
  await db.query(
    `INSERT INTO auth_attempts (ip_hash, fail_count, locked_until, updated_at)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (ip_hash) DO UPDATE SET fail_count = $2, locked_until = $3, updated_at = $4`,
    [ipHash, nextCount, lockedUntil, now]
  );
  return { nextCount, lockMs };
};

const isViewerAuthRequired = async (db) => {
  try {
    const r = (await db.query("SELECT value FROM app_settings WHERE key = 'viewer_auth_required'")).rows[0];
    return r?.value === '1';
  } catch { return false; }
};

const getViewer = async (req, db) => {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[VIEWER_COOKIE], SECRET);
  if (!data || data.role !== 'viewer' || !data.jti || !data.uid) return null;
  try {
    const { rows } = await db.query(
      `SELECT u.id, u.username, s.id AS sid FROM viewer_sessions s
       JOIN viewer_users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.revoked_at IS NULL AND s.expires_at > $2 AND u.active = TRUE`,
      [data.jti, Date.now()]
    );
    return rows[0] ? { userId: rows[0].id, username: rows[0].username, sessionId: rows[0].sid } : null;
  } catch { return null; }
};

const canAccessPublic = async (req, db) => {
  const required = await isViewerAuthRequired(db);
  const viewer = await getViewer(req, db);
  if (!required) return { ok: true, required: false, viewer };
  if (viewer) return { ok: true, required: true, viewer };
  if (AUTH_REQUIRED && (await isAdmin(req, db))) return { ok: true, required: true, viewer: null };
  return { ok: false, required: true, viewer: null };
};

const recordViewerActivity = async (db, viewer, action, slug = null) => {
  if (!viewer) return null;
  const now = Date.now();
  const id = crypto.randomUUID();
  try {
    await db.query(
      'UPDATE viewer_users SET last_seen_at = $1, last_view_slug = COALESCE($2, last_view_slug) WHERE id = $3',
      [now, slug, viewer.userId]
    );
    await db.query(
      'INSERT INTO viewer_activity (id, user_id, username, action, view_slug, duration_ms, created_at) VALUES ($1,$2,$3,$4,$5,0,$6)',
      [id, viewer.userId, viewer.username, action, slug, now]
    );
    return id;
  } catch { return null; }
};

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
  published: !!r.published, listed: !!r.listed, locked: !!r.locked, workbookId: r.workbook_id,
  datasetPolicy: r.dataset_policy ?? 'latest',
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  ...(withSpec ? { spec: JSON.parse(r.spec) } : {})
});

const saveViewVersion = async (db, cur, note = 'Before update') => {
  if (!cur) return;
  try {
    await db.query(
      'INSERT INTO view_versions (id, view_id, name, spec, workbook_id, created_at, note) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [crypto.randomUUID(), cur.id, cur.name, cur.spec, cur.workbook_id || null, Date.now(), note]
    );
    await db.query(
      'DELETE FROM view_versions WHERE view_id = $1 AND id NOT IN (SELECT id FROM view_versions WHERE view_id = $1 ORDER BY created_at DESC LIMIT 25)',
      [cur.id]
    );
  } catch { /* non-fatal */ }
};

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
    if (m !== 'GET' && m !== 'HEAD' && req.headers.origin) {
      const host = req.headers.host;
      try {
        const originHost = new URL(req.headers.origin).host;
        if (host && originHost !== host) return json(res, 403, { error: 'Cross-origin request blocked.' }), true;
      } catch {
        return json(res, 403, { error: 'Invalid origin.' }), true;
      }
    }
    if (p === '/api/session' && m === 'GET') {
      return json(res, 200, {
        admin: await isAdmin(req, db),
        authRequired: AUTH_REQUIRED,
        mfaEnabled: !!TOTP_SECRET,
        neonAuthUrl: NEON_AUTH_BASE_URL || null,
        storageEnabled: isStorageConfigured(),
        aiEnabled: isAiConfigured(),
      }), true;
    }
    if (p === '/api/login' && m === 'POST') {
      const ipHash = hashIp(clientIp(req), SECRET);
      const lock = await checkLockout(db, ipHash);
      if (lock.locked) return json(res, 429, { error: `Too many login attempts. Try again in ${lock.retryAfterSec}s.`, retryAfterSec: lock.retryAfterSec }), true;
      const { password } = await readJson(req);
      if (!AUTH_REQUIRED || verifyPassword(password || '', { password: PASSWORD, passwordHash: PASSWORD_HASH })) {
        await db.query('DELETE FROM auth_attempts WHERE ip_hash = $1', [ipHash]);
        if (AUTH_REQUIRED && TOTP_SECRET) {
          const challengeToken = signToken({ role: 'mfa-challenge', ipHash }, SECRET, MFA_CHALLENGE_TTL_MS);
          return json(res, 200, { mfaRequired: true, challengeToken }), true;
        }
        const cookie = await issueSession(req, res, db, ipHash);
        await logAudit(db, 'admin', 'login', 'session', null, { mfa: false });
        return json(res, 200, { ok: true, mfaRequired: false }, { 'Set-Cookie': cookie }), true;
      }
      const { lockMs } = await recordFailedAttempt(db, ipHash, lock.failCount);
      await logAudit(db, 'anonymous', 'login.failed', 'session', null, { lockMs });
      return json(res, 401, { error: lockMs ? `Wrong password. Locked for ${Math.round(lockMs / 1000)}s.` : 'Wrong password.' }), true;
    }
    if (p === '/api/login/mfa' && m === 'POST') {
      const ipHash = hashIp(clientIp(req), SECRET);
      const lock = await checkLockout(db, ipHash);
      if (lock.locked) return json(res, 429, { error: `Too many attempts. Try again in ${lock.retryAfterSec}s.`, retryAfterSec: lock.retryAfterSec }), true;
      const { challengeToken, code } = await readJson(req);
      const ch = verifyToken(challengeToken, SECRET);
      if (!ch || ch.role !== 'mfa-challenge' || ch.ipHash !== ipHash) {
        return json(res, 401, { error: 'MFA challenge expired. Please sign in again.' }), true;
      }
      if (!verifyTotp(TOTP_SECRET, code)) {
        const { lockMs } = await recordFailedAttempt(db, ipHash, lock.failCount);
        await logAudit(db, 'anonymous', 'login.mfa_failed', 'session', null, { lockMs });
        return json(res, 401, { error: lockMs ? `Invalid 2FA code. Locked for ${Math.round(lockMs / 1000)}s.` : 'Invalid 2FA code.' }), true;
      }
      await db.query('DELETE FROM auth_attempts WHERE ip_hash = $1', [ipHash]);
      const cookie = await issueSession(req, res, db, ipHash);
      await logAudit(db, 'admin', 'login', 'session', null, { mfa: true });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookie }), true;
    }
    if (p === '/api/logout' && m === 'POST') {
      const actor = await getActor(req, db);
      if (actor.sessionId) {
        await db.query('UPDATE auth_sessions SET revoked_at = $1 WHERE id = $2', [Date.now(), actor.sessionId]);
        await logAudit(db, actor.actorId, 'logout', 'session', actor.sessionId);
      }
      return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader('', 0, isHttpsReq(req)) }), true;
    }
    if (p === '/api/logout/all' && m === 'POST') {
      const actor = await getActor(req, db);
      if (!actor.admin) return json(res, 401, { error: 'Sign in first.' }), true;
      await db.query('UPDATE auth_sessions SET revoked_at = $1 WHERE revoked_at IS NULL', [Date.now()]);
      await logAudit(db, actor.actorId, 'logout.all', 'session', null);
      return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader('', 0, isHttpsReq(req)) }), true;
    }
    /* viewer auth (username + password, no 2FA) */
    if (p === '/api/viewer/session' && m === 'GET') {
      const access = await canAccessPublic(req, db);
      return json(res, 200, {
        viewerAuthRequired: access.required,
        authenticated: access.ok,
        username: access.viewer?.username || null,
      }), true;
    }
    if (p === '/api/viewer/login' && m === 'POST') {
      const ipHash = hashIp(clientIp(req), SECRET);
      const lock = await checkLockout(db, ipHash);
      if (lock.locked) return json(res, 429, { error: `Too many login attempts. Try again in ${lock.retryAfterSec}s.`, retryAfterSec: lock.retryAfterSec }), true;
      const { username, password } = await readJson(req);
      const uname = String(username || '').trim().toLowerCase();
      const u = uname ? (await db.query('SELECT * FROM viewer_users WHERE LOWER(username) = $1', [uname])).rows[0] : null;
      if (!u || !u.active || !verifyPassword(password || '', { passwordHash: u.password_hash })) {
        const { lockMs } = await recordFailedAttempt(db, ipHash, lock.failCount);
        return json(res, 401, { error: lockMs ? `Invalid credentials. Locked for ${Math.round(lockMs / 1000)}s.` : 'Invalid username or password.' }), true;
      }
      await db.query('DELETE FROM auth_attempts WHERE ip_hash = $1', [ipHash]);
      const jti = crypto.randomUUID();
      const now = Date.now();
      await db.query(
        'INSERT INTO viewer_sessions (id, user_id, created_at, expires_at, ip_hash) VALUES ($1,$2,$3,$4,$5)',
        [jti, u.id, now, now + SESSION_TTL_MS, ipHash]
      );
      await db.query('UPDATE viewer_users SET last_login_at = $1, last_seen_at = $1 WHERE id = $2', [now, u.id]);
      await db.query(
        'INSERT INTO viewer_activity (id, user_id, username, action, view_slug, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [crypto.randomUUID(), u.id, u.username, 'login', null, now]
      );
      const tok = signToken({ role: 'viewer', jti, uid: u.id }, SECRET, SESSION_TTL_MS);
      const cookie = cookieHeader(VIEWER_COOKIE, tok, Math.floor(SESSION_TTL_MS / 1000), isHttpsReq(req));
      return json(res, 200, { ok: true, username: u.username }, { 'Set-Cookie': cookie }), true;
    }
    if (p === '/api/viewer/logout' && m === 'POST') {
      const v = await getViewer(req, db);
      if (v?.sessionId) {
        await db.query('UPDATE viewer_sessions SET revoked_at = $1 WHERE id = $2', [Date.now(), v.sessionId]);
      }
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(VIEWER_COOKIE, '', 0, isHttpsReq(req)) }), true;
    }
    if (p === '/api/push/register' && m === 'POST') {
      const { token } = await readJson(req);
      await registerPushToken(token, db);
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/api/push/test' && m === 'POST') {
      if (!(await isAdmin(req, db))) return json(res, 401, { error: 'Sign in first.' }), true;
      const result = await notifyPushSubscribers('dataset_uploaded', db);
      return json(res, 200, { ok: true, ...result }), true;
    }
    if (p === '/api/viewer/heartbeat' && m === 'POST') {
      const v = await getViewer(req, db);
      if (!v) return json(res, 204, {}), true;
      const { activityId, durationMs } = await readJson(req);
      const ms = Math.max(0, Math.min(24 * 60 * 60 * 1000, Math.round(Number(durationMs) || 0)));
      if (activityId && ms > 0) {
        await db.query(
          'UPDATE viewer_activity SET duration_ms = GREATEST(COALESCE(duration_ms, 0), $1) WHERE id = $2 AND user_id = $3',
          [ms, activityId, v.userId]
        );
        await db.query('UPDATE viewer_users SET last_seen_at = $1 WHERE id = $2', [Date.now(), v.userId]);
      }
      return json(res, 200, { ok: true }), true;
    }

    /* public, read-only (gated when viewerAuthRequired is enabled) */
    if (p === '/api/public/views' && m === 'GET') {
      const access = await canAccessPublic(req, db);
      if (!access.ok) return json(res, 401, { error: 'Viewer sign-in required.' }), true;
      const { rows } = await db.query('SELECT * FROM views WHERE published = 1 AND listed = 1 ORDER BY name');
      return json(res, 200, rows.map((r) => rowToView(r, false))), true;
    }
    let mm = p.match(/^\/api\/public\/views\/([^/]+)$/);
    if (mm && m === 'GET') {
      const access = await canAccessPublic(req, db);
      if (!access.ok) return json(res, 401, { error: 'Viewer sign-in required.' }), true;
      const slug = decodeURIComponent(mm[1]);
      const { rows } = await db.query('SELECT * FROM views WHERE slug = $1 AND published = 1', [slug]);
      const r = rows[0];
      if (!r) return json(res, 404, { error: 'This view does not exist or is not published.' }), true;
      const activityId = await recordViewerActivity(db, access.viewer, 'view.open', slug);
      const viewObj = rowToView(r);
      if ((r.dataset_policy ?? 'latest') !== 'pinned') {
        const latestDs = (await db.query('SELECT id, business_date, created_at FROM datasets ORDER BY created_at DESC LIMIT 1')).rows[0];
        if (latestDs) {
          viewObj.spec = { ...(viewObj.spec || {}), datasetId: latestDs.id, businessDate: latestDs.business_date ?? viewObj.spec?.businessDate };
          viewObj.updatedAt = Math.max(Number(viewObj.updatedAt || 0), Number(latestDs.created_at || 0));
        }
      }
      res.setHeader('Cache-Control', 'no-store');
      return json(res, 200, { ...viewObj, ...(activityId ? { activityId } : {}) }), true;
    }
    mm = p.match(/^\/api\/public\/views\/([^/]+)\/data$/);
    if (mm && m === 'GET') {
      const access = await canAccessPublic(req, db);
      if (!access.ok) return json(res, 401, { error: 'Viewer sign-in required.' }), true;
      const { rows } = await db.query('SELECT * FROM views WHERE slug = $1 AND published = 1', [decodeURIComponent(mm[1])]);
      const view = rows[0];
      if (!view) return json(res, 404, { error: 'This view does not exist or is not published.' }), true;
      const spec = JSON.parse(view.spec || '{}');
      let snapRow = null;
      if ((view.dataset_policy ?? 'latest') === 'pinned' && spec.datasetId) {
        snapRow = (await db.query('SELECT snapshot FROM datasets WHERE id = $1', [spec.datasetId])).rows[0];
      }
      if (!snapRow && (view.dataset_policy ?? 'latest') === 'pinned') {
        snapRow = (await db.query('SELECT snapshot FROM datasets WHERE workbook_id = $1 ORDER BY created_at DESC LIMIT 1', [spec.workbookId || view.workbook_id])).rows[0];
      }
      if (!snapRow) snapRow = (await db.query('SELECT snapshot FROM datasets ORDER BY created_at DESC LIMIT 1')).rows[0];
      if (!snapRow) return json(res, 404, { error: 'No data available for this view.' }), true;
      const parsed = decodeSnapshot(Buffer.from(snapRow.snapshot));
      const projected = projectSnapshotForView(parsed, spec);
      res.setHeader('Cache-Control', 'no-store');
      return json(res, 200, projected), true;
    }
    mm = p.match(/^\/api\/workbooks\/([\w-]+)$/);
    if (mm && m === 'GET') {
      const pubAccess = (await canAccessPublic(req, db)).ok && (await db.query('SELECT 1 FROM views WHERE workbook_id = $1 AND published = 1', [mm[1]])).rows.length > 0;
      const ok = (await isAdmin(req, db)) || pubAccess;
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
    const actor = await getActor(req, db);
    if (!actor.admin) return json(res, 401, { error: 'Admin sign-in required.' }), true;

    if (p === '/api/security/viewers' && m === 'GET') {
      const viewerAuthRequired = await isViewerAuthRequired(db);
      const users = (await db.query(
        `SELECT u.id, u.username, u.active, u.created_at, u.last_login_at, u.last_seen_at, u.last_view_slug,
                COALESCE(SUM(a.duration_ms), 0) AS total_time_ms
         FROM viewer_users u
         LEFT JOIN viewer_activity a ON a.user_id = u.id
         GROUP BY u.id
         ORDER BY u.created_at DESC`
      )).rows;
      const activity = (await db.query('SELECT id, username, action, view_slug, duration_ms, created_at FROM viewer_activity ORDER BY created_at DESC LIMIT 200')).rows;
      return json(res, 200, { viewerAuthRequired, users, activity }), true;
    }
    if (p === '/api/security/viewers/settings' && m === 'PUT') {
      const { viewerAuthRequired } = await readJson(req);
      await db.query(
        "INSERT INTO app_settings (key, value) VALUES ('viewer_auth_required', $1) ON CONFLICT (key) DO UPDATE SET value = $1",
        [viewerAuthRequired ? '1' : '0']
      );
      return json(res, 200, { viewerAuthRequired: !!viewerAuthRequired }), true;
    }
    if (p === '/api/security/viewers' && m === 'POST') {
      const { username, password } = await readJson(req);
      const uname = String(username || '').trim();
      if (!uname || String(password || '').length < 4) return json(res, 400, { error: 'Username and password (min 4 chars) are required.' }), true;
      const exists = (await db.query('SELECT id FROM viewer_users WHERE LOWER(username) = LOWER($1)', [uname])).rows[0];
      if (exists) return json(res, 409, { error: 'Username already exists.' }), true;
      const id = crypto.randomUUID();
      await db.query(
        'INSERT INTO viewer_users (id, username, password_hash, active, created_at) VALUES ($1,$2,$3,TRUE,$4)',
        [id, uname, hashPassword(password), Date.now()]
      );
      return json(res, 201, { id, username: uname, active: true }), true;
    }
    mm = p.match(/^\/api\/security\/viewers\/([\w-]+)$/);
    if (mm && m === 'PUT') {
      const { active, password } = await readJson(req);
      const u = (await db.query('SELECT * FROM viewer_users WHERE id = $1', [mm[1]])).rows[0];
      if (!u) return json(res, 404, { error: 'User not found.' }), true;
      const nextActive = typeof active === 'boolean' ? active : u.active;
      const nextHash = password ? hashPassword(password) : u.password_hash;
      await db.query('UPDATE viewer_users SET active = $1, password_hash = $2 WHERE id = $3', [nextActive, nextHash, u.id]);
      if (!nextActive || password) {
        await db.query('UPDATE viewer_sessions SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL', [Date.now(), u.id]);
      }
      return json(res, 200, { ok: true }), true;
    }
    if (mm && m === 'DELETE') {
      await db.query('DELETE FROM viewer_users WHERE id = $1', [mm[1]]);
      return json(res, 200, { ok: true }), true;
    }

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
      const isUnlockOnly = cur.locked && b.locked === false && Object.keys(b).every((k) => k === 'locked');
      if (cur.locked && !isUnlockOnly) {
        return json(res, 423, { error: 'This view is locked. Unlock it first before making changes.' }), true;
      }
      if (b.spec || b.name || b.slug) await saveViewVersion(db, cur, b.spec ? 'Before update' : 'Before edit');
      const nextSlug = b.slug ? await uniqueSlug(db, slugify(b.slug), cur.id) : cur.slug;
      await db.query(
        'UPDATE views SET slug=$1, name=$2, description=$3, published=$4, listed=$5, locked=$6, workbook_id=$7, dataset_policy=$8, spec=$9, updated_at=$10 WHERE id=$11',
        [
          nextSlug, b.name?.trim() || cur.name, b.description ?? cur.description,
          b.published === undefined ? cur.published : b.published ? 1 : 0,
          b.listed === undefined ? cur.listed : b.listed ? 1 : 0,
          b.locked === undefined ? (cur.locked || 0) : b.locked ? 1 : 0,
          b.workbookId ?? cur.workbook_id, b.datasetPolicy ?? cur.dataset_policy ?? 'latest',
          b.spec ? JSON.stringify(b.spec) : cur.spec, Date.now(), cur.id,
        ]
      );
      await logAudit(db, actor.actorId, 'view.update', 'view', cur.id, { slug: nextSlug, locked: b.locked });
      const { rows } = await db.query('SELECT * FROM views WHERE id = $1', [cur.id]);
      return json(res, 200, rowToView(rows[0])), true;
    }
    if (mm && m === 'DELETE') {
      const cur = (await db.query('SELECT id, locked FROM views WHERE id = $1', [mm[1]])).rows[0];
      if (cur?.locked) return json(res, 423, { error: 'This view is locked. Unlock it before deleting.' }), true;
      await db.query('DELETE FROM views WHERE id = $1', [mm[1]]);
      await logAudit(db, actor.actorId, 'view.delete', 'view', mm[1]);
      return json(res, 200, { ok: true }), true;
    }
    mm = p.match(/^\/api\/views\/([\w-]+)\/versions$/);
    if (mm && m === 'GET') {
      const { rows } = await db.query('SELECT id, view_id, name, workbook_id, created_at, note, spec FROM view_versions WHERE view_id = $1 ORDER BY created_at DESC LIMIT 25', [mm[1]]);
      return json(res, 200, rows.map((r) => {
        let widgets = 0;
        try { widgets = JSON.parse(r.spec || '{}')?.config?.canvas?.pages?.reduce((n, pg) => n + (pg.widgets?.length || 0), 0) || 0; } catch {}
        return { id: r.id, viewId: r.view_id, name: r.name, workbookId: r.workbook_id, createdAt: Number(r.created_at), note: r.note, widgets };
      })), true;
    }
    mm = p.match(/^\/api\/views\/([\w-]+)\/restore$/);
    if (mm && m === 'POST') {
      const cur = (await db.query('SELECT * FROM views WHERE id = $1', [mm[1]])).rows[0];
      if (!cur) return json(res, 404, { error: 'View not found.' }), true;
      if (cur.locked) return json(res, 423, { error: 'This view is locked. Unlock it before restoring.' }), true;
      const { versionId } = await readJson(req);
      const ver = (await db.query('SELECT * FROM view_versions WHERE id = $1 AND view_id = $2', [versionId, cur.id])).rows[0];
      if (!ver) return json(res, 404, { error: 'Version not found.' }), true;
      await saveViewVersion(db, cur, 'Before restore');
      await db.query('UPDATE views SET spec = $1, workbook_id = $2, name = $3, updated_at = $4 WHERE id = $5', [ver.spec, ver.workbook_id ?? cur.workbook_id, ver.name || cur.name, Date.now(), cur.id]);
      await logAudit(db, actor.actorId, 'view.restore', 'view', cur.id, { versionId });
      const { rows } = await db.query('SELECT * FROM views WHERE id = $1', [cur.id]);
      return json(res, 200, rowToView(rows[0])), true;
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
