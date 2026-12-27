import { expect, test, type Page } from '@playwright/test';
import { columnFilter, deviceLine, filterMarks, openWith, storeFiles } from './helpers';

/*
 * "Datumsformat" on top of Einstellungen (Vincent, 2026-12-27): TT.MM.JJJJ or JJJJ-MM-TT for every date of the app, shown
 * and typed, switched back the same way and kept with the table layout.
 */
const CSV =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2025 – 31.12.2025";\n"Kontostand vom 31.12.2025:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n' +
  '"05.03.25";"05.03.25";"Gebucht";"Kim Muster";"Laden Eins";"Einkauf";"Ausgang";"DE1";"-10,00";"";"";"K1"\n' +
  '"30.04.25";"30.04.25";"Gebucht";"Kim Muster";"Laden Zwei";"Einkauf";"Ausgang";"DE2";"-20,00";"";"";"K2"\n';
const RULE = JSON.stringify({ id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:00.000Z', action: 'handy:2', v: 5, type: 'rule', rule: 'r_1', when: 'datum >= 2025-04-01', category: 'Einkauf', comment: '', order: 1 }) + '\n';

async function choose(page: Page, format: string) {
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const box = page.getByRole('radiogroup', { name: 'Datumsformat' });
  await box.getByRole('radio', { name: format }).click();
  await expect(box.getByRole('radio', { name: format })).toHaveAttribute('aria-checked', 'true');
}
const cells = (page: Page) => page.locator('.tx [data-col="date"]');

test('switches every date to JJJJ-MM-TT and back, and keeps it', async ({ page }) => {
  const errors = await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + RULE }, 'handy');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await expect(cells(page)).toHaveText(['Mi 30.04.2025', 'Mi 05.03.2025']);

  await choose(page, 'JJJJ-MM-TT');
  await expect(page.getByTestId('built')).toHaveText(/^\d{4}-\d{2}-\d{2}, /);
  await page.goBack();
  await expect(cells(page)).toHaveText(['Mi 2025-04-30', 'Mi 2025-03-05']);

  // A date is typed in the same format, a day that doesn't exist corrected.
  const filter = await columnFilter(page, page, 'date', 'Datum');
  const from = filter.getByLabel('Ab', { exact: true });
  await expect(from).toHaveAttribute('placeholder', 'JJJJ-MM-TT');
  await from.pressSequentially('2025-04-31');
  await expect(from).toHaveValue('2025-04-30');
  await filter.getByRole('button', { name: 'Schließen' }).first().click();
  await expect(cells(page)).toHaveText(['Mi 2025-04-30']);
  if (test.info().project.name === 'laptop') await expect(filterMarks(page)).toContainText('ab Mi 2025-04-30');

  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await expect(page.getByTestId('rule').first()).toContainText('2025-04-01');

  // Written with the table layout.
  await expect.poll(async () => (await storeFiles(page))['log/handy.jsonl']).toContain('"yearFirst":true');
  await choose(page, 'TT.MM.JJJJ');
  await page.goBack();
  await expect(page.getByTestId('rule').first()).toContainText('01.04.2025');
  expect(errors).toEqual([]);
});

test('a filter on a rule without a Name follows the format of the date in its condition', async ({ page }) => {
  test.skip(test.info().project.name === 'phone', 'the column Regel is hidden there by default');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + RULE }, 'handy');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await expect(cells(page)).toHaveCount(2);
  const filter = await columnFilter(page, page, 'rule', 'Regel');
  await filter.getByRole('button', { name: /01\.04\.2025/ }).click();
  await filter.getByRole('button', { name: 'Schließen' }).first().click();
  await expect(cells(page)).toHaveCount(1);
  await choose(page, 'JJJJ-MM-TT');
  await page.goBack();
  await expect(cells(page)).toHaveText(['Mi 2025-04-30']);
});
