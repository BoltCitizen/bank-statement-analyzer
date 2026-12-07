import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, longPress, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = JSON.stringify({ id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben · Wohnen', comment: '', pos: 0 }) + '\n';

test('totals per category and period, derived from the bookings', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Statistik' }).click();

  // Opens on the month of the newest booking.
  await expect(page.getByTestId('period')).toHaveText('Monat · Mai 2026');
  await expect(page.getByTestId('expense')).toHaveText('−28,29 €');
  await page.getByRole('button', { name: 'Zeitraum davor' }).click();
  await expect(page.getByTestId('period')).toHaveText('Monat · Apr 2026');
  await expect(page.getByTestId('expense')).toHaveText('−2.200,20 €');

  await page.getByRole('radio', { name: 'Alles' }).click();
  await expect(page.getByTestId('balance')).toHaveText('−8.428,69 €');
  const rows = page.getByTestId('stat-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Ausgaben');
  await expect(rows.first()).toContainText('−8.400,40 €');
  await rows.first().getByRole('button').first().click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Wohnen');

  // A manual category moves the booking at once; nothing is stored for the statistics.
  await rows.nth(1).getByRole('button').first().click();
  await longPress(page, page.getByTestId('stat-tx').first().getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  await page.getByRole('dialog', { name: 'Kategorie' }).getByRole('button', { name: 'Ausgaben · Wohnen' }).click();
  await page.getByRole('dialog', { name: 'Kategorie' }).getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(1)).toContainText('−8.400,40 €');
});

test('tree, exact dates, export and real values', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Statistik' }).click();
  await page.getByRole('radio', { name: 'Alles' }).click();

  // Sub-categories show and hide with their own button; the bookings open with the row.
  const rows = page.getByTestId('stat-row');
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Unterkategorien zeigen: Ausgaben' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Unterkategorien verbergen: Ausgaben' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Unterkategorien zeigen: Ausgaben' }).click();

  // Exact dates: April 2026 only.
  await page.getByRole('radio', { name: 'Zeitraum' }).click();
  await page.getByLabel('Von').fill('2026-04-01');
  await page.getByLabel('Bis').fill('2026-04-30');
  await expect(page.getByTestId('period')).toHaveText('Zeitraum · 01.04.2026–30.04.2026');
  await expect(page.getByTestId('expense')).toHaveText('−2.200,20 €');
  await page.getByRole('button', { name: 'Zeitraum danach' }).click();
  await expect(page.getByTestId('period')).toHaveText('Zeitraum · 01.05.2026–30.05.2026');

  // Export: the file downloads; the button shows a check for a moment.
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
  expect(csv.suggestedFilename()).toBe('Statistik 01.05.2026-30.05.2026.csv');
  const text = await (await csv.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
  expect(text).toContain('Zeitraum;01.05.2026–30.05.2026');
  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'XLSX' }).click()]);
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);

  // Real: names the index month; a newer index file moves it on.
  await page.getByRole('radio', { name: 'Alles' }).click();
  await expect(page.getByTestId('real')).toHaveText(/Real · Preise \w+ \d{4}/);
  await page.getByTestId('real').click();
  await expect(page.getByTestId('balance')).not.toHaveText('−8.428,69 €');
  await page.getByRole('button', { name: 'Hilfe zu Inflation' }).click();
  const file = ['"";BBDP1.M.DE.N.VPI.C.A00000.I20.A;BBDP1.M.DE.N.VPI.C.A00000.I20.A_FLAGS', 'Einheit;2020=100;', '2040-01;200,0;'].join('\n');
  await page.getByTestId('cpi-input').setInputFiles({ name: 'vpi.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(page.getByTestId('real')).toHaveText('Real · Preise Jan 2040');
  // The view state stays on this device.
  await page.reload();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Statistik' }).click();
  await expect(page.getByTestId('real')).toHaveAttribute('aria-checked', 'true');
});
