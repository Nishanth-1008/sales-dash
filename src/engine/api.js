/** Client for the views API (server/api.mjs). The views live in a SQLite file on the server. */
const TOKEN = 'dash.admin.token';
export const token = { get: () => { try { return localStorage.getItem(TOKEN) || ''; } catch { return ''; } }, set: (t) => { try { t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN); } catch { /* ignore */ } } };

async function call(path, { method = 'GET', body, raw, headers = {}, binary } = {}) {
  const h = { ...headers }; const t = token.get(); if (t) h.Authorization = `Bearer ${t}`;
  if (body !== undefined && !raw) h['Content-Type'] = 'application/json';
  let res;
  try { res = await fetch(`/api${path}`, { method, headers: h, body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('Cannot reach the dashboard server. Start it with "npm run dev" or "npm start".'); }
  if (!res.ok) { let msg = `Request failed (${res.status})`; try { msg = (await res.json()).error || msg; } catch { /* not JSON */ } throw new Error(msg); }
  return binary ? res.arrayBuffer() : res.json();
}
export const api = {
  latestSnapshot: async () => {
    const res = await fetch('/api/datasets/latest/snapshot');
    if (res.status === 404) return null;
    if (!res.ok) { let msg = `Request failed (${res.status})`; try { msg = (await res.json()).error || msg; } catch {} throw new Error(msg); }
    return res.json();
  },
  session: () => call('/session'),
  login: async (password) => { const r = await call('/login', { method: 'POST', body: { password } }); token.set(r.token); return r; },
  logout: () => token.set(''),
  listPublic: () => call('/public/views'),
  getPublic: (slug) => call(`/public/views/${encodeURIComponent(slug)}`),
  listViews: () => call('/views'),
  getView: (id) => call(`/views/${id}`),
  createView: (b) => call('/views', { method: 'POST', body: b }),
  updateView: (id, b) => call(`/views/${id}`, { method: 'PUT', body: b }),
  deleteView: (id) => call(`/views/${id}`, { method: 'DELETE' }),
  uploadWorkbook: (buffer, name) => call('/workbooks', { method: 'POST', raw: true, body: buffer, headers: { 'X-Filename': encodeURIComponent(name), 'Content-Type': 'application/octet-stream' } }),
  workbook: (id) => call(`/workbooks/${id}`, { binary: true }),
  downloadDb: async () => { const res = await fetch('/api/db/download', { headers: token.get() ? { Authorization: `Bearer ${token.get()}` } : {} }); if (!res.ok) throw new Error('Could not download the database.'); const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = 'dashboard.db'; a.click(); },
};
