-- 002: dataset_series - frozen schema contracts per uploaded workbook series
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
