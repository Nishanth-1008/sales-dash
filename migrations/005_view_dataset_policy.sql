-- P3-T1: dataset_policy on views (default 'latest').
-- Views with dataset_policy = 'latest' are automatically re-pointed at the
-- newest uploaded workbook on confirmUpload, so viewers see fresh data
-- without an admin "Update from dashboard".
ALTER TABLE views ADD COLUMN IF NOT EXISTS dataset_policy TEXT DEFAULT 'latest';
