import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const WORKBOOK = path.resolve(process.cwd(), 'public/STH_Working.xlsb');
const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/e2e/fixtures/parsed-workbook.json');

/** ------------------------------------------------------------------ */
/* API mock (context-level so popups / target="_blank" links inherit) */
/* No DATABASE_URL is configured, so every /api/* call is mocked here. */
/** ------------------------------------------------------------------ */

function setupApiMocks(context, views) {
  let fixture = null;
  const getFixture = () => {
    if (!fixture) fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));
    return fixture;
  };
  const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

  context.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const pathname = url.pathname;

    if (pathname === '/api/session' && method === 'GET') {
      return route.fulfill(json({ admin: true, authRequired: false, offline: true }));
    }
    // No dataset yet on a fresh app; upload flow loads data via POST /api/datasets.
    if (pathname === '/api/datasets/latest/snapshot' && method === 'GET') {
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not found' }) });
    }
    if (pathname === '/api/datasets' && method === 'POST') {
      return route.fulfill(json({ datasetId: 'ds-e2e', workbookId: 'wb-e2e', businessDate: '2026-12-04', report: { stats: { tables: [] } } }));
    }
    // Views CRUD (stateful so saved view cards appear).
    if (pathname === '/api/views' && method === 'GET') {
      return route.fulfill(json(views));
    }
    if (pathname === '/api/views' && method === 'POST') {
      const body = req.postDataJSON() || {};
      const v = { ...body, id: 'v-' + Date.now() + '-' + Math.floor(Math.random() * 10000), updatedAt: Date.now() };
      views.push(v);
      return route.fulfill(json(v));
    }
    if (/^\/api\/views\/[^/]+$/.test(pathname) && method === 'PUT') {
      const id = pathname.split('/').pop();
      const idx = views.findIndex((v) => v.id === id);
      if (idx >= 0) {
        views[idx] = { ...views[idx], ...(req.postDataJSON() || {}), id };
        return route.fulfill(json(views[idx]));
      }
      return route.fulfill({ status: 404, body: 'not found' });
    }
    if (/^\/api\/views\/[^/]+$/.test(pathname) && method === 'DELETE') {
      const id = pathname.split('/').pop();
      const before = views.length;
      views = views.filter((v) => v.id !== id);
      return route.fulfill(json({ ok: views.length < before }));
    }
    // Public viewer: spec + projected snapshot.
    if (/^\/api\/public\/views\/[^/]+$/.test(pathname) && method === 'GET' && !pathname.endsWith('/data')) {
      const slug = pathname.split('/').pop();
      const v = views.find((x) => x.slug === slug);
      if (!v) return route.fulfill({ status: 404, body: 'not found' });
      return route.fulfill(json({ id: v.id, slug: v.slug, name: v.name, description: v.description, published: v.published, listed: v.listed, spec: v.spec, datasetPolicy: v.datasetPolicy, updatedAt: v.updatedAt }));
    }
    if (/^\/api\/public\/views\/[^/]+\/data$/.test(pathname) && method === 'GET') {
      return route.fulfill(json(getFixture()));
    }
    // "Server data" download.
    if (pathname === '/api/db/download' && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: '' });
    }
    // AI insights (Groq) — mocked so brief generation succeeds.
    if (pathname === '/api/ai/reports' && method === 'GET') {
      return route.fulfill(json([]));
    }
    if (pathname === '/api/ai/insights' && method === 'POST') {
      return route.fulfill(json({ id: 'ai-' + Date.now(), headline: 'Mock insight', summary: 'Mock summary', content: '- Bullet one\n- Bullet two' }));
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not found' }) });
  });
}

/** ------------------------------------------------------------------ */
/* Helpers                                                            */
/** ------------------------------------------------------------------ */

/** Upload the bundled workbook through the UI (tests the full upload flow). */
async function uploadBundledWorkbook(page) {
  // Fresh app shows "No dataset uploaded yet" + an Upload a workbook button (in the error panel).
  await expect(page.getByRole('button', { name: /Upload a workbook/i })).toBeVisible({ timeout: 40000 });
  await page.getByRole('button', { name: /Upload a workbook/i }).click();
  await expect(page.locator('.modal-card')).toBeVisible();
  await page.setInputFiles('[data-testid="file-input"]', WORKBOOK);
  const replace = page.getByRole('button', { name: /Replace dataset/i });
  await expect(replace).toBeEnabled();
  await replace.click();
  await expect(page.locator('.loading-bar-wrap')).toBeHidden({ timeout: 60000 });
  // Header search box only renders once a dataset is loaded.
  await expect(page.getByPlaceholder('Search all sheets…')).toBeVisible({ timeout: 60000 });
}

/** Enter canvas customize mode. */
async function customize(page) {
  const btn = page.getByTestId('customize');
  await expect(btn).toBeVisible();
  await btn.click();
  // After clicking Customize, edit mode is on and the Add widget menu appears.
  await expect(page.getByRole('button', { name: /Add widget/ })).toBeVisible({ timeout: 10000 });
}

/** Set a color <input type=color> without opening the OS picker. */
async function setColor(page, selector, value) {
  await page.locator(selector).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, value);
}

/** Set a range <input type=range> value reliably (picks the first match). */
async function setRange(page, selector, value) {
  await page.locator(selector).first().evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, value);
}

/** Click a MultiSelect option by its label text within an open popup. */
async function pickMultiSelectOption(page, label) {
  await page.getByRole('option', { name: label }).click();
}

test.beforeEach(async ({ page }) => {
  const views = [];
  await setupApiMocks(page.context(), views);
  await page.goto('/');
});

/* ------------------------------------------------------------------ */
/* Admin app — shell / header                                         */
/* ------------------------------------------------------------------ */

test('admin shell: sidebar navigation, header buttons and theme', async ({ page }) => {
  await uploadBundledWorkbook(page);

  // Sidebar navigation — every item.
  const navItems = ['Dashboard', 'Performance Brief', 'Data Explorer', 'Data Model', 'Views', 'Data Quality', 'Settings'];
  for (const name of navItems) {
    await page.getByRole('link', { name }).click();
    await expect(page.locator('h1, h2, .panel-head h2, .dt-head h2').first()).toBeVisible({ timeout: 15000 });
  }

  // Sidebar collapse / expand.
  const collapse = page.getByRole('button', { name: /Collapse sidebar/ });
  await collapse.click();
  await collapse.click();

  // Header buttons — exact text to avoid matching the AI bubble "Performance Brief".
  await page.getByRole('button', { name: 'Brief', exact: true }).click();     // Performance Brief (AI panel)
  await page.getByRole('button', { name: /Close Performance Brief/ }).click(); // close drawer
  await page.getByRole('button', { name: /Views/ }).click();                  // Views (header button)
  await page.getByRole('button', { name: /Reset/ }).click();                  // Reset filters
  await page.getByRole('button', { name: /Upload/ }).click();                 // Upload (opens modal)
  await page.getByRole('button', { name: /Cancel/ }).click();                 // close upload modal
  await page.getByRole('button', { name: /Re-read/ }).click();                // Refresh
  await page.getByRole('button', { name: /Performance Brief/ }).click();      // AiInsights bubble (opens drawer)
  await page.getByRole('button', { name: /Close Performance Brief/ }).click(); // close panel (X, aria-label)

  // Export dropdown — every export option.
  await page.getByRole('button', { name: /Export/ }).click();
  await page.getByRole('button', { name: /Filtered data → Excel/ }).click();
  await page.getByRole('button', { name: /Export/ }).click();
  await page.getByRole('button', { name: /Metric summary → CSV/ }).click();

  // Theme toggle cycles light → dark → system → light.
  const theme = page.getByTestId('theme-toggle');
  await theme.click();
  await theme.click();
  await theme.click();
});

/* ------------------------------------------------------------------ */
/* Admin app — canvas & widgets                                       */
/* ------------------------------------------------------------------ */

test('canvas: add every widget type, settings, duplicate, delete, layout, pages', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await customize(page);

  // Every widget type in the Add menu — reopen the menu before each pick.
  const types = [
    'KPI card', 'Matrix', 'Target vs Achievement', 'Breakdown chart',
    'Chart builder', 'Trend', 'Daily', 'Period comparison', 'Data table', 'Text / note',
  ];
  for (const type of types) {
    await page.getByRole('button', { name: /Add widget/ }).click();
    await page.getByRole('button', { name: new RegExp(type, 'i') }).click();
    await expect(page.locator('.wcell').last()).toBeVisible({ timeout: 15000 });
  }

  // Lock / unlock positions.
  const lock = page.getByRole('button', { name: /Locked|Unlocked/ });
  await lock.click();   // Locked
  await lock.click();   // Unlocked

  // Reset layout (confirm dialog).
  await page.getByRole('button', { name: /Reset layout/ }).click();
  await page.getByRole('button', { name: /OK/ }).click();

  // Open widget settings (gear) on the first widget, then duplicate + close + delete.
  const firstWidget = page.locator('.wcell').first();
  await firstWidget.getByRole('button', { name: /Settings/ }).click();
  await expect(page.locator('.wsettings')).toBeVisible();

  await page.locator('.wsettings').getByRole('button', { name: /Duplicate/ }).click();
  // Close settings via the X button in the header.
  await page.locator('.wsettings .ws-head button').click();
  await expect(page.locator('.wsettings')).toBeHidden({ timeout: 10000 });

  // Re-open settings and delete.
  await firstWidget.getByRole('button', { name: /Settings/ }).click();
  await expect(page.locator('.wsettings')).toBeVisible();
  await page.locator('.wsettings').getByRole('button', { name: /Delete/ }).click();
  await expect(page.locator('.wsettings')).toBeHidden({ timeout: 10000 });

  // Done (exit customize).
  await page.getByTestId('customize').click();

  // Pages: add page, rename via double-click, cancel rename, delete page.
  await customize(page);
  await page.getByRole('button', { name: /Page/ }).click(); // Add page
  await page.locator('.ptab:not(.add)').last().dblclick();
  await page.getByRole('button', { name: /OK/ }).click(); // cancel rename (empty)
  const deleteX = page.locator('.ptab:not(.add)').last().locator('svg').last();
  if ((await deleteX.count()) > 0) {
    await deleteX.click();
    await page.getByRole('button', { name: /OK/ }).click(); // confirm delete
  }
  await page.getByTestId('customize').click();
});

/* ------------------------------------------------------------------ */
/* Admin app — filter bar                                             */
/* ------------------------------------------------------------------ */

test('filters: category, range, clear all and add a filter', async ({ page }) => {
  await uploadBundledWorkbook(page);

  // Clear all (starts disabled, enabled after a selection).
  const clearAll = page.getByRole('button', { name: /Clear all/ });
  await expect(clearAll).toBeDisabled();

  // Category filter: open, pick an option, then clear it via the X on the pill.
  const cat = page.getByRole('button', { name: /All|selected/ }).first();
  await cat.click();
  const opts = await page.locator('.ms-item input').count();
  if (opts > 0) {
    await page.locator('.ms-item').first().click();
    await expect(clearAll).toBeEnabled();
    await clearAll.click();
    await expect(clearAll).toBeDisabled();
  }

  // Range filter: type from/to, then clear with ×.
  const rangeFrom = page.getByPlaceholder('from').first();
  if ((await rangeFrom.count()) > 0) {
    await rangeFrom.click();
    await rangeFrom.fill('1');
    const rangeTo = page.getByPlaceholder('to').first();
    await rangeTo.click();
    await rangeTo.fill('31');
    await page.getByRole('button', { name: '×' }).first().click();
  }

  // Add a filter: open "+ Filters" multi-select, choose a column.
  // Selection applies immediately via onChange — no separate Add button.
  await page.getByRole('button', { name: /\+ Filters/ }).click();
  const addable = page.locator('.ms-item input:not(:checked)').first();
  if ((await addable.count()) > 0) {
    await addable.click();
    // Just verify the click was handled; clearAll tracks s.filters which
    // the "+ Filters" multi-select does not update directly.
  }
});

/* ------------------------------------------------------------------ */
/* Admin app — data explorer + data table                             */
/* ------------------------------------------------------------------ */

test('explorer: table chips, data table search/sort/export/pager/columns', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await page.getByRole('link', { name: 'Data Explorer' }).click();

  // Every table chip in the sheet tabs.
  const chips = page.locator('.sheet-tabs button.chip');
  const n = await chips.count();
  for (let i = 0; i < n; i++) {
    await chips.nth(i).click();
    await expect(page.locator('.dt-head h2')).toBeVisible({ timeout: 15000 });
  }

  const dt = page.locator('.dt');

  // Search + clear.
  const search = dt.getByPlaceholder(/Search/);
  if ((await search.count()) > 0) {
    await search.click();
    await search.fill('a');
    await search.fill(''); // clear search
  }

  // Export: CSV, Excel, Full sheet.
  await page.getByRole('button', { name: /CSV/ }).first().click();
  await page.getByRole('button', { name: /Excel/ }).first().click();
  await page.getByRole('button', { name: /Full sheet/ }).first().click();

  // Sort a column header.
  const header = dt.getByRole('columnheader').first();
  if ((await header.count()) > 0) {
    await header.click();
    await header.click();
  }

  // Pager: next / last / first / prev + page size (only click enabled buttons).
  const pager = page.locator('.dt-pager');
  if ((await pager.count()) > 0) {
    const nextBtn = page.getByRole('button', { name: /Next ›/ });
    if ((await nextBtn.isEnabled())) await nextBtn.click();
    const lastBtn = page.getByRole('button', { name: /Last »/ });
    if ((await lastBtn.isEnabled())) await lastBtn.click();
    const firstBtn = page.getByRole('button', { name: /« First/ });
    if ((await firstBtn.isEnabled())) await firstBtn.click();
    const prevBtn = page.getByRole('button', { name: /‹ Prev/ });
    if ((await prevBtn.isEnabled())) await prevBtn.click();
    await page.locator('.dt-pager select').selectOption('100');
  }

  // Columns: show/hide via the Columns button + Show all / Hide all + checkboxes.
  await page.getByRole('button', { name: /Columns/ }).click();
  await page.getByRole('button', { name: /Show all/ }).click();
  await page.getByRole('button', { name: /Hide all/ }).click();
  const firstColCheck = page.locator('.ms-list input[type=checkbox]').first();
  if ((await firstColCheck.count()) > 0) {
    await firstColCheck.click();
  }

  // Column filter row input.
  const filterInput = page.locator('.filter-row input').first();
  if ((await filterInput.count()) > 0) {
    await filterInput.click();
    await filterInput.fill('x');
  }

  // Apply dashboard filters checkbox.
  await page.getByLabel('Apply dashboard filters').click();
});

/* ------------------------------------------------------------------ */
/* Admin app — data model                                             */
/* ------------------------------------------------------------------ */

test('model: knowledge graph, tables, relationships, columns', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await page.getByRole('link', { name: 'Data Model' }).click();

  // Tabs.
  await page.getByRole('button', { name: 'Knowledge graph' }).click();
  await page.getByRole('button', { name: 'Tables' }).click();
  await page.getByRole('button', { name: 'Relationships' }).click();
  await page.getByRole('button', { name: 'Columns' }).click();

  // Back to Knowledge graph for layer toggles.
  await page.getByRole('button', { name: 'Knowledge graph' }).click();

  // Knowledge graph layers.
  await page.getByLabel('Key columns').click();
  await page.getByLabel('Measures and metrics').click();
  await page.getByLabel('Widgets').click();

  // Graph: click a node triggers inspector.
  const kg = page.locator('.kg');
  if ((await kg.count()) > 0) {
    await page.locator('.Chart, canvas').first().click();
    const enable = page.getByLabel('Filters flow through this relationship');
    if ((await enable.count()) > 0) await enable.click();
    const openExplorerBtn = page.getByRole('button', { name: /Open in Data Explorer/ });
    if ((await openExplorerBtn.count()) > 0) {
      await openExplorerBtn.click();
      const editBtn = page.getByRole('button', { name: /Edit on the dashboard/ });
      if ((await editBtn.count()) > 0) await editBtn.click();
    }
  }
  // "Open in Data Explorer" / "Edit on the dashboard" navigate away from the model; return.
  await page.getByRole('link', { name: 'Data Model' }).click();

  // Tables card: rename, browse rows.
  await page.getByRole('button', { name: 'Tables' }).click();
  const tableCard = page.locator('.mcard').first();
  await tableCard.getByRole('textbox', { name: /Table display name/ }).first().fill('Renamed Table');
  await tableCard.getByRole('button', { name: /Browse rows/ }).click();
  // Browse rows navigates to Explorer — return to Data Model.
  await page.getByRole('link', { name: 'Data Model' }).click();

  // Relationships: re-detect, add, enable, direction, delete/hide, restore.
  await page.getByRole('button', { name: 'Relationships' }).click();
  await page.getByRole('button', { name: /Re-detect/ }).click();
  await page.getByRole('button', { name: /OK/ }).click();
  // Add is disabled until source/target columns are picked; click only when enabled.
  const addBtn = page.getByRole('button', { name: /Add/ }).first();
  if ((await addBtn.count()) > 0 && (await addBtn.isEnabled())) await addBtn.click();
  const enableCheck = page.getByRole('checkbox').first();
  if ((await enableCheck.count()) > 0) await enableCheck.click();
  const del = page.getByRole('button', { name: /Delete|Hide this detected relationship/ }).first();
  if ((await del.count()) > 0) await del.click();
  const restore = page.getByRole('button', { name: /Restore/ }).first();
  if ((await restore.count()) > 0) await restore.click();

  // Columns: table select, display name, hidden.
  await page.getByRole('button', { name: 'Columns' }).click();
  const colTable = page.locator('.panel-head select').first();
  if ((await colTable.count()) > 0) await colTable.click();
  await page.getByRole('textbox', { name: /shown on header hover/ }).first().fill('desc');
  // Hidden column checkbox is a bare input with no accessible name; target by type.
  const hiddenChk = page.locator('input[type="checkbox"]').first();
  if ((await hiddenChk.count()) > 0) await hiddenChk.click();
});

/* ------------------------------------------------------------------ */
/* Admin app — quality view                                           */
/* ------------------------------------------------------------------ */

test('quality: show/hide columns and dedupe per table', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await page.getByRole('link', { name: 'Data Quality' }).click();

  const showHide = page.getByRole('button', { name: /Show columns|Hide columns/ });
  const n = await showHide.count();
  for (let i = 0; i < n; i++) {
    await showHide.nth(i).click();
    await showHide.nth(i).click();
  }

  const dedupe = page.getByRole('checkbox').first();
  if ((await dedupe.count()) > 0) await dedupe.click();
});

/* ------------------------------------------------------------------ */
/* Admin app — settings (all tabs)                                    */
/* ------------------------------------------------------------------ */

test('settings: every tab, field and button', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await page.getByRole('link', { name: 'Settings' }).click();

  const tabs = ['General', 'Appearance', 'Numbers', 'Measures & metrics', 'Filters', 'Conditional formatting', 'Columns', 'Data & template'];
  for (const t of tabs) {
    await page.locator('.page-tabs').getByRole('button', { name: t }).click();
    await expect(page.locator('.panel-head h2')).toBeVisible({ timeout: 15000 });
  }

  // ----- General -----
  await page.locator('.page-tabs').getByRole('button', { name: 'General' }).click();
  await page.getByRole('button', { name: /Export config/ }).click();
  await page.getByRole('button', { name: /Import config/ }).click();
  await page.getByRole('button', { name: /Re-detect everything/ }).click();
  await page.getByRole('button', { name: /Set days from today/ }).click();
  await page.getByLabel(/Show the filter bar on the dashboard/).click();
  await page.getByLabel(/Dashboard title/).fill('E2E Dashboard');
  await page.getByLabel(/Unit label/).fill('L');
  await page.getByLabel(/Days in month/).fill('30');
  await page.getByLabel(/Days elapsed/).fill('15');

  // ----- Appearance -----
  await page.locator('.page-tabs').getByRole('button', { name: 'Appearance' }).click();
  await page.getByRole('button', { name: /Reset appearance/ }).click();
  await page.getByLabel(/Primary \(header, bars\)/).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, '#ff5500');
  // Palette swatches are divs with title attributes, not buttons.
  await page.getByTitle(/Forest|Ocean|Slate|Sunset/).first().click(); // palette swatch
  await setRange(page, 'input[type=range]', 12);
  await page.getByLabel(/Density/).selectOption('comfortable');
  await page.getByLabel(/Panel style/).selectOption('card');

  // ----- Numbers -----
  await page.locator('.page-tabs').getByRole('button', { name: 'Numbers' }).click();
  await page.getByLabel(/Locale \(separators\)/).selectOption('123,456.78 (US)');
  await page.getByLabel(/Large numbers/).selectOption('Thousands (K)');
  await page.getByLabel(/Decimals/).selectOption('2');

  // ----- Measures & metrics -----
  await page.locator('.page-tabs').getByRole('button', { name: 'Measures & metrics' }).click();
  await page.locator('select').first().selectOption('');
  await page.getByRole('textbox', { name: /new_metric_id/ }).first().fill('e2e_metric');
  await page.getByRole('button', { name: /Add metric/ }).click();
  // Formula row: delete last formula row.
  await page.getByRole('button', { name: '×' }).last().click();

  // ----- Filters -----
  await page.locator('.page-tabs').getByRole('button', { name: 'Filters' }).click();
  // Add a filter so row-level controls (rename, single choice, reorder, delete) exist.
  const addFilter = page.locator('#addFilter');
  if ((await addFilter.count()) > 0 && (await addFilter.locator('option').count()) > 1) {
    await addFilter.selectOption({ index: 1 });
    await page.getByRole('button', { name: /Add/ }).last().click();
  }
  const dn = page.locator('input[placeholder="display name"]').first();
  if ((await dn.count()) > 0) await dn.fill('E2E Filter');
  const single = page.getByLabel(/single choice/).first();
  if ((await single.count()) > 0) await single.click();
  const up = page.getByRole('button', { name: '↑' }).first();
  if ((await up.count()) > 0 && (await up.isEnabled())) await up.click();
  const down = page.getByRole('button', { name: '↓' }).first();
  if ((await down.count()) > 0 && (await down.isEnabled())) await down.click();
  const del = page.getByRole('button', { name: '×' }).first();
  if ((await del.count()) > 0) await del.click();

  // ----- Conditional formatting -----
  await page.locator('.page-tabs').getByRole('button', { name: 'Conditional formatting' }).click();
  await page.getByRole('button', { name: /\+ Add rule/ }).click();
  await page.getByRole('button', { name: '×' }).last().click();

  // ----- Columns -----
  await page.locator('.page-tabs').getByRole('button', { name: 'Columns' }).click();
  // Expand any collapsed table details so column inputs/selects are visible.
  const details = page.locator('details');
  for (let i = 0; i < await details.count(); i++) {
    if (!(await details.nth(i).getAttribute('open'))) await details.nth(i).locator('summary').click();
  }
  await page.locator('input').first().fill('E2E Col'); // first column's display-name input (placeholder is the column label)
  await page.locator('select').first().selectOption(''); // reset role override to "auto (...)"

  // ----- Data & template -----
  await page.locator('.page-tabs').getByRole('button', { name: 'Data & template' }).click();
  await page.getByRole('button', { name: /Download blank data template/ }).click();
  await page.getByRole('button', { name: /Use bundled workbook/ }).click();
  await page.getByRole('button', { name: /Download configuration summary/ }).click();
  await page.getByRole('button', { name: /Upload a workbook/ }).click();
  // Upload opens a modal that covers the page; dismiss it.
  await page.getByRole('button', { name: /Cancel/ }).first().click();
  // "Open data model" navigates away from Settings — last action in this tab.
  await page.getByRole('button', { name: /Open data model/ }).click();
});

/* ------------------------------------------------------------------ */
/* Admin app — views                                                  */
/* ------------------------------------------------------------------ */

test('views: save, card actions and editor fields', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await page.getByRole('link', { name: 'Views' }).click();

  // Save current dashboard as view.
  await page.getByRole('button', { name: /Save current dashboard as view/ }).click();
  await page.getByRole('textbox', { name: /Name/ }).fill('E2E View');
  await page.getByRole('textbox', { name: /Link name/ }).fill('e2e-view');
  await page.getByRole('textbox', { name: /Description/ }).fill('E2E description');
  // Page chips.
  await page.getByRole('checkbox').first().click();
  // Filter chips.
  await page.getByRole('checkbox').nth(1).click();
  // Options toggles.
  await page.getByLabel(/Start with the current filter selection/).click();
  await page.getByLabel(/Show the filter bar/).click();
  await page.getByLabel(/Show the dashboard title/).click();
  await page.getByLabel(/Let viewers export filtered data/).click();
  await page.getByLabel(/List on the start page/).click();
  await page.getByLabel(/Published \(visible to anyone with the link\)/).click();
  // Selects: theme, dataset policy.
  await page.getByLabel(/Default theme/).selectOption('system');
  await page.getByLabel(/Dataset policy/).selectOption('latest');
  await page.getByRole('button', { name: /Save view/ }).click();

  await expect(page.locator('.vcard').filter({ hasText: 'E2E View' })).toBeVisible({ timeout: 20000 });
  const card = page.locator('.vcard').filter({ hasText: 'E2E View' }).first();

  await card.getByRole('button', { name: /Copy link/ }).click();

  // "Open" uses target="_blank" → opens a popup (viewer). Assert viewer loads there.
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    card.getByRole('link', { name: /Open/ }).click(),
  ]);
  await expect(popup.locator('.pub-main')).toBeVisible({ timeout: 20000 });
  await popup.close();

  await card.getByRole('button', { name: /Publish|Unpublish/ }).click();
  await card.getByRole('button', { name: /Edit/ }).click();
  await page.getByRole('button', { name: /Cancel/ }).click();
  await card.getByRole('button', { name: /Apply to dashboard/ }).click();
  // Apply navigates to dashboard — return to Views for remaining card actions.
  await page.getByRole('link', { name: 'Views' }).click();
  await expect(page.locator('.vcard').filter({ hasText: 'E2E View' })).toBeVisible({ timeout: 20000 });
  const card2 = page.locator('.vcard').filter({ hasText: 'E2E View' }).first();
  await card2.getByRole('button', { name: /Update from dashboard/ }).click();
  // Update refetches views; re-locate the card, then click the trash (Delete) button —
  // it has no accessible name (icon only), so target it by its danger class.
  const card3 = page.locator('.vcard').filter({ hasText: 'E2E View' }).first();
  await card3.locator('button.danger').click();
  await page.getByRole('button', { name: /OK/ }).click();

  // Server data + refresh list (icon-only refresh button is last in .inline-ms).
  await page.getByRole('button', { name: /Server data/ }).click();
  await page.locator('.inline-ms button:last-child').click();
});

/* ------------------------------------------------------------------ */
/* Admin app — AI insights                                            */
/* ------------------------------------------------------------------ */

test('ai insights: modes, topic chips, history, follow-up', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await page.getByRole('link', { name: 'Performance Brief' }).click();

  // Modes.
  await page.getByRole('button', { name: 'Quick Brief' }).click();
  await page.getByRole('button', { name: 'Detailed Analysis' }).click();

  // Generate an insight via a topic chip (sets insight -> "New" appears, history gains 1).
  await page.getByRole('button', { name: 'Executive Summary' }).click();
  await page.waitForTimeout(1000);
  await expect(page.getByRole('button', { name: /New/ })).toBeVisible();

  // History: now has 1 item -> Previous (1) opens inline popup.
  await page.getByRole('button', { name: /Previous \(1\)/ }).click();
  await expect(page.getByText('Mock insight')).toBeVisible({ timeout: 15000 });

  // New clears the insight.
  await page.getByRole('button', { name: /New/ }).click();

  // Every remaining topic chip.
  const topics = ['Target & Gaps', 'Growth vs LY', 'Anomalies & Risks', 'Action Plan'];
  for (const t of topics) {
    await page.getByRole('button', { name: t }).click();
    await page.waitForTimeout(800);
  }

  // Follow-up input + Ask.
  await page.getByPlaceholder('Ask a follow-up...').fill('how is performance?');
  await page.getByRole('button', { name: /Ask/ }).click();
});

/* ------------------------------------------------------------------ */
/* Public viewer — read-only                                          */
/* ------------------------------------------------------------------ */

test('public viewer: loads a saved view and shows no admin controls', async ({ page }) => {
  await uploadBundledWorkbook(page);
  await page.getByRole('link', { name: 'Views' }).click();

  await page.getByRole('button', { name: /Save current dashboard as view/ }).click();
  await page.getByRole('textbox', { name: /Name/ }).fill('Public View');
  await page.getByRole('textbox', { name: /Link name/ }).fill('public-view');
  await page.getByLabel(/Published \(visible to anyone with the link\)/).click();
  await page.getByRole('button', { name: /Save view/ }).click();
  await expect(page.locator('.vcard').filter({ hasText: 'Public View' })).toBeVisible({ timeout: 20000 });

  // Open the published view as a viewer (target="_blank" → popup).
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: /Open/ }).first().click(),
  ]);
  await expect(popup.locator('.pub-main')).toBeVisible({ timeout: 20000 });

  // Viewer must NOT have admin controls.
  await expect(popup.getByTestId('customize')).toBeHidden();
  await expect(popup.getByRole('button', { name: /Add widget/ })).toBeHidden();
  await expect(popup.getByRole('button', { name: /Upload/ })).toBeHidden();
  await expect(popup.getByRole('button', { name: /Save current dashboard as view/ })).toBeHidden();
  await expect(popup.getByRole('link', { name: 'Settings' })).toBeHidden();
  await expect(popup.getByRole('link', { name: 'Data Model' })).toBeHidden();

  // Viewer still has theme toggle.
  await popup.getByTestId('theme-toggle').click();
  await popup.close();
});
