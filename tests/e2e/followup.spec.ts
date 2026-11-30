import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
}

test('follow-up with a due date; the filter shows open ones until Erledigt', async ({ page }) => {
  await start(page);
  await page.getByTestId('tx').filter({ hasText: 'Firma/Ausland' }).getByRole('button').click();
  const layer = page.getByRole('dialog', { name: 'Kategorie' });
  await layer.getByRole('button', { name: 'Nachverfolgen' }).click();
  await layer.getByLabel('Nachverfolgen').fill('Beleg suchen');
  await layer.getByLabel('Bis').fill('2026-12-15');
  await layer.getByRole('button', { name: 'Speichern' }).click();
  await expect(layer.getByTestId('followup')).toContainText('Beleg suchen');
  await layer.getByRole('button', { name: 'Schließen' }).click();

  await expect(page.getByTestId('tx').filter({ hasText: '⚑' })).toContainText('Di 15.12. · Beleg suchen');
  await page.getByRole('button', { name: /Nachverfolgen · 1/ }).click();
  await expect(page.getByTestId('tx')).toHaveCount(1);

  await page.getByTestId('tx').getByRole('button').click();
  await layer.getByRole('button', { name: 'Erledigt' }).click();
  await layer.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await expect(page.getByRole('button', { name: /Nachverfolgen ·/ })).toHaveCount(0);
});

test('an expected transaction shows ≈, links to its booking and passes on its category', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Umsatz' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Umsatz' });
  await form.getByLabel('Betrag in €').fill('28,29');
  await form.getByLabel('Datum').fill('2026-05-27');
  await form.getByLabel('An').fill('Online-Shop');
  await form.getByLabel('Erwartet').check();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  const v = page.getByTestId('tx').filter({ hasText: 'Online-Shop' });
  await expect(v).toContainText('≈ −28,29 €');
  await expect(v).toContainText('Von Hand');

  await v.getByRole('button').click();
  const layer = page.getByRole('dialog', { name: 'Kategorie' });
  await layer.getByLabel('Suche').fill('#Einkauf');
  await layer.getByLabel('Suche').press('Enter');
  await v.getByRole('button').click();
  await layer.getByRole('button', { name: 'Mit Buchung verknüpfen' }).click();
  await layer.getByRole('list', { name: 'Buchungen' }).getByRole('button').first().click();
  await expect(layer).toBeHidden();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await expect(page.getByTestId('tx').filter({ hasText: 'Firma/Ausland' })).toContainText('Einkauf');
});

test('long press selects hand-entered transactions to delete', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Umsatz' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Umsatz' });
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
  await page.getByTestId('tx').filter({ hasText: 'Bargeld Kiosk' }).getByRole('button').hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
});
