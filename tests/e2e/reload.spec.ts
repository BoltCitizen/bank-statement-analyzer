import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { barAction, categoryDialog, choosePeriod, deviceLine, mark, openWith, picker, storeFiles, syntheticCsv } from './helpers';

/**
 * Vincent, 2026-12-26: "zwei Instanzen aufmachen und in einer etwas ändern und in der anderen Refresh machen und im
 * selben Bildschirm bleiben". The last test runs the real build with a real folder (the browser's private one) in two
 * windows; the others use the test build's memory store.
 */
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name });
const csv = { name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(20) };

async function categorizeFirst(page: Page, category: string, row = 0) {
  await mark(page.getByTestId('tx').nth(row).getByRole('button').first());
  await (await barAction(page, 'Manuell')).click();
  await picker(page).getByLabel('Suche').fill(category);
  await picker(page).getByRole('button', { name: /^Neue Kategorie/ }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx').nth(row)).toContainText(category);
}

/** A data folder that is the same again after a reload (the memory store starts from its seed). */
async function openData(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles(csv);
  await categorizeFirst(page, 'Urlaub');
  const files = await storeFiles(page);
  await page.addInitScript((f) => void ((window as unknown as Record<string, unknown>).__BSA_SEED__ = f), files);
  await page.reload();
  await expect(page.getByTestId('tx').first()).toContainText('Urlaub');
}

test('a reload stays on the same view, its sub-pages too, and back still leads where it did', async ({ page }) => {
  await openData(page);
  for (const name of ['Kategorisieren', 'Regeln', 'Diagramme', 'Auswertung']) {
    await nav(page, name).click();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Auswertung' })).toBeVisible();
  await nav(page, 'Umsätze').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Umsätze' })).toBeVisible();
});

test("a category's screen and the details above it come back; a window with input closes", async ({ page }) => {
  await openData(page);
  await nav(page, 'Auswertung').click();
  await choosePeriod(page, 'Alles');
  await page.getByTestId('stat-row').filter({ hasText: 'Urlaub' }).locator('button.open').click();
  const cat = page.getByRole('dialog', { name: 'Urlaub' });
  await expect(cat.getByTestId('stat-tx')).toHaveCount(1);
  await page.reload();
  await expect(cat.getByTestId('stat-tx')).toHaveCount(1);

  await mark(cat.getByTestId('stat-tx').first().getByRole('button').first());
  await (await barAction(page, 'Details')).click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(details).toBeVisible();
  await page.reload();
  await expect(details).toBeVisible();
  await page.goBack();
  await expect(details).toHaveCount(0);
  await expect(cat).toBeVisible();

  await mark(cat.getByTestId('stat-tx').first().getByRole('button').first());
  await (await barAction(page, 'Kommentar')).click();
  await expect(categoryDialog(page)).toBeVisible();
  await page.reload();
  await expect(cat).toBeVisible();
  await expect(categoryDialog(page)).toHaveCount(0);
  await page.goBack();
  await expect(cat).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Auswertung' })).toBeVisible();
  // With no layer left, its history entry is gone too: one step back is Umsätze.
  await page.reload();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Umsätze' })).toBeVisible();
});

test('a category gone meanwhile leads to Auswertung', async ({ page }) => {
  await openData(page);
  await nav(page, 'Auswertung').click();
  await choosePeriod(page, 'Alles');
  await page.getByTestId('stat-row').filter({ hasText: 'Urlaub' }).locator('button.open').click();
  await expect(page.getByRole('dialog', { name: 'Urlaub' })).toBeVisible();
  await page.addInitScript(() => {
    const w = window as unknown as { __BSA_SEED__: Record<string, string> };
    for (const k of Object.keys(w.__BSA_SEED__)) w.__BSA_SEED__[k] = w.__BSA_SEED__[k]!.replaceAll('Urlaub', 'Reisen');
  });
  await page.reload();
  await expect(page.getByTestId('stat-row').filter({ hasText: 'Reisen' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

const DIST = join(process.cwd(), 'dist');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
let server: Server;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const file = join(DIST, new URL(req.url ?? '/', 'http://x').pathname.replace(/^\//, '') || 'index.html');
    if (!existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
});
test.afterAll(() => server?.close());

test('two windows: the other one shows the change after a reload, on its screen, and no change is lost', async ({ context }) => {
  test.skip(!existsSync(join(DIST, 'index.html')), 'needs npm run build first');
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  await context.addInitScript(() => {
    (window as unknown as Record<string, unknown>).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('daten', { create: true });
  });
  const a = await context.newPage();
  await a.goto(url);
  await a.getByRole('button', { name: 'Ordner wählen' }).click();
  await a.getByLabel('Gerätename').fill('Laptop');
  await a.getByRole('button', { name: 'Weiter' }).click();
  await a.getByTestId('csv-input').setInputFiles(csv);
  await expect(a.getByTestId('tx').first()).toBeVisible();

  const b = await context.newPage();
  await b.goto(url);
  await expect(b.getByTestId('tx').first()).toBeVisible();
  await nav(b, 'Auswertung').click();
  await choosePeriod(b, 'Alles');
  await categorizeFirst(a, 'Urlaub');
  await b.reload();
  await expect(b.getByRole('heading', { level: 1, name: 'Auswertung' })).toBeVisible();
  await expect(b.getByTestId('stat-row').filter({ hasText: 'Urlaub' })).toBeVisible();

  // Without a reload in between: b saves on top of a's newer change, then a on top of b's.
  await nav(b, 'Umsätze').click();
  await categorizeFirst(a, 'Miete', 1);
  await categorizeFirst(b, 'Strom', 2);
  await categorizeFirst(a, 'Wasser', 3);
  await b.reload();
  for (const [i, name] of ['Urlaub', 'Miete', 'Strom', 'Wasser'].entries()) await expect(b.getByTestId('tx').nth(i)).toContainText(name);
  await expect(b.getByRole('alert')).toHaveCount(0);
});
