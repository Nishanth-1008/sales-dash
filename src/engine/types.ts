/** Core TypeScript types for the South MT sales dashboard spec v2. */

/*──────────────────────────── Schema contract ─────────────────────────*/

export interface SchemaContract {
  v: 1;
  seriesId: string;
  lockedAt: number;
  tables: ContractTable[];
}

export interface ContractTable {
  id: string;
  sheet: string;
  blockIndex: number;
  cols: ContractCol[];
}

export interface ContractCol {
  key: string;
  header: string;
  aliases: string[];
  type: 'number' | 'text' | 'date';
  required?: boolean;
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

/*──────────────────────────── Snapshot ────────────────────────────────*/

export interface ParsedWorkbook {
  id: string;
  fileName: string;
  fileSize: number;
  loadedAt: string;
  signature: string;
  sheets: any[];
  tables: any[];
  warnings: string[];
  relationships: any[];
}

/*──────────────────────────── DashboardConfig v2 ──────────────────────*/

export interface CanvasV2 {
  v: 2;
  cols: 48;
  rowHeight: 10;
  margin: 10;
  activePage: string;
  locked: boolean;
  pages: PageV2[];
}

export interface PageV2 {
  id: string;
  name: string;
  widgets: WidgetV2[];
  breakpoints?: {
    tablet?: Record<string, Pos>;
    phone?: Record<string, Pos>;
  };
  compact?: 'vertical' | 'none';
  fill?: Fill;
}

export interface Pos {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WidgetV2 {
  v: 2;
  id: string;
  type: string;
  title?: string;
  cfg: Record<string, unknown>;
  pos: Pos;
  style: WidgetStyle;
  rules: Rule[];
}

export type Fill =
  | { kind: 'solid'; color: ColorRef }
  | { kind: 'gradient'; angle: number; stops: { at: number; color: ColorRef }[] };

export type ColorRef = string; // '#rrggbb' | 'rgba(...)' | 'token:<name>'

export interface Edge {
  width: number;
  color: ColorRef;
  style: 'solid' | 'dashed' | 'dotted';
}

export interface PartStyle {
  font?: 'ui' | 'serif' | 'mono';
  size?: number;
  weight?: 400 | 500 | 600 | 700 | 800;
  italic?: boolean;
  underline?: boolean;
  letterSpacing?: number;
  lineHeight?: number;
  color?: ColorRef;
  opacity?: number;
  align?: 'left' | 'center' | 'right';
  fill?: Fill;
  border?: { top?: Edge; right?: Edge; bottom?: Edge; left?: Edge };
  radius?: number | [number, number, number, number];
  shadow?: 'none' | 'xs' | 'sm' | 'md' | 'lg';
  padding?: number | [number, number, number, number];
  hidden?: boolean;
}

export interface WidgetStyle {
  shell: 'card' | 'flat' | 'outline' | 'glass' | 'bare';
  parts: Record<string, PartStyle>;
}

export interface Rule {
  id: string;
  target: 'value' | 'delta' | 'row' | 'cell' | 'point';
  column?: string;
  when: {
    op: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq' | 'between' | 'contains' | 'empty';
    value?: number | string;
    value2?: number;
  };
  then: {
    color?: ColorRef;
    fill?: ColorRef;
    bold?: boolean;
    icon?: 'up' | 'down' | 'flat' | 'warn' | 'ok' | 'alert';
    dataBar?: { color: ColorRef };
  };
}

export interface ThemeConfig {
  [key: string]: any;
}

/*──────────────────────────── DashboardConfig ─────────────────────────*/

export interface DashboardConfig {
  version: number;
  schemaVersion?: number;
  signature: string;
  title: string;
  primaryTable: string;
  measures: Record<string, any>;
  params: Record<string, any>;
  metrics: any[];
  relationships: any[];
  filters: any[];
  canvas: CanvasV2;
  theme: ThemeConfig;
  format: any;
  rules: Rule[];
  filterBar: any;
  columnLabels: Record<string, string>;
  unit: string;
  dedupe: Record<string, boolean>;
  roleOverrides: Record<string, string>;
  stylePresets?: { id: string; name: string; style: WidgetStyle }[];
  calcColumns?: any[];
  valueAliases?: any[];
  hierarchies?: any[];
}
