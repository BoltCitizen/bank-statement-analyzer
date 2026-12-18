import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, deviceLine, openWith, storeFiles, openFilters, closeFilters, filterMarks } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const RULE = JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r1', when: 'verwendungszweck contains "Contract"', category: 'Wohnen', comment: 'Miete', note: 'Kaution separat', pos: 0 }) + '\n';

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
  // "Normal" compares the amount with its sign, "Absolut" without (Vincent, 2026-12-16).
  const how = filter.getByRole('radiogroup', { name: 'Betrag vergleichen' });
  await expect(how.getByRole('radio', { name: 'Normal' })).toHaveAttribute('aria-checked', 'true');
  await filter.getByLabel('Betrag ab in €').fill('2000');
  await expect(page.getByText('Kein Umsatz passt zu den Filtern.')).toBeVisible();
  await how.getByRole('radio', { name: 'Absolut' }).click();
  await expect(rows).toHaveCount(4);
  await filter.getByRole('button', { name: 'Schließen' }).click();

  // Sort by purpose only.
  await table.getByRole('button', { name: 'Sortierung entfernen: Datum' }).click();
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

  await expect(await openFilters(page, page)).toHaveText('Betrag: absolut, ab 2.000,00 €');
  await closeFilters(page);
  await expect(page.getByTestId('shown-count')).toHaveText('4 von 5');
  await expect(rows.first()).toContainText('Apr 26');
  // One head row (Vincent, 2026-12-16: no wasted height on the phone): the chip and the count stand beside "Alle".
  const tools = (await page.getByTestId('tx-list').locator('.tools').boundingBox())!;
  expect(tools.height).toBeLessThanOrEqual(49);

  // Category filter: a value, then only "Ohne".
  await (await openFilters(page, page)).getByRole('button', { name: 'Filter entfernen: Betrag' }).click();
  await closeFilters(page);
  await expect(rows).toHaveCount(5);
  await page.getByRole('button', { name: 'Tabelle' }).click();
  await table.getByRole('button', { name: 'Filter Kategorie' }).click();
  const cat = page.getByRole('dialog', { name: 'Filter · Kategorie' });
  await cat.getByLabel('Suche').fill('woh');
  await cat.getByLabel('Suche').press('Tab'); // Tab takes the first offer and stays; Enter would take it and close
  await expect(cat.getByTestId('value-chip')).toHaveText('Wohnen');
  await expect(rows).toHaveCount(4);
  await cat.getByRole('button', { name: 'Entfernen: Wohnen' }).click();
  await cat.getByRole('button', { name: 'Ohne', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await page.goBack(); // closes the filter, the table layer stays
  await expect(cat).toBeHidden();
  await expect(table).toBeVisible();
  await table.getByRole('button', { name: 'Schließen' }).click();
  await expect(await openFilters(page, page)).toHaveText('Kategorie: Ohne');
  await closeFilters(page);

  // Written to the data folder, not a step for "Rückgängig" (the import is still the last step).
  await expect.poll(async () => (await storeFiles(page))['log/handy.jsonl']).toContain('"type":"view"');
  const files = await storeFiles(page);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Noch keine Umsätze.')).toBeVisible();

  // Another start of the app finds the same view.
  const again = await browser.newPage({ viewport: page.viewportSize()! });
  await openWith(again, files, 'handy');
  await expect(filterMarks(again)).toHaveCount(1);
  await expect(again.getByTestId('tx')).toHaveCount(1);
  await again.close();
});

test('a header sorts with a click and opens its screen with a double click, drag and drop moves a column, columns can be hidden', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the phone opens a screen (next test)');
  await start(page);
  const headers = page.getByRole('columnheader');
  // Short headers (Vincent, 2026-12-11): "Geprüft" is its symbol, the booking date "Datum", no funnel.
  await expect(headers).toHaveText(['Geprüft', 'Datum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Regel', 'Kommentar'].map((h) => new RegExp(`^${h}`)));
  await expect(page.getByTestId('th-date')).toHaveAttribute('aria-sort', 'descending');

  // A click sorts by the column alone, each further click takes its next way (Vincent, 2026-12-16: "Ein Click toggelt
  // durch die Sortierung"); Shift adds a level.
  const head = (key: string) => page.getByTestId(`th-${key}`).getByRole('button').first();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await head('purpose').click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByTestId('th-purpose')).toHaveAttribute('aria-sort', 'ascending');
  await expect(page.getByTestId('sort-date')).toHaveCount(0);
  await expect(page.getByTestId('tx').first()).toContainText('Apr 26');
  await head('purpose').click();
  await expect(page.getByTestId('th-purpose')).toHaveAttribute('aria-sort', 'descending');
  await head('purpose').click();
  await expect(page.getByTestId('th-purpose')).toHaveAttribute('aria-sort', 'ascending');
  await head('date').click({ modifiers: ['Shift'] });
  await expect(page.getByTestId('sort-purpose')).toContainText('1');
  await expect(page.getByTestId('sort-date')).toContainText('2');
  // The amount goes on to its absolute value.
  await head('amount').click();
  await head('amount').click();
  await head('amount').click();
  await expect(page.getByTestId('sort-amount')).toContainText('|');
  await head('amount').click();
  await head('amount').click();
  await expect(page.getByTestId('sort-amount')).not.toContainText('|');
  await expect(page.getByTestId('th-amount')).toHaveAttribute('aria-sort', 'ascending');
  await head('purpose').click();
  await head('date').click({ modifiers: ['Shift'] });
  // A right-click opens the column's own screen, its sorting above its filter (Vincent, 2026-12-18: "rechts Klick auf
  // Spaltenkopf filtern, nicht Doppelklick"), and leaves the sort as it was.
  await head('purpose').click({ button: 'right' });
  const purpose = page.getByRole('dialog', { name: 'Verwendungszweck', exact: true });
  await expect(purpose.getByRole('radio', { name: 'Aufsteigend' })).toHaveAttribute('aria-checked', 'true');
  await expect(purpose.getByRole('heading', { name: 'Filter' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(purpose).toHaveCount(0);
  await expect(page.getByTestId('th-purpose')).toHaveAttribute('aria-sort', 'ascending');
  await expect(page.getByTestId('sort-date')).toContainText('2');
  // Enter on a header sorts like a click, Alt+↓ opens its screen.
  await head('purpose').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('th-purpose')).toHaveAttribute('aria-sort', 'descending');
  await page.keyboard.press('Alt+ArrowDown');
  await expect(purpose).toBeVisible();
  await purpose.getByRole('radio', { name: 'Aufsteigend' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('th-purpose')).toHaveAttribute('aria-sort', 'ascending');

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

test('phone: a header opens the column\'s own screen, its sorting above its filter (Vincent, 2026-12-11)', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the PC opens a menu (test above)');
  await start(page);
  await page.getByTestId('th-amount').getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'Betrag', exact: true });
  const sort = screen.getByRole('radiogroup', { name: 'Sortieren' });
  await expect(sort.getByRole('radio')).toHaveText(['Aufsteigend', 'Absteigend', 'Absolut aufsteigend', 'Absolut absteigend']);
  await expect(sort.getByRole('radio', { checked: true })).toHaveText(['Absteigend']); // its level after the date
  await expect(screen.getByLabel('Betrag ab in €')).not.toBeFocused(); // no keyboard: opened to sort as often as to filter
  await sort.getByRole('radio', { name: 'Absolut aufsteigend' }).click();
  await expect(sort.getByRole('radio', { name: 'Absolut aufsteigend' })).toHaveAttribute('aria-checked', 'true');
  await screen.getByRole('radiogroup', { name: 'Betrag vergleichen' }).getByRole('radio', { name: 'Absolut' }).click();
  await screen.getByLabel('Betrag ab in €').fill('2000');
  await screen.getByRole('button', { name: 'Schließen' }).click();
  await expect(screen).toHaveCount(0);
  await expect(page.getByTestId('sort-amount')).toBeVisible();
  await expect(page.getByTestId('sort-date')).toHaveCount(0);
  await expect(page.getByTestId('tx').first()).toContainText('2.000,00');
  // "Filter · 1" lists it (Vincent, 2026-12-16); a tap on it opens the filter alone, as the chip did.
  const active = await openFilters(page, page);
  await expect(active).toHaveText('Betrag: absolut, ab 2.000,00 €');
  await active.getByRole('button').first().click();
  await expect(page.getByRole('dialog', { name: 'Filter · Betrag' })).toBeVisible();
  // Back to "Aktive Filter"; "Alle löschen" takes every filter away and closes it.
  await page.getByRole('dialog', { name: 'Filter · Betrag' }).getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('dialog', { name: 'Aktive Filter' }).getByRole('button', { name: 'Alle löschen' }).click();
  await expect(page.getByRole('dialog', { name: 'Aktive Filter' })).toHaveCount(0);
  await expect(page.getByTestId('filters-button')).toHaveCount(0);
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

test('Virtuell: a check marks transactions entered by hand, its filter "Ja" shows only them (was "Herkunft")', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByLabel('Datum').fill('01.06.2026'); // empty at first (Vincent, 2026-12-11)
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
  await page.getByRole('button', { name: 'Tabelle' }).click();
  const table = page.getByRole('dialog', { name: 'Tabelle' });
  await expect(table.getByText('Herkunft')).toHaveCount(0);
  await table.getByRole('checkbox', { name: 'Virtuell' }).check(); // hidden by default
  // A plain check in its cell, read as "Ja", nothing for a statement booking; it only shows (no button).
  const mark = page.getByTestId('tx').getByTestId('virtual-mark');
  await expect(mark).toHaveCount(1);
  await expect(mark).toHaveAttribute('aria-label', 'Ja');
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
