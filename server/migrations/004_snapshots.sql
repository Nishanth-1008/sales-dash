-- 004: snapshots - gzip-compressed JSON snapshots of parsed workbooks
CREATE TABLE IF NOT EXISTS snapshots (
  id TEXT PRIMARY KEY,
  gzip_data BYTEA NOT NULL,
  row_count INTEGER NOT NULL,
  table_count INTEGER NOT NULL,
  created_at BIGINT NOT NULL
);
