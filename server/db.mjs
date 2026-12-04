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
      ssl: { rejectUnauthorized: false },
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

      CREATE TABLE IF NOT EXISTS processing_jobs (
        id TEXT PRIMARY KEY,
        workbook_id TEXT REFERENCES workbooks(id),
        job_type TEXT NOT NULL,
        status TEXT NOT NULL,
        error TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dataset_series (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        signature TEXT NOT NULL,
        schema_contract JSONB NOT NULL,
        locked_at BIGINT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dataset_series_signature ON dataset_series(signature);

      CREATE TABLE IF NOT EXISTS snapshots (
        id TEXT PRIMARY KEY,
        gzip_data BYTEA NOT NULL,
        row_count INTEGER NOT NULL,
        table_count INTEGER NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        series_id TEXT NOT NULL REFERENCES dataset_series(id),
        file_name TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        business_date TEXT NOT NULL,
        uploaded_at BIGINT NOT NULL,
        snapshot_id TEXT NOT NULL REFERENCES snapshots(id),
        is_active INTEGER NOT NULL DEFAULT 0,
        CHECK (is_active IN (0, 1))
      );
      CREATE INDEX IF NOT EXISTS idx_datasets_series ON datasets(series_id);
      CREATE INDEX IF NOT EXISTS idx_datasets_business_date ON datasets(business_date);

      ALTER TABLE views ADD COLUMN IF NOT EXISTS dataset_policy TEXT NOT NULL DEFAULT 'latest' CHECK (dataset_policy IN ('latest', 'pinned'));
      CREATE INDEX IF NOT EXISTS idx_views_dataset_policy ON views(dataset_policy);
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
