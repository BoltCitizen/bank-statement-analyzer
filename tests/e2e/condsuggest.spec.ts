import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, deviceLine, mark, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

// Vincent, 2026-12-16: mark some of "Betroffene Umsätze" and let the editor suggest the condition from them.
test('"Vorschlagen" makes the condition what the marked ones of "Betroffene Umsätze" share; "Zurücksetzen" undoes it', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const tx = page.getByTestId('tx');
  await expect(tx).toHaveCount(5);
  for (const month of ['Jan', 'Feb']) await mark(tx.filter({ hasText: `${month} 26` }).getByRole('button').first());
  await (await barAction(page, 'Regel')).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(dialog.getByTestId('matches')).toHaveText('4');
  const start = await dialog.getByTestId('cond-chip').allTextContents();
  const suggest = dialog.getByTestId('cond-suggest');
  await expect(suggest).toBeDisabled();
  const fold = dialog.locator('button.fold');
  if (await fold.count()) await fold.click();
  await mark(dialog.getByTestId('rule-tx').filter({ hasText: 'Mar 26' }).getByRole('button').first());
  await expect(suggest).toBeEnabled();
  await suggest.click();
  await expect(dialog.getByTestId('matches')).toHaveText('1');
  await expect(dialog.getByTestId('cond-chip').filter({ hasText: 'ZL346234' })).toHaveCount(1);
  // The marked one still matches, so it stays marked, and the suggestion is now the condition: greyed out.
  await expect(suggest).toBeDisabled();
  await dialog.getByRole('button', { name: 'Bedingung zurücksetzen' }).click();
  await expect(dialog.getByTestId('cond-chip')).toHaveText(start);
  await expect(dialog.getByTestId('matches')).toHaveText('4');
  await expect(suggest).toBeEnabled();
});
