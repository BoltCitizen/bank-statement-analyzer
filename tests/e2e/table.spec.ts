import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, deviceLine, openWith, storeFiles } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const RULE = JSON.stringify({ id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r1', when: 'verwendungszweck contains "Contract"', category: 'Wohnen', comment: 'Miete', note: 'Kaution separat', pos: 0 }) + '\n';

async function start(page: Page, files: Record<string, string> = { 'log/handy.jsonl': deviceLine('handy', 'Handy') + RULE }) {
  await openWith(page, files, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
}

test('filters per column, several sort levels, kept in the data folder and not undone', async ({ page, browser }) => {
  await start(page);
  const rows = page.getByTestId('tx');
  // The rule's Kommentar shows in the column Kommentar with the rule's symbol, its Name only in "Regel" (Vincent, 2026-12-08).
  await expect(rows.first()).toContainText('Firma/Ausland');
  const note = rows.nth(1).locator('[data-col="comment"]');
  await expect(note).toHaveText('Kaution separat');
  await expect(note.getByRole('img', { name: 'Regel' })).toHaveCount(1);
  await expect(rows.nth(1)).not.toContainText('Regel:');

  await page.getByRole('button', { name: 'Tabelle' }).click();
  const table = page.getByRole('dialog', { name: 'Tabelle' });
  await table.getByRole('button', { name: 'Filter Betrag' }).click();
  const filter = page.getByRole('dialog', { name: 'Filter · Betrag' });
  await filter.getByLabel('Betrag ab in €').fill('2000');
  await expect(rows).toHaveCount(4);
  await filter.getByRole('radio', { name: 'Positiv' }).click();
  await expect(page.getByText('Kein Umsatz passt zu den Filtern.')).toBeVisible();
  await filter.getByRole('radio', { name: 'Alle' }).click();
  await filter.getByRole('button', { name: 'Schließen' }).click();

  // Sort by purpose only.
  await table.getByRole('button', { name: 'Sortierung entfernen: Buchungsdatum' }).click();
  await table.getByRole('button', { name: 'Sortierung entfernen: Betrag' }).click();
  await table.getByLabel('Sortieren nach').selectOption({ label: 'Betrag' });
  await table.getByRole('button', { name: 'Absolut' }).click();
  await table.getByRole('button', { name: 'Betrag: absteigend' }).click(); // smallest first
  await expect(rows.first()).toContainText('2.000,00');
  await table.getByRole('button', { name: 'Sortierung entfernen: Betrag' }).click();
  await table.getByLabel('Sortieren nach').selectOption({ label: 'Verwendungszweck' });
  await expect(table.getByTestId('sort-level')).toHaveText([/Verwendungszweck/]);
  await table.getByRole('button', { name: 'Schließen' }).click();
  await expect(table).toBeHidden();

  await expect(page.getByTestId('filter-chip')).toHaveText('Betrag: ab 2.000,00 €');
  await expect(page.getByTestId('shown-count')).toHaveText('4 von 5');
  await expect(rows.first()).toContainText('Apr 26');

  // Category filter: a value, then only "Ohne".
  await page.getByTestId('filter-chip').getByRole('button', { name: 'Filter entfernen: Betrag' }).click();
  await expect(rows).toHaveCount(5);
  await page.getByRole('button', { name: 'Tabelle' }).click();
  await table.getByRole('button', { name: 'Filter Kategorie' }).click();
  const cat = page.getByRole('dialog', { name: 'Filter · Kategorie' });
  await cat.getByLabel('Suche').fill('woh');
  await cat.getByLabel('Suche').press('Enter');
  await expect(cat.getByTestId('value-chip')).toHaveText('Wohnen');
  await expect(rows).toHaveCount(4);
  await cat.getByRole('button', { name: 'Entfernen: Wohnen' }).click();
  await cat.getByRole('button', { name: 'Ohne', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await page.goBack(); // closes the filter, the table layer stays
  await expect(cat).toBeHidden();
  await expect(table).toBeVisible();
  await table.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('filter-chip')).toHaveText('Kategorie: Ohne');

  // Written to the data folder, not a step for "Rückgängig" (the import is still the last step).
  await expect.poll(async () => (await storeFiles(page))['log/handy.jsonl']).toContain('"type":"view"');
  const files = await storeFiles(page);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Noch keine Umsätze.')).toBeVisible();

  // Another start of the app finds the same view.
  const again = await browser.newPage({ viewport: page.viewportSize()! });
  await openWith(again, files, 'handy');
  await expect(again.getByTestId('filter-chip')).toHaveText('Kategorie: Ohne');
  await expect(again.getByTestId('tx')).toHaveCount(1);
  await again.close();
});

test('header click sorts, drag and drop moves a column, columns can be hidden', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'headers show on wide windows only');
  await start(page);
  const headers = page.getByRole('columnheader');
  await expect(headers).toHaveText(['Geprüft', 'Buchungsdatum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Regel', 'Kommentar'].map((h) => new RegExp(`^${h}`)));
  await expect(page.getByTestId('th-date')).toHaveAttribute('aria-sort', 'descending');

  // A click sorts by that column only; Shift-click adds a level.
  await page.getByTestId('th-purpose').getByRole('button', { name: 'Verwendungszweck', exact: true }).click();
  await expect(page.getByTestId('th-purpose')).toHaveAttribute('aria-sort', 'ascending');
  await expect(page.getByTestId('sort-date')).toHaveCount(0);
  await expect(page.getByTestId('tx').first()).toContainText('Apr 26');
  await page.getByTestId('th-date').getByRole('button', { name: 'Buchungsdatum', exact: true }).click({ modifiers: ['Shift'] });
  await expect(page.getByTestId('sort-purpose')).toContainText('1');
  await expect(page.getByTestId('sort-date')).toContainText('2');

  // Width: drag the edge, double-click fits the content, "Tabelle" resets.
  const th = page.getByTestId('th-party');
  const before = (await th.boundingBox())!.width;
  const handle = (await page.getByTestId('resize-party').boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 150, handle.y + handle.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await th.boundingBox())!.width).toBeGreaterThan(before + 100);
  await page.getByTestId('resize-party').dblclick();
  await expect.poll(async () => (await th.boundingBox())!.width).toBeLessThan(before + 100);

  await page.getByTestId('th-amount').dragTo(page.getByTestId('th-date'));
  await expect(headers.nth(1)).toHaveText(/^Betrag/);

  await page.getByRole('button', { name: 'Tabelle' }).click();
  const table = page.getByRole('dialog', { name: 'Tabelle' });
  await table.getByLabel('Kommentar', { exact: true }).uncheck();
  await table.getByLabel('Regel', { exact: true }).uncheck();
  await table.getByLabel('IBAN', { exact: true }).check();
  // In "Reihenfolge" the grip drags a column to its place, like the rules in Regeln; without the mode no grip.
  await expect(table.locator('[data-grip]')).toHaveCount(0);
  await table.getByRole('button', { name: 'Reihenfolge', exact: true }).click();
  await table.getByTestId('col-category').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const grip = (await table.getByRole('button', { name: 'Verschieben: IBAN' }).boundingBox())!;
  const cat = (await table.getByTestId('col-category').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, cat.y + cat.height * 0.2, { steps: 8 });
  await page.mouse.up();
  await expect(table.getByTestId(/^col-/).nth(5)).toHaveAttribute('data-testid', 'col-iban');
  await table.getByRole('button', { name: 'Schließen' }).click();
  await expect(headers.last()).toHaveText(/^Kategorie/);
  await expect(headers.nth(5)).toHaveText(/^IBAN/);
  await expect(page.getByTestId('tx').first()).toContainText('DE987');

  await page.getByRole('button', { name: 'Tabelle' }).click();
  await table.getByRole('button', { name: 'Spaltenbreiten zurücksetzen' }).click();
  await expect(table.getByRole('button', { name: 'Spaltenbreiten zurücksetzen' })).toBeDisabled();
});

test('Virtuell: the symbol marks transactions entered by hand, its filter "Ja" shows only them (was "Herkunft")', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
  await page.getByRole('button', { name: 'Tabelle' }).click();
  const table = page.getByRole('dialog', { name: 'Tabelle' });
  await expect(table.getByText('Herkunft')).toHaveCount(0);
  await table.getByRole('checkbox', { name: 'Virtuell' }).check(); // hidden by default
  // The symbol in its cell, nothing for a statement booking; it only shows (no button).
  const mark = page.getByTestId('tx').getByTestId('virtual-mark');
  await expect(mark).toHaveCount(1);
  await expect(mark).toHaveAttribute('aria-label', 'Virtuell');
  await expect(page.getByTestId('tx').filter({ hasText: 'Bargeld Kiosk' }).getByTestId('virtual-mark')).toHaveCount(1);
  await expect(page.getByTestId('tx').locator('[data-col="source"] button')).toHaveCount(0);
  await table.getByRole('button', { name: 'Filter Virtuell' }).click();
  const f = page.getByRole('dialog', { name: 'Filter · Virtuell' });
  await expect(f.getByRole('button', { name: 'Ohne' })).toHaveCount(0); // never empty, like "Geprüft"
  await f.getByRole('button', { name: 'Ja', exact: true }).click();
  await expect(page.getByTestId('tx')).toHaveCount(1);
  await expect(page.getByTestId('tx')).toContainText('Bargeld Kiosk');
  // "Details" says "Virtuell: ja" (a statement booking leaves the line out, group.spec).
  await f.getByRole('button', { name: 'Schließen' }).click();
  await table.getByRole('button', { name: 'Schließen' }).click();
  await page.getByTestId('tx').first().getByRole('button').first().click();
  await (await barAction(page, 'Details')).click();
  await expect(page.getByRole('dialog', { name: 'Umsatz' }).getByTestId('virtual')).toHaveText('ja');
});
