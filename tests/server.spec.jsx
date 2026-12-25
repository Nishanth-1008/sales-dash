import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Readable } from 'node:stream';

const sessions = new Map();
vi.mock('../server/db.mjs', () => ({
  getDb: async () => ({
    query: async (sql, params = []) => {
      if (sql.includes('INSERT INTO auth_sessions')) {
        sessions.set(params[0], { id: params[0], revoked_at: null, expires_at: params[2] });
        return { rows: [] };
      }
      if (sql.includes('FROM auth_sessions WHERE id =')) {
        const s = sessions.get(params[0]);
        return { rows: s && !s.revoked_at && s.expires_at > params[1] ? [s] : [] };
      }
      if (sql.includes('UPDATE auth_sessions SET revoked_at')) {
        const s = sessions.get(params[1]);
        if (s) s.revoked_at = params[0];
        return { rows: [] };
      }
      if (sql.includes('FROM views WHERE published = 1')) return { rows: [] };
      if (sql.includes('FROM views ORDER BY')) return { rows: [] };
      return { rows: [] };
    },
  }),
}));

function mockReq(method, url, headers = {}, body = null) {
  const s = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  s.method = method;
  s.url = url;
  s.headers = headers;
  s.socket = { remoteAddress: '127.0.0.1' };
  return s;
}

function mockRes() {
  let status = 200;
  let headers = {};
  let raw = '';
  return {
    writeHead(c, h) { status = c; headers = h || {}; },
    end(chunk) { if (chunk) raw += chunk.toString(); },
    get status() { return status; },
    get json() { return raw ? JSON.parse(raw) : null; },
    get headers() { return headers; },
  };
}

describe('server/api auth & routes (D17)', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.ADMIN_PASSWORD = 'test-secret-password';
    process.env.SESSION_SECRET = 'test-session-secret-32-chars-long';
  });

  it('rejects unauthenticated admin requests with 401 and allows public views', async () => {
    const { handleApi } = await import('../server/api.mjs');

    const resUnauth = mockRes();
    await handleApi(mockReq('GET', '/api/views'), resUnauth);
    expect(resUnauth.status).toBe(401);

    const resPub = mockRes();
    await handleApi(mockReq('GET', '/api/public/views'), resPub);
    expect(resPub.status).toBe(200);
    expect(resPub.json).toEqual([]);
  });

  it('issues an HttpOnly session cookie on valid login, rejects invalid password, and revokes on logout', async () => {
    const { handleApi } = await import('../server/api.mjs');

    const badLogin = mockRes();
    await handleApi(mockReq('POST', '/api/login', { 'content-type': 'application/json' }, { password: 'wrong' }), badLogin);
    expect(badLogin.status).toBe(401);

    const goodLogin = mockRes();
    await handleApi(mockReq('POST', '/api/login', { 'content-type': 'application/json' }, { password: 'test-secret-password' }), goodLogin);
    expect(goodLogin.status).toBe(200);
    const setCookie = goodLogin.headers['Set-Cookie'] || '';
    expect(setCookie).toContain('dash_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    const cookiePair = setCookie.split(';')[0];

    const authedViews = mockRes();
    await handleApi(mockReq('GET', '/api/views', { cookie: cookiePair }), authedViews);
    expect(authedViews.status).toBe(200);

    const invalidToken = mockRes();
    await handleApi(mockReq('GET', '/api/views', { cookie: 'dash_session=invalid.token' }), invalidToken);
    expect(invalidToken.status).toBe(401);

    const logoutRes = mockRes();
    await handleApi(mockReq('POST', '/api/logout', { cookie: cookiePair }), logoutRes);
    expect(logoutRes.status).toBe(200);

    const afterLogout = mockRes();
    await handleApi(mockReq('GET', '/api/views', { cookie: cookiePair }), afterLogout);
    expect(afterLogout.status).toBe(401);
  });
});
