-- 005: dataset_policy on views - controls whether a view follows latest upload
ALTER TABLE views ADD COLUMN IF NOT EXISTS dataset_policy TEXT NOT NULL DEFAULT 'latest' CHECK (dataset_policy IN ('latest', 'pinned'));
CREATE INDEX IF NOT EXISTS idx_views_dataset_policy ON views(dataset_policy);
