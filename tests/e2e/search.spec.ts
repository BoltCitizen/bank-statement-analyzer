import { expect, test, type Page } from '@playwright/test';
import { columnFilter, deviceLine, filterMarks, mark, openWith } from './helpers';

/** The search over all fields in every transaction list's head row (Vincent, 2026-12-26). */
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const ROWS = [
  ['Musterair', 'Flug 1', ''],
  ['Kino Zentral', 'Ticket', ''],
  ['Musterpay', 'Einkauf bei Musterair', ''],
  ['Tankstelle Nord', 'Tanken', ''],
  ['Buchladen Seite', 'Buch', 'MUSTERAIR-77'], // only in a hidden column
];
const CSV = Buffer.from(HEAD + ROWS.map(([n, z, k], i) => `"${16 - i}.12.26";"${16 - i}.12.26";"Gebucht";"Kim Beispiel";"${n}";"${z}";"Ausgang";"DE00 0000 ${i}";"-${12 + i},50";"";"";"${k}"`).join('\n') + '\n');
const rows = (page: Page) => page.getByTestId('tx');
const search = (page: Page) => page.getByTestId('tx-list').getByLabel('Umsätze durchsuchen');

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(rows(page)).toHaveCount(5);
}

test('finds a word in every field, together with the column filters, and moves nothing', async ({ page }) => {
  await start(page);
  const head = () => page.getByTestId('th-date').boundingBox();
  const before = await head();
  await search(page).fill('musterair');
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByTestId('shown-count')).toHaveText('3 von 5');
  expect(await head()).toEqual(before);
  await search(page).fill('musterair einkauf');
  await expect(rows(page)).toHaveCount(1);
  await search(page).fill('musterair');
  await search(page).blur();
  // A column's value list counts only what the search keeps.
  const dlg = await columnFilter(page, page, 'party', 'Name');
  await expect(dlg.getByText('Kino Zentral')).toHaveCount(0);
  await dlg.getByLabel('Enthält').fill('Musterpay');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(1);
  await expect(filterMarks(page)).toBeVisible();
  await expect(search(page)).toBeInViewport({ ratio: 1 });
  await search(page).fill('gibtesnicht');
  await expect(page.getByText('Kein Umsatz passt zu Suche und Filtern.')).toBeVisible();
  await search(page).press('Escape');
  await expect(search(page)).toHaveValue('');
  await expect(rows(page)).toHaveCount(1);
});

test('what the search hides leaves the selection', async ({ page }) => {
  await start(page);
  await mark(rows(page).nth(0).getByRole('button').first());
  await mark(rows(page).nth(1).getByRole('button').first());
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await search(page).fill('kino');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await search(page).fill('');
  await expect(rows(page)).toHaveCount(5);
  await expect(page.getByTestId('selected-count')).toHaveText('1');
});

test('laptop: / goes to the search, Enter on to the first row, Escape empties it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keys');
  await start(page);
  await page.keyboard.press('/');
  await expect(search(page)).toBeFocused();
  await page.keyboard.type('kino');
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(rows(page).getByRole('button').first()).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('/');
  await page.keyboard.press('Escape');
  await expect(rows(page)).toHaveCount(5);
});

test('phone: the search stands between "Alle" and "Tabelle"; the filter button steps aside while typing', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the phone\'s head row');
  await start(page);
  const list = page.getByTestId('tx-list');
  const box = async () => (await search(page).locator('..').boundingBox())!;
  const all = (await list.getByLabel('Alle markieren').boundingBox())!;
  const table = (await list.getByRole('button', { name: 'Tabelle' }).boundingBox())!;
  const b = await box();
  expect(b.x).toBeGreaterThan(all.x + all.width);
  expect(b.x + b.width).toBeLessThanOrEqual(table.x);
  expect(Math.abs(b.y + b.height / 2 - table.y - table.height / 2)).toBeLessThan(2);
  const dlg = await columnFilter(page, page, 'party', 'Name');
  await dlg.getByLabel('Enthält').fill('Muster');
  await page.keyboard.press('Enter');
  await expect(filterMarks(page)).toBeVisible();
  const narrow = await box();
  await search(page).tap();
  await expect(filterMarks(page)).toBeHidden();
  expect((await box()).width).toBeGreaterThan(narrow.width);
  await search(page).fill('flug');
  await expect(rows(page)).toHaveCount(1);
  await search(page).press('Enter');
  await expect(filterMarks(page)).toBeVisible();
});

test('phone: beside "Nur diese Regel" the empty search is only its symbol, so the chip keeps its label', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the phone\'s head row');
  const rule = (seq: number, id: string, when: string, pos: number) => JSON.stringify({ v: 5, id: `handy:${seq}`, device: 'handy', seq, ts: '2026-01-01T10:00:00.000Z', action: `handy:${seq}`, type: 'rule', rule: id, when, category: 'Reisen', comment: id, pos }) + '\n';
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule(2, 'r_a', 'verwendungszweck contains "Flug"', 0) + rule(3, 'r_b', 'zahlungspflichtiger contains "beispiel"', 1) }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await page.getByTestId('rule-count').nth(1).click();
  const screen = page.getByRole('dialog', { name: /^Regel 2 · / });
  const label = screen.locator('[data-testid="scope-chip"] .slabel');
  expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const chips = screen.locator('.chips');
  expect(await chips.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const field = screen.getByLabel('Umsätze durchsuchen');
  await field.locator('..').tap();
  await expect(field).toBeFocused();
  await field.fill('kino');
  await expect(screen.getByTestId('ruletx')).toHaveCount(1);
  await field.press('Enter');
  await expect(field).toHaveValue('kino');
  await expect(screen.getByTestId('scope-chip')).toBeVisible();
});
