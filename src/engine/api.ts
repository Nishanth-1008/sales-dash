/** Client for the views API (server/api.mjs). Uses HttpOnly session cookies instead of localStorage tokens. */
export const token = { get: () => '', set: (_t: string) => {} };

async function call(path: string, opts: { method?: string; body?: any; raw?: boolean; headers?: Record<string, string>; binary?: boolean } = {}) {
  const { method = 'GET', body, raw, headers = {}, binary } = opts;
  const h: Record<string, string> = { ...headers };
  if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
  let res: Response;
  try { res = await fetch(`/api${path}`, { method, credentials: 'include', headers: h, body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('Cannot reach the dashboard server. Start it with "npm run dev" or "npm start".'); }
  if (!res.ok) { let msg = `Request failed (${res.status})`; try { msg = (await res.json()).error || msg; } catch { /* not JSON */ } throw new Error(msg); }
  return binary ? res.arrayBuffer() : res.json();
}
export const api = {
  latestSnapshot: async () => {
    const res = await fetch('/api/datasets/latest/snapshot', { credentials: 'include' });
    if (res.status === 404) return null;
    if (!res.ok) { let msg = `Request failed (${res.status})`; try { msg = (await res.json()).error || msg; } catch {} throw new Error(msg); }
    return res.json();
  },
  session: () => call('/session'),
  login: (password: string) => call('/login', { method: 'POST', body: { password } }),
  verifyMfa: (challengeToken: string, code: string) => call('/login/mfa', { method: 'POST', body: { challengeToken, code } }),
  logout: () => call('/logout', { method: 'POST' }).catch(() => {}),
  logoutAll: () => call('/logout/all', { method: 'POST' }),
  viewerSession: () => call('/viewer/session'),
  viewerLogin: (username: string, password: string) => call('/viewer/login', { method: 'POST', body: { username, password } }),
  viewerLogout: () => call('/viewer/logout', { method: 'POST' }).catch(() => {}),
  viewerHeartbeat: (activityId: string, durationMs: number) => fetch('/api/viewer/heartbeat', {
    method: 'POST', credentials: 'include', keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ activityId, durationMs }),
  }).catch(() => {}),
  registerPushToken: (token: string) => call('/push/register', { method: 'POST', body: JSON.stringify({ token }) }),
  testPush: () => call('/push/test', { method: 'POST' }),
  getViewerSecurity: () => call('/security/viewers'),
  setViewerAuthRequired: (viewerAuthRequired: boolean) => call('/security/viewers/settings', { method: 'PUT', body: { viewerAuthRequired } }),
  createViewerUser: (username: string, password: string) => call('/security/viewers', { method: 'POST', body: { username, password } }),
  updateViewerUser: (id: string, patch: { active?: boolean; password?: string }) => call(`/security/viewers/${id}`, { method: 'PUT', body: patch }),
  deleteViewerUser: (id: string) => call(`/security/viewers/${id}`, { method: 'DELETE' }),
  listPublic: () => call('/public/views'),
  getPublic: (slug: string) => call(`/public/views/${encodeURIComponent(slug)}`),
  getPublicData: (slug: string) => call(`/public/views/${encodeURIComponent(slug)}/data`),
  listViews: () => call('/views'),
  getView: (id: string) => call(`/views/${id}`),
  createView: (b: any) => call('/views', { method: 'POST', body: b }),
  updateView: (id: string, b: any) => call(`/views/${id}`, { method: 'PUT', body: b }),
  deleteView: (id: string) => call(`/views/${id}`, { method: 'DELETE' }),
  listViewVersions: (id: string) => call(`/views/${id}/versions`),
  restoreViewVersion: (id: string, versionId: string) => call(`/views/${id}/restore`, { method: 'POST', body: { versionId } }),
  uploadWorkbook: (buffer: any, name: string) => call('/workbooks', { method: 'POST', raw: true, body: buffer, headers: { 'X-Filename': encodeURIComponent(name), 'Content-Type': 'application/octet-stream' } }),
  /** POST the workbook to /api/datasets: server parses, validates contract, stores gzip snapshot. Returns { datasetId, workbookId, businessDate, report }. */
  createDataset: (buffer: any, name: string, opts: { date?: string; lock?: boolean; seriesId?: string } = {}) => {
    const { date, lock, seriesId } = opts;
    const qs = new URLSearchParams();
    if (date) qs.set('date', date);
    if (lock) qs.set('lock', '1');
    if (seriesId) qs.set('seriesId', seriesId);
    const path = `/datasets${qs.toString() ? '?' + qs.toString() : ''}`;
    return call(path, { method: 'POST', raw: true, body: buffer, headers: { 'X-Filename': encodeURIComponent(name), 'Content-Type': 'application/octet-stream' } });
  },
  workbook: (id: string) => call(`/workbooks/${id}`, { binary: true }),
  getConfig: (signature: string) => call(`/config?signature=${encodeURIComponent(signature)}`),
  saveConfig: (body: { signature: string; measures: any; metrics: any }) => call('/config', { method: 'PUT', body }),
  downloadDb: async () => { const res = await fetch('/api/db/download', { credentials: 'include' }); if (!res.ok) throw new Error('Could not download the database.'); const ct = res.headers.get('content-type') || ''; if (ct.includes('application/json')) { const m = await res.json(); throw new Error(m?.message || 'Database download is not available.'); } const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = 'dashboard.db'; a.click(); },
};
