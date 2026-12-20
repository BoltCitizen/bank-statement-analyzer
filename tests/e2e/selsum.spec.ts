import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, deviceLine, longPress, mark, openWith } from './helpers';

// The sum of the marked transactions stands at the bottom (Vincent, 2026-12-20: "Markiert man mehrere TAs, soll die
// Summe unten irgendwo stehen"): in the selection bar and in the footer of a dialog holding a list.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

test('the selection bar shows the sum of the marked ones; nothing moves when it changes', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(5);
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  const visa = rows.filter({ hasText: 'VISA' }).getByRole('button');
  await longPress(page, visa);
  await expect(bar.getByTestId('selection-sum')).toHaveText('Summe −28,29 €');
  const height = await bar.evaluate((b) => b.getBoundingClientRect().height);
  await mark(rows.filter({ hasText: 'Jan 26' }).getByRole('button'));
  await expect(bar.getByTestId('selection-sum')).toHaveText('Summe −2.028,29 €');
  expect(await bar.evaluate((b) => b.getBoundingClientRect().height)).toBe(height);
  await mark(rows.filter({ hasText: 'Mar 26' }).getByRole('button'));
  await expect(bar.getByTestId('selection-sum-value')).toHaveText('−4.228,49 €');
});

test('a dialog holding a list shows the sum of its marked rows in the footer', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const tx = page.getByTestId('tx');
  await expect(tx).toHaveCount(5);
  for (const month of ['Jan', 'Feb']) await mark(tx.filter({ hasText: `${month} 26` }).getByRole('button').first());
  await (await barAction(page, 'Regel')).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(dialog.getByTestId('matches')).toHaveText('4');
  const fold = dialog.locator('button.fold');
  if (await fold.count()) await fold.click(); // collapsed by default on the phone
  const rows = dialog.getByTestId('rule-tx');
  const sum = dialog.getByTestId('selection-sum');
  await expect(sum).toHaveText('');
  const buttons = await dialog.getByRole('button', { name: 'Details' }).boundingBox();
  await mark(rows.filter({ hasText: 'Mar 26' }).getByRole('button').first());
  await expect(sum).toHaveText('Summe −2.200,20 €');
  await mark(rows.filter({ hasText: 'Jan 26' }).getByRole('button').first());
  await expect(sum).toHaveText('Summe −4.200,20 €');
  // The buttons keep their place when the sum comes.
  expect(await dialog.getByRole('button', { name: 'Details' }).boundingBox()).toEqual(buttons);
});
