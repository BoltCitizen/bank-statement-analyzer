import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, openWith } from './helpers';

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
  await rows.nth(1).getByRole('button', { name: /Kategorie für/ }).first().click();
  await page.getByRole('dialog', { name: 'Kategorie' }).getByRole('button', { name: 'Ausgaben · Wohnen' }).click();
  await expect(rows.nth(1)).toContainText('−8.400,40 €');
});
