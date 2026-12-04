export interface ContractCol {
  key: string;
  header: string;
  aliases: string[];
  type: 'number' | 'text' | 'date';
  required: boolean;
}

export interface ContractTable {
  id: string;
  sheet: string;
  blockIndex: number;
  cols: ContractCol[];
}

export interface SchemaContract {
  v: 1;
  seriesId: string;
  lockedAt: number;
  tables: ContractTable[];
}

export interface Issue {
  code: string;
  table?: string;
  column?: string;
  message: string;
  hint?: string;
}

export interface UploadReport {
  ok: boolean;
  needsLock: boolean;
  errors: Issue[];
  warnings: Issue[];
  stats: { tables: { id: string; rows: number; prevRows: number | null }[] };
}

export function normalizeHeader(h: unknown): string {
  return String(h ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function lockSchemaContract(parsed: { tables: any[] }, seriesId = 'default'): SchemaContract {
  return {
    v: 1,
    seriesId,
    lockedAt: Date.now(),
    tables: (parsed.tables || []).map((t, idx) => ({
      id: t.id,
      sheet: t.sheet || t.name || `Sheet${idx + 1}`,
      blockIndex: t.blockIndex ?? 0,
      cols: (t.cols || []).map((c: any) => ({
        key: c.key,
        header: normalizeHeader(c.label ?? c.key),
        aliases: [],
        type: c.type === 'number' || c.type === 'date' ? c.type : 'text',
        required: true,
      })),
    })),
  };
}

export function validateAgainstContract(
  parsed: { sheets?: any[]; tables: any[] },
  contract: SchemaContract | null,
  prevTableRows: Record<string, number> = {}
): UploadReport {
  const stats = {
    tables: (parsed.tables || []).map((t) => ({
      id: t.id,
      rows: t.rowCount ?? t.rows?.length ?? 0,
      prevRows: prevTableRows[t.id] ?? null,
    })),
  };

  if (!contract) {
    return { ok: true, needsLock: true, errors: [], warnings: [], stats };
  }

  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const sheetNames = new Set((parsed.sheets || []).map((s) => normalizeHeader(s.name)));

  for (const ct of contract.tables) {
    // V1: Sheet exists
    if (sheetNames.size > 0 && !sheetNames.has(normalizeHeader(ct.sheet))) {
      errors.push({ code: 'SHEET_MISSING', table: ct.id, message: `Sheet "${ct.sheet}" is missing.` });
      continue;
    }

    // V2: Table exists
    const pt = (parsed.tables || []).find((t) => t.id === ct.id || (normalizeHeader(t.sheet) === normalizeHeader(ct.sheet) && (t.blockIndex ?? 0) === ct.blockIndex));
    if (!pt) {
      errors.push({ code: 'TABLE_MISSING', table: ct.id, message: `Table "${ct.id}" on sheet "${ct.sheet}" is missing.` });
      continue;
    }

    // V8: Empty table
    const rowCount = pt.rowCount ?? pt.rows?.length ?? 0;
    if (rowCount === 0) {
      errors.push({ code: 'EMPTY_TABLE', table: ct.id, message: `Table "${ct.id}" has zero rows.` });
    }

    // V6: Row count shift > 50%
    const prev = prevTableRows[ct.id];
    if (prev != null && prev > 0 && Math.abs(rowCount - prev) / prev > 0.5) {
      warnings.push({ code: 'ROW_COUNT_SHIFT', table: ct.id, message: `Row count shifted from ${prev} to ${rowCount} (>50%).` });
    }

    // V7: Duplicate headers
    const seenHeaders = new Set<string>();
    const ptCols = pt.cols || [];
    for (const c of ptCols) {
      const nh = normalizeHeader(c.label ?? c.key);
      if (seenHeaders.has(nh)) {
        errors.push({ code: 'DUPLICATE_HEADER', table: ct.id, column: c.label, message: `Duplicate header "${c.label}" in "${ct.id}".` });
      }
      seenHeaders.add(nh);
    }

    // V3 & V4: Required columns & types
    const matchedColKeys = new Set<string>();
    for (const cc of ct.cols) {
      const candidates = [cc.header, ...cc.aliases.map(normalizeHeader)];
      const found = ptCols.find((c: any) => candidates.includes(normalizeHeader(c.label ?? c.key)));
      if (!found) {
        if (cc.required) {
          const unmatched = ptCols.find((c: any) => !matchedColKeys.has(c.key) && c.type === cc.type);
          errors.push({
            code: 'COLUMN_MISSING',
            table: ct.id,
            column: cc.header,
            message: `Required column "${cc.header}" is missing in "${ct.id}".`,
            hint: unmatched ? `Found unmatched ${cc.type} column "${unmatched.label}" — add as alias if renamed.` : undefined,
          });
        }
        continue;
      }
      matchedColKeys.add(found.key);
      if (cc.type !== 'text' && found.type !== cc.type) {
        errors.push({
          code: 'TYPE_MISMATCH',
          table: ct.id,
          column: cc.header,
          message: `Column "${cc.header}" expected ${cc.type} but parsed as ${found.type}.`,
        });
      }
    }

    // V5: Extra columns
    for (const c of ptCols) {
      if (!matchedColKeys.has(c.key)) {
        warnings.push({ code: 'EXTRA_COLUMN', table: ct.id, column: c.label, message: `Extra column "${c.label}" in "${ct.id}" will be ignored.` });
      }
    }
  }

  return { ok: errors.length === 0, needsLock: false, errors, warnings, stats };
}
