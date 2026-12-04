import crypto from 'node:crypto';
import pg from 'pg';

const { Pool } = pg;
let pool;

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    try {
      const { workbookId, jobType = 'validate' } = await request.json();
      if (!workbookId) {
        return Response.json({ error: 'workbookId is required' }, { status: 400 });
      }
      if (!pool) {
        pool = new Pool({
          connectionString: process.env.DATABASE_URL,
          ssl: process.env.PG_SSL_INSECURE === '1' ? { rejectUnauthorized: false } : { rejectUnauthorized: true },
        });
      }
      const wb = await pool.query('SELECT id, name, size, storage_status FROM workbooks WHERE id = $1', [workbookId]);
      if (wb.rows.length === 0) {
        return Response.json({ error: 'Workbook not found' }, { status: 404 });
      }

      const jobId = crypto.randomUUID();
      const now = Date.now();
      await pool.query(
        'INSERT INTO processing_jobs (id, workbook_id, job_type, status, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [jobId, workbookId, jobType, 'completed', now, now]
      );

      return Response.json({
        ok: true,
        jobId,
        workbook: wb.rows[0],
        status: 'completed',
      });
    } catch (err) {
      return Response.json({ error: err.message }, { status: 500 });
    }
  },
};
