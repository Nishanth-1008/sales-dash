import { describe, it, expect } from 'vitest';
import {
  hashPassword, verifyPassword,
  generateTotp, verifyTotp,
  signToken, verifyToken,
  parseCookies, sessionCookieHeader,
  hashIp, lockoutDurationMs,
} from '../server/auth.mjs';

describe('server/auth', () => {
  it('hashes and verifies scrypt passwords', () => {
    const h = hashPassword('S3cur3!Pass');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('S3cur3!Pass', { passwordHash: h })).toBe(true);
    expect(verifyPassword('wrong', { passwordHash: h })).toBe(false);
  });

  it('generates and verifies RFC 6238 TOTP codes', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const now = 1_700_000_000_000;
    const code = generateTotp(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotp(secret, code, now)).toBe(true);
    expect(verifyTotp(secret, code, now + 30_000)).toBe(true); // +-1 step window
    expect(verifyTotp(secret, '000000', now)).toBe(false);
  });

  it('signs and verifies HMAC tokens with expiration', () => {
    const secret = 'test-secret';
    const tok = signToken({ role: 'admin', jti: '123' }, secret, 60_000);
    const data = verifyToken(tok, secret);
    expect(data?.role).toBe('admin');
    expect(data?.jti).toBe('123');
    expect(verifyToken(tok, 'wrong-secret')).toBeNull();
    const expired = signToken({ role: 'admin' }, secret, -1000);
    expect(verifyToken(expired, secret)).toBeNull();
  });

  it('parses cookies and builds HttpOnly SameSite=Strict cookie headers', () => {
    const header = sessionCookieHeader('abc.def', 43200, true);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Strict');
    expect(header).toContain('Secure');
    const parsed = parseCookies({ headers: { cookie: 'foo=1; dash_session=abc.def' } });
    expect(parsed.dash_session).toBe('abc.def');
  });

  it('computes deterministic IP hashes and exponential lockout durations', () => {
    expect(hashIp('1.2.3.4', 'sec')).toBe(hashIp('1.2.3.4', 'sec'));
    expect(hashIp('1.2.3.4', 'sec')).not.toBe(hashIp('1.2.3.5', 'sec'));
    expect(lockoutDurationMs(4)).toBe(0);
    expect(lockoutDurationMs(5)).toBe(60_000);
    expect(lockoutDurationMs(10)).toBe(15 * 60_000);
    expect(lockoutDurationMs(15)).toBe(60 * 60_000);
  });
});
