import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

async function twoByHand(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  for (const n of [1, 2]) {
    await page.getByTestId('tx').nth(n).getByRole('button').click();
    const picker = page.getByRole('dialog', { name: 'Kategorie' });
    await picker.getByLabel('Suche').fill('#Wohnen');
    await picker.getByLabel('Suche').press('Enter');
    await expect(picker).toBeHidden();
  }
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
}

test('a suggestion becomes a rule only after Übernehmen', async ({ page }) => {
  await twoByHand(page);
  const s = page.getByTestId('suggestion');
  await expect(s).toHaveCount(1);
  await expect(s).toContainText('Mandatsreferenz ist MREF-1010101');
  await expect(s).toContainText('2 von Hand, 2 neu');
  await expect(page.getByTestId('rule')).toHaveCount(0);
  await s.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(1);
  await expect(page.getByTestId('rule')).toContainText('Wohnen');
  await expect(s).toHaveCount(0);
});

test('a suggestion opens prefilled in the editor; Nie vorschlagen offers the next one', async ({ page }) => {
  await twoByHand(page);
  await page.getByTestId('suggestion').getByRole('button', { name: /Vorschlag ändern/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(dialog.getByTestId('cond-chip')).toHaveText(['Mandatsreferenz ist MREF-1010101']);
  await expect(dialog.getByLabel('Kategorie', { exact: true })).toHaveValue('Wohnen');
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(0);

  await page.getByTestId('suggestion').getByRole('button', { name: 'Nie vorschlagen' }).click();
  await expect(page.getByTestId('suggestion')).toContainText('Gläubiger-ID ist DE876');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('suggestion')).toContainText('Mandatsreferenz');
});
