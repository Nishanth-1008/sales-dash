import crypto from 'node:crypto';

export const SESSION_COOKIE = 'dash_session';
export const VIEWER_COOKIE = 'viewer_session';
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function timingSafeStrEq(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(input, { password = '', passwordHash = '' }) {
  if (passwordHash && passwordHash.startsWith('scrypt$')) {
    const parts = passwordHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(String(input || ''), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  if (!password) return true;
  return timingSafeStrEq(input || '', password);
}

function base32ToBuffer(b32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(b32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotp(secretBase32, nowMs = Date.now(), stepSec = 30) {
  const key = base32ToBuffer(secretBase32);
  const counter = Math.floor(nowMs / 1000 / stepSec);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secretBase32, code, nowMs = Date.now(), windowSteps = 1) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean) || !secretBase32) return false;
  for (let d = -windowSteps; d <= windowSteps; d++) {
    const expected = generateTotp(secretBase32, nowMs + d * 30_000);
    if (timingSafeStrEq(clean, expected)) return true;
  }
  return false;
}

export function signToken(data, secret, ttlMs) {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttlMs })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token, secret) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (!timingSafeStrEq(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || Number(data.exp) <= Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const hdr = req.headers?.cookie || '';
  const out = {};
  for (const part of hdr.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function isHttpsReq(req) {
  return req.headers?.['x-forwarded-proto'] === 'https' || !!req.socket?.encrypted || process.env.NODE_ENV === 'production';
}

export function cookieHeader(name, token, maxAgeSec, secure) {
  return `${name}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
}

export function sessionCookieHeader(token, maxAgeSec, secure) {
  return cookieHeader(SESSION_COOKIE, token, maxAgeSec, secure);
}

export function hashIp(ip, secret) {
  return crypto.createHmac('sha256', secret).update(String(ip || 'local')).digest('hex').slice(0, 32);
}

export function lockoutDurationMs(failCount) {
  if (failCount >= 15) return 60 * 60_000;
  if (failCount >= 10) return 15 * 60_000;
  if (failCount >= 5) return 60_000;
  return 0;
}
