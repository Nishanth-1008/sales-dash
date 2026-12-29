import crypto from 'node:crypto';

const memTokens = new Set();

async function ensureTable(db) {
  if (!db) return;
  await db.query('CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, updated_at TIMESTAMPTZ DEFAULT NOW())');
}

export async function registerPushToken(token, db) {
  if (typeof token !== 'string' || token.length < 10) return;
  memTokens.add(token);
  if (db) {
    await ensureTable(db);
    await db.query('INSERT INTO push_tokens (token, updated_at) VALUES ($1, NOW()) ON CONFLICT (token) DO UPDATE SET updated_at = NOW()', [token]);
  }
}

async function getTokens(db) {
  if (!db) return [...memTokens];
  await ensureTable(db);
  const { rows } = await db.query('SELECT token FROM push_tokens');
  return rows.map((r) => r.token);
}

async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })).toString('base64url');
  const sig = crypto.createSign('RSA-SHA256').update(`${header}.${claim}`).sign(sa.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claim}.${sig}` }),
  });
  const data = await res.json();
  return data.access_token;
}

export async function notifyPushSubscribers(reason = 'update', db = null) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return { sent: 0, total: 0, error: 'FIREBASE_SERVICE_ACCOUNT_JSON not set' };
  const tokens = await getTokens(db);
  if (!tokens.length) return { sent: 0, total: 0, error: 'No registered devices yet' };
  try {
    const sa = JSON.parse(raw);
    const accessToken = await getAccessToken(sa);
    if (!accessToken) return { sent: 0, total: tokens.length, error: 'Failed to get FCM access token' };
    const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
    const isData = reason === 'dataset_uploaded';
    const title = isData ? 'Sales Dashboard · New Data' : 'Sales Dashboard · View Updated';
    const body = isData
      ? 'Fresh sales data is live. Tap to view the latest numbers.'
      : 'A dashboard view was just updated. Tap to open.';
    let sent = 0;
    const errors = [];
    await Promise.allSettled(tokens.map(async (token) => {
      const r = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body },
            data: { type: 'sync', reason, ts: String(Date.now()) },
            android: {
              priority: 'high',
              notification: {
                channel_id: 'sales_updates',
                color: '#3b82f6',
              },
            },
          },
        }),
      });
      if (r.ok) {
        sent++;
      } else {
        const errText = await r.text().catch(() => String(r.status));
        errors.push(`${r.status}: ${errText.slice(0, 120)}`);
        if (r.status === 404 || r.status === 410) {
          memTokens.delete(token);
          if (db) await db.query('DELETE FROM push_tokens WHERE token = $1', [token]).catch(() => {});
        }
      }
    }));
    return { sent, total: tokens.length, errors };
  } catch (e) {
    return { sent: 0, total: tokens.length, error: e.message };
  }
}
