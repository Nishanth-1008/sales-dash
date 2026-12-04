-- 003: datasets - dated snapshots of uploaded workbooks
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
