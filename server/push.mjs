import crypto from 'node:crypto';

const tokens = new Set();

export function registerPushToken(token) {
  if (typeof token === 'string' && token.length > 10) tokens.add(token);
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

export async function notifyPushSubscribers(reason = 'update') {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || !tokens.size) return;
  try {
    const sa = JSON.parse(raw);
    const accessToken = await getAccessToken(sa);
    if (!accessToken) return;
    const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
    const isData = reason === 'dataset_uploaded';
    const title = isData ? 'Sales Dashboard · New Data' : 'Sales Dashboard · View Updated';
    const body = isData
      ? 'Fresh sales data is live. Tap to view the latest numbers.'
      : 'A dashboard view was just updated. Tap to open.';
    await Promise.allSettled([...tokens].map(async (token) => {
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
      if (r.status === 404 || r.status === 410) tokens.delete(token);
    }));
  } catch {}
}
