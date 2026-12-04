const DB = 'dyn-dashboard', STORE = 'files';
function open() {
  return new Promise<any>((res, rej) => {
    const r: any = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function saveFile(name: string, buffer: any) {
  try { const db = await open(); await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put({ name, buffer, savedAt: Date.now() }, 'active'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); } catch { /* storage unavailable: dataset stays in memory only */ }
}
export async function loadFile() {
  try { const db = await open(); return await new Promise<any>((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get('active'); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); } catch { return null; }
}
export async function clearFile() {
  try { const db = await open(); await new Promise((res) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete('active'); tx.oncomplete = res; }); } catch { /* ignore */ }
}
const ls = {
  get(k: string, d: any) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k: string, v: any) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
export { ls };
