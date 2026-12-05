import pg from 'pg';
import dotenv from 'dotenv';
import fs from 'node:fs';

if (fs.existsSync('.env.local')) dotenv.config({ path: '.env.local' });
dotenv.config();

const { Pool } = pg;

let pool;
let initialized = false;

export const DB_INFO = process.env.DATABASE_URL ? 'Neon Postgres (DATABASE_URL)' : 'No DATABASE_URL configured';

export async function getDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Run `neon deploy` or set DATABASE_URL in .env.local.');
  }
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PG_SSL_INSECURE === '1' ? { rejectUnauthorized: false } : { rejectUnauthorized: true },
    });
  }
  if (!initialized) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS workbooks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        size INTEGER NOT NULL,
        created_at BIGINT NOT NULL,
        data BYTEA,
        storage_key TEXT,
        storage_bucket TEXT,
        content_type TEXT DEFAULT 'application/octet-stream',
        checksum TEXT,
        storage_status TEXT DEFAULT 'pending'
      );

      ALTER TABLE workbooks ADD COLUMN IF NOT EXISTS storage_key TEXT;
      ALTER TABLE workbooks ADD COLUMN IF NOT EXISTS storage_bucket TEXT;
      ALTER TABLE workbooks ADD COLUMN IF NOT EXISTS content_type TEXT DEFAULT 'application/octet-stream';
      ALTER TABLE workbooks ADD COLUMN IF NOT EXISTS checksum TEXT;
      ALTER TABLE workbooks ADD COLUMN IF NOT EXISTS storage_status TEXT DEFAULT 'pending';
      ALTER TABLE workbooks ALTER COLUMN data DROP NOT NULL;

      CREATE INDEX IF NOT EXISTS idx_workbooks_checksum ON workbooks(checksum);

      CREATE TABLE IF NOT EXISTS views (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        published INTEGER NOT NULL DEFAULT 0,
        listed INTEGER NOT NULL DEFAULT 1,
        workbook_id TEXT REFERENCES workbooks(id),
        spec TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_reports (
        id TEXT PRIMARY KEY,
        workbook_id TEXT REFERENCES workbooks(id),
        report_type TEXT NOT NULL,
        model TEXT NOT NULL,
        result JSONB NOT NULL,
        created_by TEXT DEFAULT 'admin',
        created_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ai_reports_wb ON ai_reports(workbook_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

      CREATE TABLE IF NOT EXISTS dashboard_configs (
        signature TEXT PRIMARY KEY,
        measures JSONB NOT NULL DEFAULT '{}'::jsonb,
        metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS processing_jobs (
        id TEXT PRIMARY KEY,
        workbook_id TEXT REFERENCES workbooks(id),
        job_type TEXT NOT NULL,
        status TEXT NOT NULL,
        error TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );

      ALTER TABLE views ADD COLUMN IF NOT EXISTS dataset_policy TEXT DEFAULT 'latest';

      CREATE TABLE IF NOT EXISTS dataset_series (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        schema_contract JSONB,
        active_dataset_id TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        series_id TEXT REFERENCES dataset_series(id),
        workbook_id TEXT REFERENCES workbooks(id),
        business_date TEXT NOT NULL,
        snapshot BYTEA NOT NULL,
        stats JSONB DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_datasets_series_created ON datasets(series_id, created_at DESC);
    `);
    initialized = true;
  }
  return pool;
}

export const closeDb = async () => {
  if (pool) {
    await pool.end();
    pool = null;
    initialized = false;
  }
};
