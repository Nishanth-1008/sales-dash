/* Landing page copy — South MT Sales Dashboard */
export const APP_URL = '/';

export const SITE_NAME = 'South MT Sales Dashboard';
export const SITE_TAGLINE = 'Modern Trade sales telemetry for South India';

export const NAV = [
  { label: 'Stack', href: '#the-stack' },
  { label: 'Story', href: '#the-story' },
  { label: 'Features', href: '#features' },
  { label: 'Dashboard', href: '#dashboard' },
] as const;

export const HERO = {
  kicker: 'South MT Intelligence Platform',
  title: 'Executive Sales & Channel Telemetry in Real Time',
  body:
    'Explore Modern Trade performance across South India with interactive KPI slices, saved workspace views, and AI-assisted performance briefs. Built for sales leaders who need CY MTD vs LY MTD clarity — without waiting on a report.',
  primary: 'Open Dashboard',
  secondary: 'View Performance Brief',
};

export const STACK_SECTION = {
  title: 'The Stack',
  subtitle: 'Every layer of the dashboard, composed.',
  intro:
    'The dashboard is assembled from discrete, interchangeable parts — data model, canvas, widgets, filters, and views. Hover a layer to see it highlighted; scroll to watch the stack assemble itself.',
  parts: [
    {
      name: 'Workbook',
      role: 'Ingestion layer',
      desc: 'Sheets, blocks, and headers parsed and validated against a frozen schema contract.',
    },
    {
      name: 'Model',
      role: 'Relationship engine',
      desc: 'Unpivoted tables, measures, and relationships built from the uploaded workbook.',
    },
    {
      name: 'Canvas',
      role: 'Layout grid',
      desc: '48×10 part-based grid with per-breakpoint derived positions and compileStyle theming.',
    },
    {
      name: 'Widgets',
      role: 'Visual primitives',
      desc: 'KPI, Matrix, Target Comparison, charts, and tables — each compiled from part styles.',
    },
    {
      name: 'Views',
      role: 'Saved state',
      desc: 'Pinned layouts with embedded specs, projected snapshots, and shareable public links.',
    },
  ],
};

export const STORY_SECTION = {
  title: 'The Story',
  subtitle: 'From raw workbook to insight, in one scroll.',
  zones: [
    {
      pose: 'intake',
      label: '1 · Intake',
      heading: 'Upload the workbook',
      body: 'Drop the monthly xlsb. Structure is validated against the frozen contract — sheets, blocks, headers, column order — only values and row counts change.',
    },
    {
      pose: 'model',
      label: '2 · Model',
      heading: 'Build the data model',
      body: 'Sheets unpivot into typed tables. Measures, relationships, and hierarchies resolve automatically — no manual mapping.',
    },
    {
      pose: 'canvas',
      label: '3 · Compose',
      heading: 'Design the canvas',
      body: 'Drag widgets onto the 48×10 grid. Part-based styles compile to CSS variables, with breakpoints for desktop, tablet, and phone.',
    },
    {
      pose: 'view',
      label: '4 · Publish',
      heading: 'Save and share a view',
      body: 'Pin a layout as a view with a slug. Viewers get a projected snapshot — only the tables and columns the view uses — never the raw workbook.',
    },
    {
      pose: 'insight',
      label: '5 · Insight',
      heading: 'AI-assisted briefs',
      body: 'Groq-powered performance briefs surface variance, pacing, and anomalies across regions and accounts.',
    },
  ],
};

export const FEATURES_SECTION = {
  title: 'Features',
  subtitle: 'Everything a Modern Trade sales desk needs.',
  items: [
    {
      title: 'KPI & Variance Tracking',
      body: 'CY MTD vs LY MTD achievement, run-rate pacing, and account-level contributions at a glance.',
    },
    {
      title: 'Saved Workspace Views',
      body: 'Switch curated layouts and filter presets across teams, or apply a saved view directly to the dashboard.',
    },
    {
      title: 'Data Quality & Explorer',
      body: 'Inspect raw ingestion snapshots, schema health, and row-level anomalies in the explorer.',
    },
    {
      title: 'AI Performance Briefs',
      body: 'AI-assisted summaries highlight what moved, why it moved, and what to act on next.',
    },
    {
      title: 'Public Viewer Links',
      body: 'Share read-only views with stakeholders via slugged, public links — no login required.',
    },
    {
      title: 'Offline-Ready Shell',
      body: 'PWA service worker precaches the app shell and runtime-caches projected snapshots.',
    },
  ],
};

export const DASHBOARD_SECTION = {
  title: 'Open the Dashboard',
  subtitle: 'Start exploring your Modern Trade data.',
  body:
    'The admin app lets you upload workbooks, design canvases, save views, and configure filters. Sign in with the admin password to lock editing behind authentication.',
  primary: 'Open Dashboard',
  primaryHint: 'Opens the admin app',
  secondary: 'View Performance Brief',
  secondaryHint: 'AI-powered insights',
};

export const FOOTER = {
  brand: 'South MT Sales Dashboard',
  tagline: 'Modern Trade sales telemetry for South India.',
  links: [
    { label: 'Features', href: '#features' },
    { label: 'Dashboard', href: '#dashboard' },
    { label: 'Privacy', href: '#' },
    { label: 'Terms', href: '#' },
  ],
  copyright: 'South MT Sales Dashboard · Internal Modern Trade tool',
};
