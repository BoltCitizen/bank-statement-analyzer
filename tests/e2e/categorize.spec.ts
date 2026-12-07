import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, longPress, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

test('a new category is created with "#", then offered for the next one; undo goes back step by step', async ({ page }) => {
  const rows = page.getByTestId('tx');
  // A long press selects; "Kategorie" in the bar opens the picker for the selection.
  await longPress(page, rows.nth(1).getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  const dialog = page.getByRole('dialog', { name: 'Kategorie' });
  await dialog.getByLabel('Suche').fill('#ausgaben · wohnen');
  await dialog.getByRole('button', { name: 'Neu anlegen: Ausgaben · Wohnen' }).click();
  // Choosing only marks it (Vincent, 2026-12-07: "nur Speichern speichert").
  await expect(dialog.getByTestId('bulk-chosen')).toHaveText('Kategorie: Ausgaben · Wohnen');
  await expect(rows.nth(1)).not.toContainText('Ausgaben · Wohnen');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Ausgaben · Wohnen');

  await longPress(page, rows.nth(2).getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  // Levels: "Ausgaben >" offers the next level from the existing children; a typo finds the category anyway.
  await expect(dialog.getByLabel('Suche')).toBeFocused(); // keyboard up when the screen opens
  await dialog.getByLabel('Suche').fill('ausgaben >');
  await dialog.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Wohnen ›' }).click();
  await expect(dialog.getByLabel('Suche')).toHaveValue('Ausgaben > Wohnen > ');
  await expect(dialog.getByLabel('Suche')).not.toBeFocused(); // a tap on a level puts the keyboard away
  await expect(dialog.getByRole('button', { name: 'Ausgaben · Wohnen', exact: true })).toBeVisible();
  await dialog.getByLabel('Suche').fill('wohnem');
  await dialog.getByLabel('Suche').press('Tab');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(2)).toContainText('Ausgaben · Wohnen');

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(2)).not.toContainText('Ausgaben · Wohnen');
  await expect(rows.nth(1)).toContainText('Ausgaben · Wohnen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Ausgaben · Wohnen')).toHaveCount(0);
});

test('Kommentar and Nachverfolgen go with the category, as one step', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await rows.nth(2).getByRole('button').click();
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  const dialog = page.getByRole('dialog', { name: /Kategorie · 2/ });
  await dialog.getByLabel('Kommentar').fill('Kaution');
  await dialog.getByLabel('Nachverfolgen').fill('Beleg suchen');
  await dialog.getByLabel('Suche').fill('#Wohnen');
  await dialog.getByLabel('Suche').press('Enter');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Wohnen');
  await expect(rows.filter({ hasText: '⚑' })).toHaveCount(2);
  await rows.nth(1).getByRole('button').click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(details.getByTestId('tx-category')).toHaveText('Wohnen (manuell)');
  await expect(details.locator('dt:text-is("Kommentar") + dd')).toHaveText('Kaution');
  await expect(details.getByTestId('followup')).toHaveText('Beleg suchen');
  await details.getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.filter({ hasText: '⚑' })).toHaveCount(0);
  await expect(page.getByText('Wohnen')).toHaveCount(0);
});

test('a typo never creates a category: "Meintest du …?" comes first; "Ohne" clears', async ({ page }) => {
  const row = page.getByTestId('tx').first();
  await longPress(page, row.getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  const dialog = page.getByRole('dialog', { name: 'Kategorie' });
  await dialog.getByLabel('Suche').fill('Karte');
  await expect(dialog.getByRole('button', { name: 'Neu anlegen: Karte' })).toBeVisible();
  await dialog.getByLabel('Suche').press('Enter'); // nothing similar exists: Enter creates
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(row).toContainText('Karte');
  await longPress(page, row.getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  await dialog.getByLabel('Suche').fill('Kaarte');
  await expect(dialog.getByTestId('meintest-du')).toContainText('Karte');
  await dialog.getByTestId('meintest-du').getByRole('button', { name: 'Karte' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('Karte');
  await longPress(page, row.getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  await dialog.getByLabel('Suche').fill('Kaarte');
  await dialog.getByLabel('Suche').press('Enter'); // Enter takes the near miss, it never creates "Kaarte"
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: 'Kaarte' })).toHaveCount(0);
  await expect(row).toContainText('Karte');
  await longPress(page, row.getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  await dialog.getByRole('button', { name: 'Ohne' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(row).not.toContainText('Karte');
});

test('the back gesture closes the picker without a change', async ({ page }) => {
  await longPress(page, page.getByTestId('tx').first().getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeEnabled(); // the import is still the last step
});
