import crypto from 'node:crypto';
import { getDb, closeDb } from './db.mjs';
import { uploadObject, headObject, WORKBOOKS_BUCKET, isStorageConfigured } from './storage.mjs';

export async function migrateWorkbooks() {
  if (!isStorageConfigured()) {
    throw new Error('Object Storage is not configured. Run `neon deploy` first.');
  }
  const db = await getDb();
  const { rows } = await db.query(
    `SELECT id, name, size, data FROM workbooks WHERE data IS NOT NULL AND (storage_status IS NULL OR storage_status != 'uploaded')`
  );

  let migrated = 0;
  for (const row of rows) {
    const buf = Buffer.from(row.data);
    const checksum = crypto.createHash('sha256').update(buf).digest('hex');
    const safeName = row.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `workbooks/${row.id}/${safeName}`;

    await uploadObject(WORKBOOKS_BUCKET, key, buf, 'application/octet-stream');
    const head = await headObject(WORKBOOKS_BUCKET, key);
    if (Number(head.ContentLength) !== buf.length) {
      throw new Error(`Size mismatch for ${row.id}: expected ${buf.length}, got ${head.ContentLength}`);
    }

    await db.query(
      `UPDATE workbooks SET storage_key=$1, storage_bucket=$2, checksum=$3, storage_status='uploaded' WHERE id=$4`,
      [key, WORKBOOKS_BUCKET, checksum, row.id]
    );
    migrated++;
    console.log(`Migrated workbook ${row.id} (${row.name}) -> ${WORKBOOKS_BUCKET}/${key}`);
  }
  return { totalChecked: rows.length, migrated };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrateWorkbooks()
    .then((res) => {
      console.log('Migration complete:', res);
      return closeDb();
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
