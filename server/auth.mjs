import crypto from 'node:crypto';

const PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Rate-limit login attempts per IP: { ip: { count, firstAttempt } }
const loginAttempts = new Map();
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export function checkRateLimit(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now - rec.firstAttempt > LOGIN_WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, firstAttempt: now });
    return true;
  }
  if (rec.count >= LOGIN_MAX_ATTEMPTS) return false;
  rec.count++;
  return true;
}

export function resetRateLimit(ip) {
  loginAttempts.delete(ip);
}

export function makeToken(actorId) {
  if (!SESSION_SECRET) throw new Error('SESSION_SECRET is required for token signing');
  const iat = Date.now();
  const exp = iat + TOKEN_TTL_MS;
  const payload = { sub: actorId, iat, exp };
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(JSON.stringify(payload)).digest('hex');
  return { token: Buffer.from(JSON.stringify({ payload, sig })).toString('base64url'), exp };
}

export function verifyToken(tokenStr) {
  if (!SESSION_SECRET) return null;
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(tokenStr, 'base64url').toString('utf8'));
  } catch { return null; }
  const { payload, sig } = parsed;
  if (!payload || !sig || typeof payload.exp !== 'number') return null;
  if (Date.now() > payload.exp) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(JSON.stringify(payload)).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return { admin: true, actorId: payload.sub };
}

export function signPassword(password) {
  if (!SESSION_SECRET) throw new Error('SESSION_SECRET is required for password hashing');
  return crypto.createHmac('sha256', SESSION_SECRET).update(password).digest('hex');
}

export function isAuthConfigured() {
  return !!PASSWORD || !!process.env.NEON_AUTH_JWKS_URL;
}

export { PASSWORD, SESSION_SECRET, TOKEN_TTL_MS };
