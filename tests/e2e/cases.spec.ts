import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, longPress, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

test('groups expenses with reimbursements by hand and shows what is open', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  // A reimbursement, entered by hand for the test.
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const vf = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await vf.getByRole('radio', { name: 'Einnahme' }).click();
  await vf.getByLabel('Betrag in €').fill('20');
  await vf.getByLabel('Von').fill('Versicherung');
  await vf.getByRole('button', { name: 'Speichern' }).click();

  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Erstattungen' }).click();
  await page.getByRole('button', { name: 'Neuer Fall' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Fall' });
  await expect(form.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await form.getByLabel('Name').fill('Karte Mai');
  const addExp = form.getByLabel('Ausgabe hinzufügen');
  await addExp.fill('firma');
  await addExp.press('Enter');
  await expect(form.getByTestId('exp-tx')).toContainText('Firma/Ausland');
  await expect(form.getByTestId('open')).toHaveText('≈ 28,29 €');
  const addRef = form.getByLabel('Erstattung hinzufügen');
  await addRef.fill('versich');
  await addRef.press('Tab');
  await expect(form.getByTestId('open')).toHaveText('≈ 8,29 €');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();

  const row = page.getByTestId('case');
  await expect(row).toContainText('Karte Mai');
  await expect(row).toContainText('≈ 8,29 €');
  await expect(row).toContainText('Offen');

  // Expecting only what came back closes it.
  await row.getByRole('button').click();
  const edit = page.getByRole('dialog', { name: 'Fall' });
  await expect(edit.getByLabel('Erwartete Erstattung in €')).toHaveAttribute('placeholder', '28,29');
  await edit.getByLabel('Erwartete Erstattung in €').fill('20');
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(row).toContainText('Erledigt');

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(row).toContainText('Offen');
});

test('long press deletes a case; Rückgängig brings it back', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Erstattungen' }).click();
  await page.getByRole('button', { name: 'Neuer Fall' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Fall' });
  await form.getByLabel('Name').fill('Reise');
  await form.getByLabel('Ausgabe hinzufügen').fill('landlord');
  await form.getByLabel('Ausgabe hinzufügen').press('Enter');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await longPress(page, page.getByTestId('case').getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Noch keine Erstattungen.')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('case')).toHaveCount(1);
});

test('the case form lists its transactions in the shared table; a tap marks, "Details" shows one, "Löschen" takes them out', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Erstattungen' }).click();
  await page.getByRole('button', { name: 'Neuer Fall' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Fall' });
  const addExp = form.getByLabel('Ausgabe hinzufügen');
  await addExp.fill('firma');
  await addExp.press('Enter');
  await expect(form.getByTestId('exp-tx')).toHaveCount(1);
  await expect(form.getByRole('button', { name: 'Löschen' })).toBeDisabled();
  await expect(form.getByRole('button', { name: 'Details' })).toBeDisabled();
  await form.getByTestId('exp-tx').getByRole('button').click(); // a tap marks (Vincent, 2026-12-08)
  await expect(form.getByTestId('exp-tx').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await form.getByRole('button', { name: 'Details' }).click(); // the details above the form
  await expect(page.getByRole('dialog', { name: 'Umsatz' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Umsatz' }).getByRole('button', { name: 'Schließen' }).click();
  await expect(form.getByTestId('exp-tx').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(form.getByRole('status')).toHaveText('Löschen nimmt 1 Umsatz aus dem Fall.'); // says it before
  await form.getByRole('button', { name: 'Löschen' }).click();
  await expect(form.getByTestId('exp-tx')).toHaveCount(0);
});
