import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Readable } from 'node:stream';

vi.mock('../server/db.mjs', () => ({
  getDb: async () => ({
    query: async (sql) => {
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

  it('issues an expiring signed token on valid login and rejects invalid/wrong password', async () => {
    const { handleApi } = await import('../server/api.mjs');

    const badLogin = mockRes();
    await handleApi(mockReq('POST', '/api/login', { 'content-type': 'application/json' }, { password: 'wrong' }), badLogin);
    expect(badLogin.status).toBe(401);

    const goodLogin = mockRes();
    await handleApi(mockReq('POST', '/api/login', { 'content-type': 'application/json' }, { password: 'test-secret-password' }), goodLogin);
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.json.token).toBeTruthy();

    const authedViews = mockRes();
    await handleApi(mockReq('GET', '/api/views', { authorization: `Bearer ${goodLogin.json.token}` }), authedViews);
    expect(authedViews.status).toBe(200);

    const invalidToken = mockRes();
    await handleApi(mockReq('GET', '/api/views', { authorization: 'Bearer invalid.token' }), invalidToken);
    expect(invalidToken.status).toBe(401);
  });
});
