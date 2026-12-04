import { getDb } from '../db.mjs';

const json = (res, code, body) => {
  const s = JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(s);
};

export async function handleSchema(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const m = req.method;
  const mm = p.match(/^\/api\/schema\/([^/]+)$/);

  if (mm && m === 'GET') {
    try {
      const db = await getDb();
      const { rows } = await db.query('SELECT * FROM dataset_series WHERE id = $1 OR signature = $1', [mm[1]]);
      if (!rows.length) return json(res, 404, { error: 'Dataset series not found.' });
      const series = rows[0];
      return json(res, 200, {
        id: series.id,
        name: series.name,
        signature: series.signature,
        schemaContract: series.schema_contract,
        lockedAt: series.locked_at,
      });
    } catch (e) {
      return json(res, 500, { error: e.message });
    }
  }

  return false;
}
