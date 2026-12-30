// server/api.mjs
import crypto3 from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

// server/db.mjs
import pg from "pg";
import dotenv from "dotenv";
import fs from "node:fs";
if (fs.existsSync(".env.local")) dotenv.config({ path: ".env.local" });
dotenv.config();
var { Pool } = pg;
var pool;
var initialized = false;
var DB_INFO = process.env.DATABASE_URL ? "Neon Postgres (DATABASE_URL)" : "No DATABASE_URL configured";
async function getDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Run `neon deploy` or set DATABASE_URL in .env.local.");
  }
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PG_SSL_INSECURE === "1" ? { rejectUnauthorized: false } : { rejectUnauthorized: true }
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

      CREATE TABLE IF NOT EXISTS auth_attempts (
        ip_hash TEXT PRIMARY KEY,
        fail_count INTEGER NOT NULL DEFAULT 0,
        locked_until BIGINT NOT NULL DEFAULT 0,
        updated_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_sessions (
        id TEXT PRIMARY KEY,
        created_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL,
        revoked_at BIGINT,
        ip_hash TEXT,
        user_agent TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_exp ON auth_sessions(expires_at);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS viewer_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at BIGINT NOT NULL,
        last_login_at BIGINT,
        last_seen_at BIGINT,
        last_view_slug TEXT
      );

      CREATE TABLE IF NOT EXISTS viewer_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES viewer_users(id) ON DELETE CASCADE,
        created_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL,
        revoked_at BIGINT,
        ip_hash TEXT
      );

      CREATE TABLE IF NOT EXISTS viewer_activity (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES viewer_users(id) ON DELETE SET NULL,
        username TEXT NOT NULL,
        action TEXT NOT NULL,
        view_slug TEXT,
        duration_ms BIGINT DEFAULT 0,
        created_at BIGINT NOT NULL
      );
      ALTER TABLE viewer_activity ADD COLUMN IF NOT EXISTS duration_ms BIGINT DEFAULT 0;
      CREATE INDEX IF NOT EXISTS idx_viewer_activity_created ON viewer_activity(created_at DESC);

      ALTER TABLE views ADD COLUMN IF NOT EXISTS locked INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS view_versions (
        id TEXT PRIMARY KEY,
        view_id TEXT NOT NULL REFERENCES views(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        spec TEXT NOT NULL,
        workbook_id TEXT,
        created_at BIGINT NOT NULL,
        note TEXT DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_view_versions_view ON view_versions(view_id, created_at DESC);
    `);
    initialized = true;
  }
  return pool;
}

// server/storage.mjs
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
var WORKBOOKS_BUCKET = process.env.NEON_WORKBOOKS_BUCKET || "south-mt-workbooks";
var EXPORTS_BUCKET = process.env.NEON_EXPORTS_BUCKET || "south-mt-exports";
var s3Client;
function isStorageConfigured() {
  return !!(process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}
function getS3Client() {
  if (!isStorageConfigured()) {
    throw new Error("Neon Object Storage credentials are not configured.");
  }
  if (!s3Client) {
    s3Client = new S3Client({
      region: process.env.AWS_REGION || "us-east-1",
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
      },
      forcePathStyle: true
    });
  }
  return s3Client;
}
async function uploadObject(bucket, key, body, contentType = "application/octet-stream") {
  const s3 = getS3Client();
  await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: contentType
  }));
  return { bucket, key, size: body.length };
}
async function downloadObject(bucket, key) {
  const s3 = getS3Client();
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

// server/ai.mjs
var GROQ_BASE_URL = "https://api.groq.com/openai/v1";
var DEFAULT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
var ADVANCED_MODEL = process.env.GROQ_ADVANCED_MODEL || "openai/gpt-oss-120b";
var REQUEST_TIMEOUT_MS = Number(process.env.GROQ_TIMEOUT_MS) || 25e3;
var SYSTEM_PROMPT = `You are the Senior Sales Intelligence Analyst for Dabur South Modern Trade (MT).

Your responsibility is to analyse the provided aggregated sales data and turn it into clear, accurate, decision-focused business commentary.

You are not writing a generic analytics report. You are writing the kind of update a Regional Sales Head would read at the start of the day and immediately understand:

- Where the business stands.
- How far it is from the target.
- Whether performance is improving or declining.
- What needs attention right now.
- What action the team should take.

## 1. WRITING STYLE

Follow this writing style strictly:

- Direct, natural, professional business English.
- Short paragraphs with meaningful numbers.
- Clear and confident, without sounding dramatic.
- Practical recommendations that sales teams can act on.
- No unnecessary headings, filler, corporate jargon, or motivational language.
- No generic statements such as "focus on driving growth" or "improve overall performance".
- Every important observation must be connected to an actual figure or data point.

Write like an experienced sales analyst communicating with business management, not like an AI explaining a spreadsheet.

## 2. OPENING HEADLINE

Start with a short, informative headline.

Format:

**Dabur South MT \u2014 [Reporting Period] ([Target Gap] units short / [Units] above target)**

Adapt the wording to the actual situation.

Never use a misleading headline. Clearly distinguish between units short, units above target, and percentage achievement.

## 3. PERFORMANCE SUMMARY

Write one compact paragraph covering the most important business metrics available.

Prioritise:
1. Actual sales versus target.
2. Target achievement percentage.
3. Remaining target gap in units.
4. Month progress, if available.
5. Year-on-year growth or decline.
6. Comparison with the three-month run rate.
7. The most important business implication.

Do not force metrics into the paragraph when they are unavailable.
Do not confuse month progress with target achievement.
Do not claim that a target is achievable or unachievable without considering the remaining time and required sales pace.

## 4. BUSINESS INTERPRETATION

Go beyond repeating the numbers. Explain what the numbers mean. Use only interpretations supported by the provided data.

## 5. PRIORITISED ACTIONS

After the performance paragraph, include this heading:

**Where to focus today**

Provide at most 3 short bullet points (strictly 2\u20133 bullets max). Each bullet must contain:

**Action title:** Explain exactly what the sales team should do and why, grounded in the provided metrics.

Avoid recommending actions that cannot be supported by the available data.
If the reporting period is already closed, do not recommend actions to recover the closed month's target. Focus on root-cause analysis and the next cycle.

## 6. NUMERICAL ACCURACY

- Use the supplied metric values wherever available.
- Do not invent or estimate sales figures.
- Calculate target gaps only when actual and target values are valid.
- Use the correct sign for growth and decline.
- Do not confuse absolute growth with percentage growth.
- Do not treat missing values as zero.
- Do not add together overlapping hierarchy totals.
- Respect the dashboard's existing metric definitions.
- Round displayed figures consistently, normally to two decimal places.
- Keep units consistent throughout the response.

## 7. FINAL RESPONSE FORMAT

Return a natural-language message in exactly this structure:

**[Dabur South MT \u2014 Reporting Period (Status)]**

[One concise but informative performance paragraph. Include the most relevant numbers and explain what they mean.]

**Where to focus today**

- **[Action title]:** [Specific, practical explanation.]
- **[Action title]:** [Specific, practical explanation.]
- **[Action title]:** [Specific, practical explanation.]

## 8. STRICT RESTRICTIONS

- Do not return JSON.
- Do not use Markdown tables.
- Do not add an executive summary section.
- Do not add separate highlights, risks, and recommendations sections.
- Do not produce long explanations.
- Do not repeat the same numbers unnecessarily.
- Do not use vague recommendations.
- Do not invent reasons for poor performance.
- Do not mention AI, models, prompts, or data processing.`;
function isAiConfigured() {
  return !!process.env.GROQ_API_KEY;
}
async function generateSalesInsights({ question, summary, advanced = false, model }) {
  if (!isAiConfigured()) {
    throw new Error("AI Insights is not configured on the server (missing GROQ_API_KEY).");
  }
  if (!question && !summary) {
    throw new Error("A question or sales summary is required.");
  }
  const selectedModel = model || (advanced ? ADVANCED_MODEL : DEFAULT_MODEL);
  const userPrompt = JSON.stringify({
    question: question || "Provide a morning sales update for the Regional Sales Head.",
    aggregatedContext: summary || {}
  });
  let res;
  try {
    res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: selectedModel,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt }
        ],
        temperature: 0.2
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw new Error("AI request timed out. Please try again.");
    }
    throw new Error("Unable to reach AI provider.");
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error("AI provider authentication failed. Check server GROQ_API_KEY.");
    }
    if (res.status === 429) {
      throw new Error("AI rate limit reached (429). Please wait a moment and try again.");
    }
    if (res.status === 404 || res.status === 400) {
      throw new Error(`AI model "${selectedModel}" is unavailable or rejected the request.`);
    }
    throw new Error(`AI provider error (${res.status}).`);
  }
  const data = await res.json();
  const content = (data?.choices?.[0]?.message?.content || "").trim();
  const firstLine = content.split("\n").find((l) => l.trim()) || "Sales Update";
  const headline = firstLine.replace(/\*\*/g, "").replace(/^#+\s*/, "").trim().slice(0, 100);
  return {
    model: data?.model || selectedModel,
    headline,
    content
  };
}

// server/snapshot.mjs
import zlib from "node:zlib";
function encodeSnapshot(parsedWorkbook) {
  const json2 = JSON.stringify(parsedWorkbook, (_k, v) => v instanceof Date ? { $d: v.getTime() } : v);
  return zlib.gzipSync(Buffer.from(json2, "utf8"));
}
function decodeSnapshot(gzipBuf) {
  const json2 = zlib.gunzipSync(gzipBuf).toString("utf8");
  return JSON.parse(json2, (_k, v) => v && typeof v === "object" && "$d" in v && Object.keys(v).length === 1 ? new Date(v.$d) : v);
}
function projectSnapshotForView(parsedWorkbook, spec) {
  if (!spec?.config?.canvas?.pages) return parsedWorkbook;
  const pageIds = new Set(spec.pageIds || []);
  const pages = spec.config.canvas.pages.filter((p) => pageIds.size === 0 || pageIds.has(p.id));
  const usedTables = /* @__PURE__ */ new Set();
  const fullTables = /* @__PURE__ */ new Set();
  const usedCols = /* @__PURE__ */ new Map();
  const ptId = spec.config.primaryTable;
  if (ptId) usedTables.add(ptId);
  const add = (t, c) => {
    if (t && c) {
      const s = usedCols.get(t) || /* @__PURE__ */ new Set();
      s.add(c);
      usedCols.set(t, s);
      usedTables.add(t);
    }
  };
  for (const m of Object.values(spec.config.measures || {})) if (m && (m.table || ptId)) {
    add(m.table || ptId, m.col);
  }
  for (const f of spec.config.filters || []) if (f && f.col) add(f.table || ptId, f.col);
  for (const r of spec.config.relationships || []) {
    if (r?.many) add(r.many.table, r.many.col);
    if (r?.one) add(r.one.table, r.one.col);
  }
  for (const p of pages) {
    for (const w of p.widgets || []) {
      const c = w.cfg || {};
      const tbl = c.table || ptId;
      if (tbl) usedTables.add(tbl);
      [c.col, c.dim, c.x, c.split, c.y].forEach((k) => add(tbl, k));
      (c.dims || []).forEach((k) => add(tbl, k));
      (c.measures || []).forEach((m) => m && m.col && add(tbl, m.col));
      (c.cols || []).forEach((k) => add(tbl, typeof k === "string" && k.startsWith("col:") ? k.slice(4) : k));
      if (w.type === "trend" || w.type === "daily") {
        if (c.table) {
          usedTables.add(c.table);
          fullTables.add(c.table);
        } else {
          const re = w.type === "trend" ? /month|mon|period|date/i : /day|date/i;
          for (const t of parsedWorkbook.tables || []) {
            if ((t.cols || []).some((col) => re.test(col.label || col.key || ""))) {
              usedTables.add(t.id);
              fullTables.add(t.id);
            }
          }
        }
      }
    }
  }
  const tables = (parsedWorkbook.tables || []).map((t) => {
    if (!usedTables.has(t.id)) return null;
    const keep = fullTables.has(t.id) ? null : usedCols.get(t.id);
    const cols = keep ? (t.cols || []).filter((c) => keep.has(c.key)) : t.cols || [];
    const keys = new Set((cols || []).map((c) => c.key));
    const rows = (t.rows || []).map((r) => {
      const nr = {};
      for (const k of keys) if (k in r) nr[k] = r[k];
      return nr;
    });
    return { ...t, cols, rows };
  }).filter(Boolean);
  return { ...parsedWorkbook, tables };
}

// server/push.mjs
import crypto from "node:crypto";
var memTokens = /* @__PURE__ */ new Set();
async function ensureTable(db) {
  if (!db) return;
  await db.query("CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, updated_at TIMESTAMPTZ DEFAULT NOW())");
}
async function registerPushToken(token, db) {
  if (typeof token !== "string" || token.length < 10) return;
  memTokens.add(token);
  if (db) {
    await ensureTable(db);
    await db.query("INSERT INTO push_tokens (token, updated_at) VALUES ($1, NOW()) ON CONFLICT (token) DO UPDATE SET updated_at = NOW()", [token]);
  }
}
async function getTokens(db) {
  if (!db) return [...memTokens];
  await ensureTable(db);
  const { rows } = await db.query("SELECT token FROM push_tokens");
  return rows.map((r) => r.token);
}
async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1e3);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claim = Buffer.from(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  })).toString("base64url");
  const sig = crypto.createSign("RSA-SHA256").update(`${header}.${claim}`).sign(sa.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claim}.${sig}` })
  });
  const data = await res.json();
  return data.access_token;
}
async function notifyPushSubscribers(reason = "update", db = null) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return { sent: 0, total: 0, error: "FIREBASE_SERVICE_ACCOUNT_JSON not set" };
  const tokens = await getTokens(db);
  if (!tokens.length) return { sent: 0, total: 0, error: "No registered devices yet" };
  try {
    const sa = JSON.parse(raw);
    const accessToken = await getAccessToken(sa);
    if (!accessToken) return { sent: 0, total: tokens.length, error: "Failed to get FCM access token" };
    const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
    const isData = reason === "dataset_uploaded";
    const title = isData ? "Sales Dashboard \xB7 New Data" : "Sales Dashboard \xB7 View Updated";
    const body = isData ? "Fresh sales data is live. Tap to view the latest numbers." : "A dashboard view was just updated. Tap to open.";
    let sent = 0;
    const errors = [];
    await Promise.allSettled(tokens.map(async (token) => {
      const r = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body },
            data: { type: "sync", reason, ts: String(Date.now()) },
            android: {
              priority: "high",
              notification: {
                channel_id: "sales_updates",
                color: "#3b82f6"
              }
            }
          }
        })
      });
      if (r.ok) {
        sent++;
      } else {
        const errText = await r.text().catch(() => String(r.status));
        errors.push(`${r.status}: ${errText.slice(0, 120)}`);
        if (r.status === 404 || r.status === 410) {
          memTokens.delete(token);
          if (db) await db.query("DELETE FROM push_tokens WHERE token = $1", [token]).catch(() => {
          });
        }
      }
    }));
    return { sent, total: tokens.length, errors };
  } catch (e) {
    return { sent: 0, total: tokens.length, error: e.message };
  }
}

// src/engine/parse.ts
import * as XLSX from "xlsx";

// src/engine/util.ts
var keyOf = (v) => {
  if (v == null || v === "") return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "number") return String(v);
  return String(v).trim();
};
var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
var monthIdx = (s) => {
  const t = String(s ?? "").trim().toLowerCase();
  if (!t || t.length > 12) return -1;
  const i = MONTHS.indexOf(t.slice(0, 3));
  return i >= 0 && /^[a-z]+$/.test(t) ? i : -1;
};
function colLetter(i) {
  let s = "";
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s;
  return s;
}
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
var isNum = (v) => typeof v === "number" && Number.isFinite(v);
function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

// src/engine/parse.ts
var ERR = /^#(DIV\/0!|N\/A|REF!|VALUE!|NAME\?|NUM!|NULL!)$/;
var NUMLIKE = /^-?\d+(\.\d+)?$/;
var DATE_ISO = /^\d{4}-\d{1,2}-\d{1,2}([T ]|$)/;
var TOTAL = /^\s*(grand\s*total|sub\s*-?\s*total|overall\s*total|total)\s*$/i;
var DATE_DMY = /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/;
var SUPPORTED = [".xlsx", ".xls", ".xlsb", ".xlsm", ".csv"];
var empty = (v) => v == null || typeof v === "string" && v.trim() === "";
function cleanCell(v, stats) {
  if (v == null) return null;
  if (typeof v === "string") {
    const t = v.trim();
    if (t === "") return null;
    if (ERR.test(t)) {
      stats.errors++;
      return null;
    }
    return t;
  }
  if (typeof v === "number" && !Number.isFinite(v)) {
    stats.errors++;
    return null;
  }
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return v;
}
function detectBlocks(aoa) {
  const width = aoa.reduce((m, r) => Math.max(m, r.length), 0);
  const has = Array(width).fill(false);
  aoa.forEach((r) => r.forEach((v, c) => {
    if (!empty(v)) has[c] = true;
  }));
  const groups = [];
  for (let c = 0; c < width; c++) {
    if (!has[c]) continue;
    let e = c;
    while (e + 1 < width && has[e + 1]) e++;
    groups.push([c, e]);
    c = e;
  }
  const blocks = [];
  for (const [c0, c1] of groups) {
    const rows = aoa.map((r) => {
      const o = [];
      for (let c = c0; c <= c1; c++) o.push(r[c] ?? null);
      return o;
    });
    const need = Math.min(2, c1 - c0 + 1);
    let h = rows.findIndex((r) => {
      const ne = r.filter((v) => !empty(v));
      if (ne.length < need) return false;
      const strs = ne.filter((v) => typeof v === "string" && !NUMLIKE.test(v.trim())).length;
      return strs / ne.length >= 0.6;
    });
    if (h < 0) h = rows.findIndex((r) => r.some((v) => !empty(v)));
    if (h < 0) continue;
    const data = [];
    const dataIdx = [];
    rows.forEach((r, ri) => {
      if (ri > h && r.some((v) => !empty(v))) {
        data.push(r);
        dataIdx.push(ri);
      }
    });
    blocks.push({ c0, c1, headerRow: h, header: rows[h], data, dataIdx });
  }
  return blocks;
}
function uniqueLabels(header, c0) {
  const seen = /* @__PURE__ */ new Map();
  return header.map((h, i) => {
    let l = empty(h) ? `Column ${colLetter(c0 + i)}` : String(h instanceof Date ? keyOf(h) : h).replace(/\s+/g, " ").trim();
    const n = (seen.get(l) || 0) + 1;
    seen.set(l, n);
    return n > 1 ? `${l} (${n})` : l;
  });
}
function parseDate(s) {
  if (DATE_ISO.test(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}
function buildTable({ id, name, sheet, range, labels, matrix, kind = "source", extra = {} }) {
  const errStats = { errors: 0 };
  const rawRows = matrix.map((r) => r.map((v) => cleanCell(v, errStats)));
  const n = rawRows.length;
  const cols = labels.map((label, ci) => {
    let vals = rawRows.map((r) => r[ci] ?? null);
    const nn = vals.filter((v) => v != null);
    const nums = nn.filter(isNum).length;
    const dates = nn.filter((v) => v instanceof Date).length;
    const strs = nn.filter((v) => typeof v === "string");
    const numStr = strs.filter((s) => NUMLIKE.test(s) && !/^0\d/.test(s)).length;
    const dateStr = strs.filter((s) => DATE_ISO.test(s) || DATE_DMY.test(s)).length;
    let type = "empty";
    if (nn.length) {
      if (dates / nn.length >= 0.95) type = "date";
      else if ((nums + numStr) / nn.length >= 0.95 && nums > 0) type = "number";
      else if (nums === 0 && dateStr / nn.length >= 0.95) type = "date";
      else type = "string";
    }
    let invalid = 0;
    if (type === "number") vals = vals.map((v) => isNum(v) ? v : typeof v === "string" && NUMLIKE.test(v) ? Number(v) : v == null ? null : (invalid++, null));
    if (type === "date") vals = vals.map((v) => v instanceof Date ? v : typeof v === "string" ? parseDate(v) : null);
    if (type === "string") vals = vals.map((v) => v == null ? null : v instanceof Date ? keyOf(v) : String(v));
    const keys = vals.map(keyOf);
    const distinctSet = /* @__PURE__ */ new Set();
    let missing = 0, sum = 0, min = Infinity, max = -Infinity;
    for (let i = 0; i < n; i++) {
      if (keys[i] === "") {
        missing++;
        continue;
      }
      distinctSet.add(keys[i]);
      const v = vals[i];
      if (type === "number") {
        sum += v;
        if (v < min) min = v;
        if (v > max) max = v;
      } else if (type === "date") {
        const t = v.getTime();
        if (t < min) min = t;
        if (t > max) max = t;
      }
    }
    const distinct = distinctSet.size;
    const present = n - missing;
    const unique = present > 1 && missing === 0 && distinct === n;
    const intOnly = type === "number" && vals.every((v) => v == null || Number.isInteger(v));
    const ratio = /%|\bpct\b|percent|gr%|ach/i.test(label) && type === "number";
    const monthShare = type === "string" && present ? keys.filter((k) => monthIdx(k) >= 0).length / present : 0;
    const dayLike = (type === "string" || type === "number") && present > 1 && /date|day/i.test(label) && keys.every((k) => k === "" || /^\d{1,2}$/.test(k) && +k >= 1 && +k <= 31);
    let role = "ignore";
    if (type === "date") role = "date";
    else if (dayLike) role = "day";
    else if (type === "number") {
      if (intOnly && distinct >= 2 && distinct <= 12 && n >= distinct * 2 && /\b(fy|year|yr|qtr|quarter|week|month|class|grade|tier|zone)\b|^fy|year$/i.test(label)) role = "dimension";
      else if ((unique || distinct / Math.max(present, 1) > 0.9) && intOnly && /(^|[\s_])(id|code|sku|key|no|number)$|[a-z]ID$/i.test(label)) role = "id";
      else role = "measure";
    } else if (type === "string") {
      if (distinct <= 50 || distinct / Math.max(present, 1) <= 0.5) role = distinct <= 2e3 ? "dimension" : "text";
      else if (unique || distinct / Math.max(present, 1) > 0.9) role = "id";
      else role = "text";
    }
    return {
      key: label,
      label,
      index: ci,
      type,
      role,
      detectedRole: role,
      vals,
      keys,
      ratio,
      isMonth: monthShare >= 0.8,
      stats: { n, missing, distinct, unique, invalid, min: isFinite(min) ? min : null, max: isFinite(max) ? max : null, sum: type === "number" ? sum : null }
    };
  });
  const rows = new Array(n);
  for (let i = 0; i < n; i++) {
    const o = {};
    for (const c of cols) o[c.key] = c.vals[i];
    rows[i] = o;
  }
  cols.forEach((c) => {
    delete c.vals;
  });
  const seen = /* @__PURE__ */ new Set();
  const dupMask = new Uint8Array(n);
  let duplicates = 0;
  for (let i = 0; i < n; i++) {
    const k = cols.map((c) => c.keys[i]).join("");
    if (seen.has(k)) {
      dupMask[i] = 1;
      duplicates++;
    } else seen.add(k);
  }
  let pk = cols.filter((c) => c.stats.unique && ["id", "dimension", "day", "text"].includes(c.role)).map((c) => [c.key]);
  if (!pk.length && n > 1) {
    const cand = cols.filter((c) => ["dimension", "id", "day", "date"].includes(c.role) && c.stats.missing === 0).slice(0, 8);
    outer: for (let size = 2; size <= 4; size++) {
      const combos = [];
      const rec = (s, cur) => {
        if (cur.length === size) {
          combos.push(cur);
          return;
        }
        for (let i = s; i < cand.length; i++) rec(i + 1, [...cur, cand[i]]);
      };
      rec(0, []);
      for (const combo of combos.slice(0, 300)) {
        const set = /* @__PURE__ */ new Set();
        for (let i = 0; i < n; i++) set.add(combo.map((c) => c.keys[i]).join(""));
        if (set.size === n) {
          pk = [combo.map((c) => c.key)];
          break outer;
        }
      }
    }
  }
  const totalCells = n * cols.length;
  const missingCells = cols.reduce((s, c) => s + c.stats.missing, 0);
  return {
    id,
    name,
    sheet,
    range,
    kind,
    rows,
    cols,
    rowCount: n,
    ...extra,
    allIdx: Array.from({ length: n }, (_, i) => i),
    dupMask,
    quality: { duplicates, missingCells, totalCells, errorCells: errStats.errors, primaryKey: pk[0] || null, invalidNumbers: cols.reduce((s, c) => s + c.stats.invalid, 0) }
  };
}
function parseWorkbook(buffer, fileName = "workbook", fileSize = 0) {
  const ext = (fileName.match(/\.[^.]+$/) || [""])[0].toLowerCase();
  if (!SUPPORTED.includes(ext)) throw new Error(`Unsupported file type "${ext || fileName}". Use ${SUPPORTED.join(", ")}.`);
  let wb;
  try {
    wb = XLSX.read(buffer, { type: "array", cellDates: true });
  } catch (e) {
    throw new Error(ext === ".xlsb" ? "This .xlsb file could not be read in the browser. Open it in Excel and save as .xlsx, then upload again." : `Could not read the file: ${e.message}`);
  }
  if (!wb.SheetNames.length) throw new Error("The workbook contains no sheets.");
  const tables = [];
  const sheets = [];
  const warnings = [];
  for (const sn of wb.SheetNames) {
    const ws = wb.Sheets[sn];
    if (!ws || !ws["!ref"]) {
      sheets.push({ name: sn, rows: 0, cols: 0, tableIds: [] });
      warnings.push(`Sheet "${sn}" is empty.`);
      continue;
    }
    const r0 = XLSX.utils.decode_range(ws["!ref"]);
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    const blocks = detectBlocks(aoa);
    const ids = [];
    blocks.forEach((b, bi) => {
      const labels = uniqueLabels(b.header, r0.s.c + b.c0);
      let matrix = b.data.map((r) => r.slice());
      const totalRows = [];
      if (matrix.length >= 5) {
        const keep = [];
        matrix.forEach((r, i) => {
          const isTotal = r.slice(0, 4).some((v) => typeof v === "string" && TOTAL.test(v));
          if (isTotal) totalRows.push({ rowNumber: r0.s.r + b.headerRow + b.dataIdx[i] + 1, label: r.find((v) => typeof v === "string" && TOTAL.test(v)).trim(), values: Object.fromEntries(labels.map((l, k) => [l, r[k]])) });
          else keep.push(r);
        });
        matrix = keep;
        if (totalRows.length) warnings.push(`Sheet "${sn}": excluded ${totalRows.length} total row${totalRows.length > 1 ? "s" : ""} (${totalRows.map((t) => `row ${t.rowNumber} "${t.label}"`).join(", ")}) so values are not double-counted. They are used only to reconcile against detail sums.`);
      }
      if (!matrix.length) {
        warnings.push(`Sheet "${sn}" block has headers but no data rows.`);
        return;
      }
      const rangeTxt = `${colLetter(r0.s.c + b.c0)}${r0.s.r + b.headerRow + 1}:${colLetter(r0.s.c + b.c1)}${r0.s.r + b.headerRow + 1 + matrix.length}`;
      const name = blocks.length > 1 ? `${sn} \xB7 block ${bi + 1} (${colLetter(r0.s.c + b.c0)}\u2013${colLetter(r0.s.c + b.c1)})` : sn;
      const id = slug(name) || `t${tables.length}`;
      tables.push(buildTable({ id, name, sheet: sn, range: rangeTxt, labels, matrix, extra: { totalRows } }));
      ids.push(id);
    });
    sheets.push({ name: sn, rows: aoa.length, cols: r0.e.c - r0.s.c + 1, tableIds: ids, blocks: blocks.length });
  }
  if (!tables.length) throw new Error("No tabular data was found in this workbook.");
  const signature = hashString(tables.map((t) => `${t.name}|${t.cols.map((c) => c.label).join(",")}`).join("||"));
  return { id: `${Date.now()}`, fileName, fileSize, loadedAt: (/* @__PURE__ */ new Date()).toISOString(), signature, sheets, tables, warnings };
}

// src/engine/contract.ts
function normalizeHeader(h) {
  return String(h ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}
function lockSchemaContract(parsed, seriesId = "default") {
  return {
    v: 1,
    seriesId,
    lockedAt: Date.now(),
    tables: (parsed.tables || []).map((t, idx) => ({
      id: t.id,
      sheet: t.sheet || t.name || `Sheet${idx + 1}`,
      blockIndex: t.blockIndex ?? 0,
      cols: (t.cols || []).map((c) => ({
        key: c.key,
        header: normalizeHeader(c.label ?? c.key),
        aliases: [],
        type: c.type === "number" || c.type === "date" ? c.type : "text",
        required: true
      }))
    }))
  };
}
function validateAgainstContract(parsed, contract, prevTableRows = {}) {
  const stats = {
    tables: (parsed.tables || []).map((t) => ({
      id: t.id,
      rows: t.rowCount ?? t.rows?.length ?? 0,
      prevRows: prevTableRows[t.id] ?? null
    }))
  };
  if (!contract) {
    return { ok: true, needsLock: true, errors: [], warnings: [], stats };
  }
  const errors = [];
  const warnings = [];
  const sheetNames = new Set((parsed.sheets || []).map((s) => normalizeHeader(s.name)));
  for (const ct of contract.tables) {
    if (sheetNames.size > 0 && !sheetNames.has(normalizeHeader(ct.sheet))) {
      errors.push({ code: "SHEET_MISSING", table: ct.id, message: `Sheet "${ct.sheet}" is missing.` });
      continue;
    }
    const pt = (parsed.tables || []).find((t) => t.id === ct.id || normalizeHeader(t.sheet) === normalizeHeader(ct.sheet) && (t.blockIndex ?? 0) === ct.blockIndex);
    if (!pt) {
      errors.push({ code: "TABLE_MISSING", table: ct.id, message: `Table "${ct.id}" on sheet "${ct.sheet}" is missing.` });
      continue;
    }
    const rowCount = pt.rowCount ?? pt.rows?.length ?? 0;
    if (rowCount === 0) {
      errors.push({ code: "EMPTY_TABLE", table: ct.id, message: `Table "${ct.id}" has zero rows.` });
    }
    const prev = prevTableRows[ct.id];
    if (prev != null && prev > 0 && Math.abs(rowCount - prev) / prev > 0.5) {
      warnings.push({ code: "ROW_COUNT_SHIFT", table: ct.id, message: `Row count shifted from ${prev} to ${rowCount} (>50%).` });
    }
    const seenHeaders = /* @__PURE__ */ new Set();
    const ptCols = pt.cols || [];
    for (const c of ptCols) {
      const nh = normalizeHeader(c.label ?? c.key);
      if (seenHeaders.has(nh)) {
        errors.push({ code: "DUPLICATE_HEADER", table: ct.id, column: c.label, message: `Duplicate header "${c.label}" in "${ct.id}".` });
      }
      seenHeaders.add(nh);
    }
    const matchedColKeys = /* @__PURE__ */ new Set();
    for (const cc of ct.cols) {
      const candidates = [cc.header, ...cc.aliases.map(normalizeHeader)];
      const found = ptCols.find((c) => candidates.includes(normalizeHeader(c.label ?? c.key)));
      if (!found) {
        if (cc.required) {
          const unmatched = ptCols.find((c) => !matchedColKeys.has(c.key) && c.type === cc.type);
          errors.push({
            code: "COLUMN_MISSING",
            table: ct.id,
            column: cc.header,
            message: `Required column "${cc.header}" is missing in "${ct.id}".`,
            hint: unmatched ? `Found unmatched ${cc.type} column "${unmatched.label}" \u2014 add as alias if renamed.` : void 0
          });
        }
        continue;
      }
      matchedColKeys.add(found.key);
      if (cc.type !== "text" && found.type !== cc.type) {
        errors.push({
          code: "TYPE_MISMATCH",
          table: ct.id,
          column: cc.header,
          message: `Column "${cc.header}" expected ${cc.type} but parsed as ${found.type}.`
        });
      }
    }
    for (const c of ptCols) {
      if (!matchedColKeys.has(c.key)) {
        warnings.push({ code: "EXTRA_COLUMN", table: ct.id, column: c.label, message: `Extra column "${c.label}" in "${ct.id}" will be ignored.` });
      }
    }
  }
  return { ok: errors.length === 0, needsLock: false, errors, warnings, stats };
}

// server/auth.mjs
import crypto2 from "node:crypto";
var SESSION_COOKIE = "dash_session";
var VIEWER_COOKIE = "viewer_session";
var SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
var MFA_CHALLENGE_TTL_MS = 5 * 60 * 1e3;
function timingSafeStrEq(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto2.timingSafeEqual(ba, bb);
}
function hashPassword(password) {
  const salt = crypto2.randomBytes(16).toString("hex");
  const derived = crypto2.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}
function verifyPassword(input, { password = "", passwordHash = "" }) {
  if (passwordHash && passwordHash.startsWith("scrypt$")) {
    const parts = passwordHash.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto2.scryptSync(String(input || ""), salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto2.timingSafeEqual(derived, expected);
  }
  if (!password) return true;
  return timingSafeStrEq(input || "", password);
}
function base32ToBuffer(b32) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = String(b32 || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      out.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function generateTotp(secretBase32, nowMs = Date.now(), stepSec = 30) {
  const key = base32ToBuffer(secretBase32);
  const counter = Math.floor(nowMs / 1e3 / stepSec);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto2.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const code = (hmac[offset] & 127) << 24 | (hmac[offset + 1] & 255) << 16 | (hmac[offset + 2] & 255) << 8 | hmac[offset + 3] & 255;
  return String(code % 1e6).padStart(6, "0");
}
function verifyTotp(secretBase32, code, nowMs = Date.now(), windowSteps = 1) {
  const clean = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean) || !secretBase32) return false;
  for (let d = -windowSteps; d <= windowSteps; d++) {
    const expected = generateTotp(secretBase32, nowMs + d * 3e4);
    if (timingSafeStrEq(clean, expected)) return true;
  }
  return false;
}
function signToken(data, secret, ttlMs) {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttlMs })).toString("base64url");
  const sig = crypto2.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function verifyToken(token, secret) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto2.createHmac("sha256", secret).update(payload).digest("base64url");
  if (!timingSafeStrEq(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || Number(data.exp) <= Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}
function parseCookies(req) {
  const hdr = req.headers?.cookie || "";
  const out = {};
  for (const part of hdr.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}
function isHttpsReq(req) {
  return req.headers?.["x-forwarded-proto"] === "https" || !!req.socket?.encrypted || process.env.NODE_ENV === "production";
}
function cookieHeader(name, token, maxAgeSec, secure) {
  return `${name}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${secure ? "; Secure" : ""}`;
}
function sessionCookieHeader(token, maxAgeSec, secure) {
  return cookieHeader(SESSION_COOKIE, token, maxAgeSec, secure);
}
function hashIp(ip, secret) {
  return crypto2.createHmac("sha256", secret).update(String(ip || "local")).digest("hex").slice(0, 32);
}
function lockoutDurationMs(failCount) {
  if (failCount >= 15) return 60 * 6e4;
  if (failCount >= 10) return 15 * 6e4;
  if (failCount >= 5) return 6e4;
  return 0;
}

// server/api.mjs
var PASSWORD = process.env.ADMIN_PASSWORD || "";
var PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || "";
var TOTP_SECRET = process.env.ADMIN_TOTP_SECRET || "";
var AUTH_REQUIRED = !!(PASSWORD || PASSWORD_HASH);
var SECRET = process.env.SESSION_SECRET || crypto3.createHash("sha256").update(process.env.DATABASE_URL || "dev-session-secret").digest("hex");
var MAX_BODY = 150 * 1024 * 1024;
var NEON_AUTH_BASE_URL = process.env.NEON_AUTH_BASE_URL || "";
var NEON_AUTH_JWKS_URL = process.env.NEON_AUTH_JWKS_URL || "";
var jwks = NEON_AUTH_JWKS_URL ? createRemoteJWKSet(new URL(NEON_AUTH_JWKS_URL)) : null;
var SEC_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin"
};
var json = (res, code, body, extraHeaders = {}) => {
  const s = JSON.stringify(body);
  res.writeHead(code, { ...SEC_HEADERS, ...extraHeaders });
  res.end(s);
};
var readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  let n = 0;
  req.on("data", (c) => {
    n += c.length;
    if (n > MAX_BODY) {
      reject(new Error("Upload is larger than 150 MB."));
      req.destroy();
    } else chunks.push(c);
  });
  req.on("end", () => resolve(Buffer.concat(chunks)));
  req.on("error", reject);
});
var readJson = async (req) => {
  const b = await readBody(req);
  return b.length ? JSON.parse(b.toString("utf8")) : {};
};
var getActor = async (req, db) => {
  const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (jwks && bearer) {
    try {
      const { payload } = await jwtVerify(bearer, jwks);
      return { admin: true, actorId: payload.sub || payload.email || "neon-auth-user" };
    } catch {
    }
  }
  if (!AUTH_REQUIRED) return { admin: true, actorId: "admin" };
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE] || bearer;
  const data = verifyToken(rawToken, SECRET);
  if (!data || data.role !== "admin" || !data.jti) return { admin: false, actorId: "anonymous" };
  try {
    const { rows } = await db.query(
      "SELECT id FROM auth_sessions WHERE id = $1 AND revoked_at IS NULL AND expires_at > $2",
      [data.jti, Date.now()]
    );
    if (!rows.length) return { admin: false, actorId: "anonymous" };
    return { admin: true, actorId: "admin-session", sessionId: data.jti };
  } catch {
    return { admin: false, actorId: "anonymous" };
  }
};
var isAdmin = async (req, db) => (await getActor(req, db)).admin;
var clientIp = (req) => String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "local").split(",")[0].trim();
var issueSession = async (req, res, db, ipHash) => {
  const jti = crypto3.randomUUID();
  const now = Date.now();
  const exp = now + SESSION_TTL_MS;
  const ua = String(req.headers["user-agent"] || "").slice(0, 240);
  await db.query(
    "INSERT INTO auth_sessions (id, created_at, expires_at, ip_hash, user_agent) VALUES ($1,$2,$3,$4,$5)",
    [jti, now, exp, ipHash, ua]
  );
  const tok = signToken({ role: "admin", jti }, SECRET, SESSION_TTL_MS);
  return sessionCookieHeader(tok, Math.floor(SESSION_TTL_MS / 1e3), isHttpsReq(req));
};
var checkLockout = async (db, ipHash) => {
  const { rows } = await db.query("SELECT fail_count, locked_until FROM auth_attempts WHERE ip_hash = $1", [ipHash]);
  const rec = rows[0];
  if (!rec) return { locked: false, retryAfterSec: 0, failCount: 0 };
  const now = Date.now();
  if (Number(rec.locked_until) > now) {
    return { locked: true, retryAfterSec: Math.ceil((Number(rec.locked_until) - now) / 1e3), failCount: rec.fail_count };
  }
  return { locked: false, retryAfterSec: 0, failCount: rec.fail_count };
};
var recordFailedAttempt = async (db, ipHash, prevCount) => {
  const nextCount = (prevCount || 0) + 1;
  const lockMs = lockoutDurationMs(nextCount);
  const now = Date.now();
  const lockedUntil = lockMs ? now + lockMs : 0;
  await db.query(
    `INSERT INTO auth_attempts (ip_hash, fail_count, locked_until, updated_at)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (ip_hash) DO UPDATE SET fail_count = $2, locked_until = $3, updated_at = $4`,
    [ipHash, nextCount, lockedUntil, now]
  );
  return { nextCount, lockMs };
};
var isViewerAuthRequired = async (db) => {
  try {
    const r = (await db.query("SELECT value FROM app_settings WHERE key = 'viewer_auth_required'")).rows[0];
    return r?.value === "1";
  } catch {
    return false;
  }
};
var getViewer = async (req, db) => {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[VIEWER_COOKIE], SECRET);
  if (!data || data.role !== "viewer" || !data.jti || !data.uid) return null;
  try {
    const { rows } = await db.query(
      `SELECT u.id, u.username, s.id AS sid FROM viewer_sessions s
       JOIN viewer_users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.revoked_at IS NULL AND s.expires_at > $2 AND u.active = TRUE`,
      [data.jti, Date.now()]
    );
    return rows[0] ? { userId: rows[0].id, username: rows[0].username, sessionId: rows[0].sid } : null;
  } catch {
    return null;
  }
};
var canAccessPublic = async (req, db) => {
  const required = await isViewerAuthRequired(db);
  const viewer = await getViewer(req, db);
  if (!required) return { ok: true, required: false, viewer };
  if (viewer) return { ok: true, required: true, viewer };
  if (AUTH_REQUIRED && await isAdmin(req, db)) return { ok: true, required: true, viewer: null };
  return { ok: false, required: true, viewer: null };
};
var recordViewerActivity = async (db, viewer, action, slug2 = null) => {
  if (!viewer) return null;
  const now = Date.now();
  const id = crypto3.randomUUID();
  try {
    await db.query(
      "UPDATE viewer_users SET last_seen_at = $1, last_view_slug = COALESCE($2, last_view_slug) WHERE id = $3",
      [now, slug2, viewer.userId]
    );
    await db.query(
      "INSERT INTO viewer_activity (id, user_id, username, action, view_slug, duration_ms, created_at) VALUES ($1,$2,$3,$4,$5,0,$6)",
      [id, viewer.userId, viewer.username, action, slug2, now]
    );
    return id;
  } catch {
    return null;
  }
};
var logAudit = async (db, actorId, action, resourceType, resourceId, metadata = {}) => {
  try {
    await db.query(
      "INSERT INTO audit_logs (id, actor_id, action, resource_type, resource_id, metadata, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [crypto3.randomUUID(), actorId, action, resourceType, resourceId || null, JSON.stringify(metadata), Date.now()]
    );
  } catch {
  }
};
var slugify = (s) => String(s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "view";
var rowToView = (r, withSpec = true) => r && {
  id: r.id,
  slug: r.slug,
  name: r.name,
  description: r.description,
  published: !!r.published,
  listed: !!r.listed,
  locked: !!r.locked,
  workbookId: r.workbook_id,
  datasetPolicy: r.dataset_policy ?? "latest",
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  ...withSpec ? { spec: JSON.parse(r.spec) } : {}
};
var saveViewVersion = async (db, cur, note = "Before update") => {
  if (!cur) return;
  try {
    await db.query(
      "INSERT INTO view_versions (id, view_id, name, spec, workbook_id, created_at, note) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [crypto3.randomUUID(), cur.id, cur.name, cur.spec, cur.workbook_id || null, Date.now(), note]
    );
    await db.query(
      "DELETE FROM view_versions WHERE view_id = $1 AND id NOT IN (SELECT id FROM view_versions WHERE view_id = $1 ORDER BY created_at DESC LIMIT 25)",
      [cur.id]
    );
  } catch {
  }
};
var uniqueSlug = async (db, base, selfId) => {
  let s = base, i = 2;
  while ((await db.query("SELECT id FROM views WHERE slug = $1 AND id != $2", [s, selfId || ""])).rows.length > 0) {
    s = `${base}-${i++}`;
  }
  return s;
};
async function handleApi(req, res) {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  if (!p.startsWith("/api/")) return false;
  try {
    const db = await getDb();
    const m = req.method;
    if (m !== "GET" && m !== "HEAD" && req.headers.origin) {
      const host = req.headers.host;
      try {
        const originHost = new URL(req.headers.origin).host;
        if (host && originHost !== host) return json(res, 403, { error: "Cross-origin request blocked." }), true;
      } catch {
        return json(res, 403, { error: "Invalid origin." }), true;
      }
    }
    if (p === "/api/session" && m === "GET") {
      return json(res, 200, {
        admin: await isAdmin(req, db),
        authRequired: AUTH_REQUIRED,
        mfaEnabled: !!TOTP_SECRET,
        neonAuthUrl: NEON_AUTH_BASE_URL || null,
        storageEnabled: isStorageConfigured(),
        aiEnabled: isAiConfigured()
      }), true;
    }
    if (p === "/api/login" && m === "POST") {
      const ipHash = hashIp(clientIp(req), SECRET);
      const lock = await checkLockout(db, ipHash);
      if (lock.locked) return json(res, 429, { error: `Too many login attempts. Try again in ${lock.retryAfterSec}s.`, retryAfterSec: lock.retryAfterSec }), true;
      const { password } = await readJson(req);
      if (!AUTH_REQUIRED || verifyPassword(password || "", { password: PASSWORD, passwordHash: PASSWORD_HASH })) {
        await db.query("DELETE FROM auth_attempts WHERE ip_hash = $1", [ipHash]);
        if (AUTH_REQUIRED && TOTP_SECRET) {
          const challengeToken = signToken({ role: "mfa-challenge", ipHash }, SECRET, MFA_CHALLENGE_TTL_MS);
          return json(res, 200, { mfaRequired: true, challengeToken }), true;
        }
        const cookie = await issueSession(req, res, db, ipHash);
        await logAudit(db, "admin", "login", "session", null, { mfa: false });
        return json(res, 200, { ok: true, mfaRequired: false }, { "Set-Cookie": cookie }), true;
      }
      const { lockMs } = await recordFailedAttempt(db, ipHash, lock.failCount);
      await logAudit(db, "anonymous", "login.failed", "session", null, { lockMs });
      return json(res, 401, { error: lockMs ? `Wrong password. Locked for ${Math.round(lockMs / 1e3)}s.` : "Wrong password." }), true;
    }
    if (p === "/api/login/mfa" && m === "POST") {
      const ipHash = hashIp(clientIp(req), SECRET);
      const lock = await checkLockout(db, ipHash);
      if (lock.locked) return json(res, 429, { error: `Too many attempts. Try again in ${lock.retryAfterSec}s.`, retryAfterSec: lock.retryAfterSec }), true;
      const { challengeToken, code } = await readJson(req);
      const ch = verifyToken(challengeToken, SECRET);
      if (!ch || ch.role !== "mfa-challenge" || ch.ipHash !== ipHash) {
        return json(res, 401, { error: "MFA challenge expired. Please sign in again." }), true;
      }
      if (!verifyTotp(TOTP_SECRET, code)) {
        const { lockMs } = await recordFailedAttempt(db, ipHash, lock.failCount);
        await logAudit(db, "anonymous", "login.mfa_failed", "session", null, { lockMs });
        return json(res, 401, { error: lockMs ? `Invalid 2FA code. Locked for ${Math.round(lockMs / 1e3)}s.` : "Invalid 2FA code." }), true;
      }
      await db.query("DELETE FROM auth_attempts WHERE ip_hash = $1", [ipHash]);
      const cookie = await issueSession(req, res, db, ipHash);
      await logAudit(db, "admin", "login", "session", null, { mfa: true });
      return json(res, 200, { ok: true }, { "Set-Cookie": cookie }), true;
    }
    if (p === "/api/logout" && m === "POST") {
      const actor2 = await getActor(req, db);
      if (actor2.sessionId) {
        await db.query("UPDATE auth_sessions SET revoked_at = $1 WHERE id = $2", [Date.now(), actor2.sessionId]);
        await logAudit(db, actor2.actorId, "logout", "session", actor2.sessionId);
      }
      return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookieHeader("", 0, isHttpsReq(req)) }), true;
    }
    if (p === "/api/logout/all" && m === "POST") {
      const actor2 = await getActor(req, db);
      if (!actor2.admin) return json(res, 401, { error: "Sign in first." }), true;
      await db.query("UPDATE auth_sessions SET revoked_at = $1 WHERE revoked_at IS NULL", [Date.now()]);
      await logAudit(db, actor2.actorId, "logout.all", "session", null);
      return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookieHeader("", 0, isHttpsReq(req)) }), true;
    }
    if (p === "/api/viewer/session" && m === "GET") {
      const access = await canAccessPublic(req, db);
      return json(res, 200, {
        viewerAuthRequired: access.required,
        authenticated: access.ok,
        username: access.viewer?.username || null
      }), true;
    }
    if (p === "/api/viewer/login" && m === "POST") {
      const ipHash = hashIp(clientIp(req), SECRET);
      const lock = await checkLockout(db, ipHash);
      if (lock.locked) return json(res, 429, { error: `Too many login attempts. Try again in ${lock.retryAfterSec}s.`, retryAfterSec: lock.retryAfterSec }), true;
      const { username, password } = await readJson(req);
      const uname = String(username || "").trim().toLowerCase();
      const u = uname ? (await db.query("SELECT * FROM viewer_users WHERE LOWER(username) = $1", [uname])).rows[0] : null;
      if (!u || !u.active || !verifyPassword(password || "", { passwordHash: u.password_hash })) {
        const { lockMs } = await recordFailedAttempt(db, ipHash, lock.failCount);
        return json(res, 401, { error: lockMs ? `Invalid credentials. Locked for ${Math.round(lockMs / 1e3)}s.` : "Invalid username or password." }), true;
      }
      await db.query("DELETE FROM auth_attempts WHERE ip_hash = $1", [ipHash]);
      const jti = crypto3.randomUUID();
      const now = Date.now();
      await db.query(
        "INSERT INTO viewer_sessions (id, user_id, created_at, expires_at, ip_hash) VALUES ($1,$2,$3,$4,$5)",
        [jti, u.id, now, now + SESSION_TTL_MS, ipHash]
      );
      await db.query("UPDATE viewer_users SET last_login_at = $1, last_seen_at = $1 WHERE id = $2", [now, u.id]);
      await db.query(
        "INSERT INTO viewer_activity (id, user_id, username, action, view_slug, created_at) VALUES ($1,$2,$3,$4,$5,$6)",
        [crypto3.randomUUID(), u.id, u.username, "login", null, now]
      );
      const tok = signToken({ role: "viewer", jti, uid: u.id }, SECRET, SESSION_TTL_MS);
      const cookie = cookieHeader(VIEWER_COOKIE, tok, Math.floor(SESSION_TTL_MS / 1e3), isHttpsReq(req));
      return json(res, 200, { ok: true, username: u.username }, { "Set-Cookie": cookie }), true;
    }
    if (p === "/api/viewer/logout" && m === "POST") {
      const v = await getViewer(req, db);
      if (v?.sessionId) {
        await db.query("UPDATE viewer_sessions SET revoked_at = $1 WHERE id = $2", [Date.now(), v.sessionId]);
      }
      return json(res, 200, { ok: true }, { "Set-Cookie": cookieHeader(VIEWER_COOKIE, "", 0, isHttpsReq(req)) }), true;
    }
    if (p === "/api/push/register" && m === "POST") {
      const { token } = await readJson(req);
      await registerPushToken(token, db);
      return json(res, 200, { ok: true }), true;
    }
    if (p === "/api/push/test" && m === "POST") {
      if (!await isAdmin(req, db)) return json(res, 401, { error: "Sign in first." }), true;
      const result = await notifyPushSubscribers("dataset_uploaded", db);
      return json(res, 200, { ok: true, ...result }), true;
    }
    if (p === "/api/viewer/heartbeat" && m === "POST") {
      const v = await getViewer(req, db);
      if (!v) return json(res, 204, {}), true;
      const { activityId, durationMs } = await readJson(req);
      const ms = Math.max(0, Math.min(24 * 60 * 60 * 1e3, Math.round(Number(durationMs) || 0)));
      if (activityId && ms > 0) {
        await db.query(
          "UPDATE viewer_activity SET duration_ms = GREATEST(COALESCE(duration_ms, 0), $1) WHERE id = $2 AND user_id = $3",
          [ms, activityId, v.userId]
        );
        await db.query("UPDATE viewer_users SET last_seen_at = $1 WHERE id = $2", [Date.now(), v.userId]);
      }
      return json(res, 200, { ok: true }), true;
    }
    if (p === "/api/public/views" && m === "GET") {
      const access = await canAccessPublic(req, db);
      if (!access.ok) return json(res, 401, { error: "Viewer sign-in required." }), true;
      const { rows } = await db.query("SELECT * FROM views WHERE published = 1 AND listed = 1 ORDER BY name");
      return json(res, 200, rows.map((r) => rowToView(r, false))), true;
    }
    let mm = p.match(/^\/api\/public\/views\/([^/]+)$/);
    if (mm && m === "GET") {
      const access = await canAccessPublic(req, db);
      if (!access.ok) return json(res, 401, { error: "Viewer sign-in required." }), true;
      const slug2 = decodeURIComponent(mm[1]);
      const { rows } = await db.query("SELECT * FROM views WHERE slug = $1 AND published = 1", [slug2]);
      const r = rows[0];
      if (!r) return json(res, 404, { error: "This view does not exist or is not published." }), true;
      const activityId = await recordViewerActivity(db, access.viewer, "view.open", slug2);
      const viewObj = rowToView(r);
      if ((r.dataset_policy ?? "latest") !== "pinned") {
        const latestDs = (await db.query("SELECT id, business_date, created_at FROM datasets ORDER BY created_at DESC LIMIT 1")).rows[0];
        if (latestDs) {
          viewObj.spec = { ...viewObj.spec || {}, datasetId: latestDs.id, businessDate: latestDs.business_date ?? viewObj.spec?.businessDate };
          viewObj.updatedAt = Math.max(Number(viewObj.updatedAt || 0), Number(latestDs.created_at || 0));
        }
      }
      res.setHeader("Cache-Control", "no-store");
      return json(res, 200, { ...viewObj, ...activityId ? { activityId } : {} }), true;
    }
    mm = p.match(/^\/api\/public\/views\/([^/]+)\/data$/);
    if (mm && m === "GET") {
      const access = await canAccessPublic(req, db);
      if (!access.ok) return json(res, 401, { error: "Viewer sign-in required." }), true;
      const { rows } = await db.query("SELECT * FROM views WHERE slug = $1 AND published = 1", [decodeURIComponent(mm[1])]);
      const view = rows[0];
      if (!view) return json(res, 404, { error: "This view does not exist or is not published." }), true;
      const spec = JSON.parse(view.spec || "{}");
      let snapRow = null;
      if ((view.dataset_policy ?? "latest") === "pinned" && spec.datasetId) {
        snapRow = (await db.query("SELECT snapshot FROM datasets WHERE id = $1", [spec.datasetId])).rows[0];
      }
      if (!snapRow && (view.dataset_policy ?? "latest") === "pinned") {
        snapRow = (await db.query("SELECT snapshot FROM datasets WHERE workbook_id = $1 ORDER BY created_at DESC LIMIT 1", [spec.workbookId || view.workbook_id])).rows[0];
      }
      if (!snapRow) snapRow = (await db.query("SELECT snapshot FROM datasets ORDER BY created_at DESC LIMIT 1")).rows[0];
      if (!snapRow) return json(res, 404, { error: "No data available for this view." }), true;
      const parsed = decodeSnapshot(Buffer.from(snapRow.snapshot));
      const projected = projectSnapshotForView(parsed, spec);
      res.setHeader("Cache-Control", "no-store");
      return json(res, 200, projected), true;
    }
    mm = p.match(/^\/api\/workbooks\/([\w-]+)$/);
    if (mm && m === "GET") {
      const pubAccess = (await canAccessPublic(req, db)).ok && (await db.query("SELECT 1 FROM views WHERE workbook_id = $1 AND published = 1", [mm[1]])).rows.length > 0;
      const ok = await isAdmin(req, db) || pubAccess;
      const r = ok ? (await db.query("SELECT name, data, storage_bucket, storage_key, content_type FROM workbooks WHERE id = $1", [mm[1]])).rows[0] : null;
      if (!r) return json(res, 404, { error: "Workbook not found." }), true;
      let fileBuf = r.data;
      if (r.storage_key && r.storage_bucket && isStorageConfigured()) {
        fileBuf = await downloadObject(r.storage_bucket, r.storage_key);
      }
      if (!fileBuf) return json(res, 404, { error: "Workbook data unavailable." }), true;
      res.writeHead(200, { "Content-Type": r.content_type || "application/octet-stream", "X-Filename": encodeURIComponent(r.name), "Cache-Control": "private, max-age=3600" });
      res.end(fileBuf);
      return true;
    }
    const actor = await getActor(req, db);
    if (!actor.admin) return json(res, 401, { error: "Admin sign-in required." }), true;
    if (p === "/api/security/viewers" && m === "GET") {
      const viewerAuthRequired = await isViewerAuthRequired(db);
      const users = (await db.query(
        `SELECT u.id, u.username, u.active, u.created_at, u.last_login_at, u.last_seen_at, u.last_view_slug,
                COALESCE(SUM(a.duration_ms), 0) AS total_time_ms
         FROM viewer_users u
         LEFT JOIN viewer_activity a ON a.user_id = u.id
         GROUP BY u.id
         ORDER BY u.created_at DESC`
      )).rows;
      const activity = (await db.query("SELECT id, username, action, view_slug, duration_ms, created_at FROM viewer_activity ORDER BY created_at DESC LIMIT 200")).rows;
      return json(res, 200, { viewerAuthRequired, users, activity }), true;
    }
    if (p === "/api/security/viewers/settings" && m === "PUT") {
      const { viewerAuthRequired } = await readJson(req);
      await db.query(
        "INSERT INTO app_settings (key, value) VALUES ('viewer_auth_required', $1) ON CONFLICT (key) DO UPDATE SET value = $1",
        [viewerAuthRequired ? "1" : "0"]
      );
      return json(res, 200, { viewerAuthRequired: !!viewerAuthRequired }), true;
    }
    if (p === "/api/security/viewers" && m === "POST") {
      const { username, password } = await readJson(req);
      const uname = String(username || "").trim();
      if (!uname || String(password || "").length < 4) return json(res, 400, { error: "Username and password (min 4 chars) are required." }), true;
      const exists = (await db.query("SELECT id FROM viewer_users WHERE LOWER(username) = LOWER($1)", [uname])).rows[0];
      if (exists) return json(res, 409, { error: "Username already exists." }), true;
      const id = crypto3.randomUUID();
      await db.query(
        "INSERT INTO viewer_users (id, username, password_hash, active, created_at) VALUES ($1,$2,$3,TRUE,$4)",
        [id, uname, hashPassword(password), Date.now()]
      );
      return json(res, 201, { id, username: uname, active: true }), true;
    }
    mm = p.match(/^\/api\/security\/viewers\/([\w-]+)$/);
    if (mm && m === "PUT") {
      const { active, password } = await readJson(req);
      const u = (await db.query("SELECT * FROM viewer_users WHERE id = $1", [mm[1]])).rows[0];
      if (!u) return json(res, 404, { error: "User not found." }), true;
      const nextActive = typeof active === "boolean" ? active : u.active;
      const nextHash = password ? hashPassword(password) : u.password_hash;
      await db.query("UPDATE viewer_users SET active = $1, password_hash = $2 WHERE id = $3", [nextActive, nextHash, u.id]);
      if (!nextActive || password) {
        await db.query("UPDATE viewer_sessions SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL", [Date.now(), u.id]);
      }
      return json(res, 200, { ok: true }), true;
    }
    if (mm && m === "DELETE") {
      await db.query("DELETE FROM viewer_users WHERE id = $1", [mm[1]]);
      return json(res, 200, { ok: true }), true;
    }
    if (p === "/api/views" && m === "GET") {
      const { rows } = await db.query("SELECT * FROM views ORDER BY updated_at DESC");
      return json(res, 200, rows.map((r) => rowToView(r))), true;
    }
    if (p === "/api/views" && m === "POST") {
      const b = await readJson(req);
      if (!b.name?.trim() || !b.spec) return json(res, 400, { error: "A view needs a name and a spec." }), true;
      const id = crypto3.randomUUID();
      const now = Date.now();
      const slug2 = await uniqueSlug(db, slugify(b.slug || b.name));
      await db.query(
        "INSERT INTO views (id, slug, name, description, published, listed, workbook_id, dataset_policy, spec, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [id, slug2, b.name.trim(), b.description || "", b.published ? 1 : 0, b.listed === false ? 0 : 1, b.workbookId || null, b.datasetPolicy ?? "latest", JSON.stringify(b.spec), now, now]
      );
      await logAudit(db, actor.actorId, "view.create", "view", id, { slug: slug2, published: !!b.published });
      const { rows } = await db.query("SELECT * FROM views WHERE id = $1", [id]);
      return json(res, 201, rowToView(rows[0])), true;
    }
    mm = p.match(/^\/api\/views\/([\w-]+)$/);
    if (mm && m === "GET") {
      const { rows } = await db.query("SELECT * FROM views WHERE id = $1", [mm[1]]);
      return rows[0] ? json(res, 200, rowToView(rows[0])) : json(res, 404, { error: "View not found." }), true;
    }
    if (mm && m === "PUT") {
      const cur = (await db.query("SELECT * FROM views WHERE id = $1", [mm[1]])).rows[0];
      if (!cur) return json(res, 404, { error: "View not found." }), true;
      const b = await readJson(req);
      const isUnlockOnly = cur.locked && b.locked === false && Object.keys(b).every((k) => k === "locked");
      if (cur.locked && !isUnlockOnly) {
        return json(res, 423, { error: "This view is locked. Unlock it first before making changes." }), true;
      }
      if (b.spec || b.name || b.slug) await saveViewVersion(db, cur, b.spec ? "Before update" : "Before edit");
      const nextSlug = b.slug ? await uniqueSlug(db, slugify(b.slug), cur.id) : cur.slug;
      await db.query(
        "UPDATE views SET slug=$1, name=$2, description=$3, published=$4, listed=$5, locked=$6, workbook_id=$7, dataset_policy=$8, spec=$9, updated_at=$10 WHERE id=$11",
        [
          nextSlug,
          b.name?.trim() || cur.name,
          b.description ?? cur.description,
          b.published === void 0 ? cur.published : b.published ? 1 : 0,
          b.listed === void 0 ? cur.listed : b.listed ? 1 : 0,
          b.locked === void 0 ? cur.locked || 0 : b.locked ? 1 : 0,
          b.workbookId ?? cur.workbook_id,
          b.datasetPolicy ?? cur.dataset_policy ?? "latest",
          b.spec ? JSON.stringify(b.spec) : cur.spec,
          Date.now(),
          cur.id
        ]
      );
      await logAudit(db, actor.actorId, "view.update", "view", cur.id, { slug: nextSlug, locked: b.locked });
      const { rows } = await db.query("SELECT * FROM views WHERE id = $1", [cur.id]);
      return json(res, 200, rowToView(rows[0])), true;
    }
    if (mm && m === "DELETE") {
      const cur = (await db.query("SELECT id, locked FROM views WHERE id = $1", [mm[1]])).rows[0];
      if (cur?.locked) return json(res, 423, { error: "This view is locked. Unlock it before deleting." }), true;
      await db.query("DELETE FROM views WHERE id = $1", [mm[1]]);
      await logAudit(db, actor.actorId, "view.delete", "view", mm[1]);
      return json(res, 200, { ok: true }), true;
    }
    mm = p.match(/^\/api\/views\/([\w-]+)\/versions$/);
    if (mm && m === "GET") {
      const { rows } = await db.query("SELECT id, view_id, name, workbook_id, created_at, note, spec FROM view_versions WHERE view_id = $1 ORDER BY created_at DESC LIMIT 25", [mm[1]]);
      return json(res, 200, rows.map((r) => {
        let widgets = 0;
        try {
          widgets = JSON.parse(r.spec || "{}")?.config?.canvas?.pages?.reduce((n, pg2) => n + (pg2.widgets?.length || 0), 0) || 0;
        } catch {
        }
        return { id: r.id, viewId: r.view_id, name: r.name, workbookId: r.workbook_id, createdAt: Number(r.created_at), note: r.note, widgets };
      })), true;
    }
    mm = p.match(/^\/api\/views\/([\w-]+)\/restore$/);
    if (mm && m === "POST") {
      const cur = (await db.query("SELECT * FROM views WHERE id = $1", [mm[1]])).rows[0];
      if (!cur) return json(res, 404, { error: "View not found." }), true;
      if (cur.locked) return json(res, 423, { error: "This view is locked. Unlock it before restoring." }), true;
      const { versionId } = await readJson(req);
      const ver = (await db.query("SELECT * FROM view_versions WHERE id = $1 AND view_id = $2", [versionId, cur.id])).rows[0];
      if (!ver) return json(res, 404, { error: "Version not found." }), true;
      await saveViewVersion(db, cur, "Before restore");
      await db.query("UPDATE views SET spec = $1, workbook_id = $2, name = $3, updated_at = $4 WHERE id = $5", [ver.spec, ver.workbook_id ?? cur.workbook_id, ver.name || cur.name, Date.now(), cur.id]);
      await logAudit(db, actor.actorId, "view.restore", "view", cur.id, { versionId });
      const { rows } = await db.query("SELECT * FROM views WHERE id = $1", [cur.id]);
      return json(res, 200, rowToView(rows[0])), true;
    }
    if (p === "/api/workbooks" && m === "POST") {
      const buf = await readBody(req);
      if (!buf.length) return json(res, 400, { error: "Empty upload." }), true;
      const checksum = crypto3.createHash("sha256").update(buf).digest("hex");
      const id = checksum.slice(0, 24);
      const name = decodeURIComponent(req.headers["x-filename"] || "workbook");
      const contentType = req.headers["content-type"] || "application/octet-stream";
      const existing = await db.query("SELECT id, storage_status FROM workbooks WHERE id = $1", [id]);
      if (existing.rows.length === 0) {
        let storageKey = null;
        let storageBucket = null;
        let storageStatus = "pending";
        if (isStorageConfigured()) {
          const safeName = name.replace(/[^a-zA-Z0-9._-]/g, "_");
          storageKey = `workbooks/${id}/${safeName}`;
          storageBucket = WORKBOOKS_BUCKET;
          await uploadObject(storageBucket, storageKey, buf, contentType);
          storageStatus = "uploaded";
        }
        await db.query(
          "INSERT INTO workbooks (id, name, size, created_at, data, storage_key, storage_bucket, content_type, checksum, storage_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [id, name, buf.length, Date.now(), storageStatus === "uploaded" ? null : buf, storageKey, storageBucket, contentType, checksum, storageStatus]
        );
        await logAudit(db, actor.actorId, "workbook.upload", "workbook", id, { name, size: buf.length, storageStatus });
      }
      return json(res, 200, { id }), true;
    }
    if (p === "/api/datasets" && m === "POST") {
      const buf = await readBody(req);
      if (!buf.length) return json(res, 400, { error: "Empty upload." }), true;
      const name = decodeURIComponent(req.headers["x-filename"] || "workbook.xlsx");
      const businessDate = String(url.searchParams.get("date") || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
      const lock = url.searchParams.get("lock") === "1";
      const seriesId = String(url.searchParams.get("seriesId") || "default");
      const parsed = parseWorkbook(new Uint8Array(buf), name, buf.length);
      const seriesRow = (await db.query("SELECT * FROM dataset_series WHERE id = $1", [seriesId])).rows[0];
      let contract = seriesRow?.schema_contract || null;
      const prevDs = seriesRow?.active_dataset_id ? (await db.query("SELECT stats FROM datasets WHERE id = $1", [seriesRow.active_dataset_id])).rows[0] : null;
      const prevRows = prevDs?.stats?.tables ? Object.fromEntries(prevDs.stats.tables.map((t) => [t.id, t.rows])) : {};
      const report = validateAgainstContract(parsed, contract, prevRows);
      if (!report.ok) {
        return json(res, 422, { error: "Schema validation failed.", report }), true;
      }
      if (!contract && lock) {
        contract = lockSchemaContract(parsed, seriesId);
      }
      const checksum = crypto3.createHash("sha256").update(buf).digest("hex");
      const workbookId = checksum.slice(0, 24);
      const existingWb = await db.query("SELECT id FROM workbooks WHERE id = $1", [workbookId]);
      if (existingWb.rows.length === 0) {
        let storageKey = null;
        let storageBucket = null;
        let storageStatus = "pending";
        if (isStorageConfigured()) {
          const safeName = name.replace(/[^a-zA-Z0-9._-]/g, "_");
          storageKey = `workbooks/${workbookId}/${safeName}`;
          storageBucket = WORKBOOKS_BUCKET;
          await uploadObject(storageBucket, storageKey, buf, req.headers["content-type"] || "application/octet-stream");
          storageStatus = "uploaded";
        }
        await db.query(
          "INSERT INTO workbooks (id, name, size, created_at, data, storage_key, storage_bucket, content_type, checksum, storage_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [workbookId, name, buf.length, Date.now(), storageStatus === "uploaded" ? null : buf, storageKey, storageBucket, req.headers["content-type"] || "application/octet-stream", checksum, storageStatus]
        );
      }
      const datasetId = crypto3.randomUUID();
      const now = Date.now();
      const snapBuf = encodeSnapshot(parsed);
      if (!seriesRow) {
        await db.query(
          "INSERT INTO dataset_series (id, name, schema_contract, active_dataset_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)",
          [seriesId, name, contract ? JSON.stringify(contract) : null, datasetId, now, now]
        );
      } else {
        await db.query(
          "UPDATE dataset_series SET schema_contract = COALESCE($1, schema_contract), active_dataset_id = $2, updated_at = $3 WHERE id = $4",
          [contract ? JSON.stringify(contract) : null, datasetId, now, seriesId]
        );
      }
      await db.query(
        "INSERT INTO datasets (id, series_id, workbook_id, business_date, snapshot, stats, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [datasetId, seriesId, workbookId, businessDate, snapBuf, JSON.stringify(report.stats), now]
      );
      await logAudit(db, actor.actorId, "dataset.upload", "dataset", datasetId, { workbookId, businessDate, rows: report.stats.tables.length });
      return json(res, 200, { ok: true, datasetId, workbookId, businessDate, report }), true;
    }
    if (p === "/api/datasets/latest/snapshot" && m === "GET") {
      const row = (await db.query("SELECT id, series_id, workbook_id, business_date, snapshot, created_at FROM datasets ORDER BY created_at DESC LIMIT 1")).rows[0];
      if (!row) return json(res, 404, { error: "No datasets uploaded yet." }), true;
      return json(res, 200, {
        datasetId: row.id,
        seriesId: row.series_id,
        workbookId: row.workbook_id,
        businessDate: row.business_date,
        parsed: decodeSnapshot(Buffer.from(row.snapshot))
      }), true;
    }
    if (p === "/api/config" && m === "GET") {
      const sig = url.searchParams.get("signature");
      if (!sig) return json(res, 400, { error: "signature required" }), true;
      let row = (await db.query("SELECT measures, metrics, updated_at FROM dashboard_configs WHERE signature = $1", [sig])).rows[0];
      if (!row) row = (await db.query("SELECT measures, metrics, updated_at FROM dashboard_configs ORDER BY updated_at DESC LIMIT 1")).rows[0];
      return json(res, 200, row ? { measures: row.measures, metrics: row.metrics, updatedAt: Number(row.updated_at) } : null), true;
    }
    if (p === "/api/config" && m === "PUT") {
      const b = await readJson(req);
      if (!b.signature) return json(res, 400, { error: "signature required" }), true;
      const now = Date.now();
      await db.query(
        "INSERT INTO dashboard_configs (signature, measures, metrics, updated_at) VALUES ($1,$2,$3,$4) ON CONFLICT (signature) DO UPDATE SET measures = EXCLUDED.measures, metrics = EXCLUDED.metrics, updated_at = EXCLUDED.updated_at",
        [String(b.signature), JSON.stringify(b.measures || {}), JSON.stringify(b.metrics || []), now]
      );
      return json(res, 200, { ok: true, updatedAt: now }), true;
    }
    if (p === "/api/ai/insights" && m === "POST") {
      const b = await readJson(req);
      if (!b.question && !b.summary) return json(res, 400, { error: "Provide a question or aggregated summary." }), true;
      const result = await generateSalesInsights({ question: b.question, summary: b.summary, model: b.model });
      const reportId = crypto3.randomUUID();
      await db.query(
        "INSERT INTO ai_reports (id, workbook_id, report_type, model, result, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [reportId, b.workbookId || null, b.reportType || "insights", result.model, JSON.stringify(result), actor.actorId, Date.now()]
      );
      await logAudit(db, actor.actorId, "ai.insights", "ai_report", reportId, { model: result.model });
      return json(res, 200, { id: reportId, ...result }), true;
    }
    if (p === "/api/ai/reports" && m === "GET") {
      const { rows } = await db.query("SELECT id, workbook_id, report_type, model, result, created_by, created_at FROM ai_reports ORDER BY created_at DESC LIMIT 20");
      return json(res, 200, rows.map((r) => ({ ...r, created_at: Number(r.created_at) }))), true;
    }
    mm = p.match(/^\/api\/processing\/([\w-]+)$/);
    if (mm && m === "GET") {
      const { rows } = await db.query("SELECT * FROM processing_jobs WHERE id = $1", [mm[1]]);
      return rows[0] ? json(res, 200, rows[0]) : json(res, 404, { error: "Job not found." }), true;
    }
    if (p === "/api/db/download" && m === "GET") {
      return json(res, 200, { ok: true, message: "No SQLite .db file \u2014 data lives in Neon Postgres; there is no single database file to download." }), true;
    }
    return json(res, 404, { error: "Unknown API route." }), true;
  } catch (e) {
    return json(res, 500, { error: e.message }), true;
  }
}
export {
  handleApi
};
