import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export const DB_PATH = path.resolve(process.env.DB_PATH || 'data/dashboard.db');
let db;
export function getDb() {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS workbooks (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL, data BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS views (
      id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT DEFAULT '',
      published INTEGER NOT NULL DEFAULT 0, listed INTEGER NOT NULL DEFAULT 1,
      workbook_id TEXT REFERENCES workbooks(id), spec TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
  `);
  return db;
}
export const closeDb = () => { db?.close(); db = null; };
