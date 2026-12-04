import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { getDb } from './db.mjs';

/** Store a gzip-compressed JSON snapshot and return its id. */
export async function saveSnapshot(doc) {
  const json = JSON.stringify(doc);
  const gzip = zlib.gzipSync(Buffer.from(json, 'utf8'));
  const id = crypto.createHash('sha256').update(json).digest('hex').slice(0, 24);
  const db = await getDb();
  const rowCount = doc.tables ? doc.tables.reduce((s, t) => s + (t.rowCount || 0), 0) : 0;
  const tableCount = doc.tables ? doc.tables.length : 0;
  await db.query(
    'INSERT INTO snapshots (id, gzip_data, row_count, table_count, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING',
    [id, gzip, rowCount, tableCount, Date.now()]
  );
  return id;
}

/** Load and decompress a snapshot by id. */
export async function loadSnapshot(id) {
  const db = await getDb();
  const { rows } = await db.query('SELECT gzip_data FROM snapshots WHERE id = $1', [id]);
  if (!rows.length) return null;
  const json = zlib.gunzipSync(Buffer.from(rows[0].gzip_data)).toString('utf8');
  return JSON.parse(json, (key, value) => {
    if (value && typeof value === 'object' && value.$d !== undefined) return new Date(value.$d);
    return value;
  });
}

/** Load the latest snapshot for a series. */
export async function latestSnapshotForSeries(seriesId) {
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT s.id FROM snapshots s JOIN datasets d ON d.snapshot_id = s.id WHERE d.series_id = $1 AND d.is_active = 1 ORDER BY d.uploaded_at DESC LIMIT 1`,
    [seriesId]
  );
  if (!rows.length) return null;
  return loadSnapshot(rows[0].id);
}

export { saveSnapshot as createSnapshot, loadSnapshot as getSnapshot };
