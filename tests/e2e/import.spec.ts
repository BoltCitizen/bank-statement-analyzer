import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, openWith, storeFiles } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const HEAD = `"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n`;
const line = (date: string, payee: string, purpose: string, amount: string, iban: string) =>
  `"${date}";"${date}";"Gebucht";"Muster";"${payee}";"${purpose}";"Ausgang";"${iban}";"${amount}";"";"";""\n`;
const file = (name: string, text: string | Buffer) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await expect(page.getByRole('heading', { name: 'Umsätze' })).toBeVisible();
});

test('imports a statement, lists it, recognizes it again and undoes it', async ({ page }) => {
  await page.getByTestId('csv-input').setInputFiles(file('DKB.csv', FIXTURE));
  await expect(page.getByRole('status')).toHaveText('DKB.csv: 5 neu, 0 schon vorhanden');
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await expect(page.getByTestId('tx').first()).toContainText('Firma/Ausland');
  await expect(page.getByTestId('tx').first()).toContainText('−28,29 €');
  const files = await storeFiles(page);
  expect(Object.keys(files)).toEqual(['log/handy.jsonl']); // rows are copied into the log, no import folder

  await page.getByTestId('csv-input').setInputFiles(file('DKB (1).csv', FIXTURE));
  await expect(page.getByRole('status')).toHaveText('DKB (1).csv: schon importiert');

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Noch keine Umsätze.')).toBeVisible();
});

test('unclear matches are asked, never guessed', async ({ page }) => {
  await page.getByTestId('csv-input').setInputFiles(file('a.csv', HEAD + line('01.03.26', 'A', 'a', '-5', 'DE1') + line('01.03.26', 'B', 'b', '-5', 'DE2')));
  await expect(page.getByTestId('tx')).toHaveCount(2);
  await page.getByTestId('csv-input').setInputFiles(file('b.csv', HEAD + line('01.03.26', 'C', 'c', '-5', 'DE3')));
  const dialog = page.getByRole('dialog', { name: 'Zuordnen' });
  await expect(dialog).toBeVisible();
  const go = dialog.getByRole('button', { name: 'Importieren' });
  await expect(go).toBeDisabled();
  await dialog.getByRole('button', { name: /^Wie B/ }).click();
  await go.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('b.csv: 0 neu, 0 schon vorhanden, 1 neu zugeordnet, 1 nicht mehr im Auszug');
  await expect(page.getByTestId('tx')).toHaveCount(2);
  await expect(page.getByTestId('tx').filter({ hasText: 'C' })).toHaveCount(1);
});

test('the back gesture closes the match dialog without importing', async ({ page }) => {
  await page.getByTestId('csv-input').setInputFiles(file('a.csv', HEAD + line('01.03.26', 'A', 'a', '-5', 'DE1') + line('01.03.26', 'B', 'b', '-5', 'DE2')));
  await page.getByTestId('csv-input').setInputFiles(file('b.csv', HEAD + line('01.03.26', 'C', 'c', '-5', 'DE3')));
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Umsätze' })).toBeVisible();
  await expect(page.getByTestId('tx').filter({ hasText: 'C' })).toHaveCount(0);
});

test('a broken file is refused with its reason at the bottom', async ({ page }) => {
  await page.getByTestId('csv-input').setInputFiles(file('x.csv', FIXTURE.toString().replace('"Betrag (€)"', '"Betrag (EUR)"')));
  await expect(page.getByRole('alert')).toContainText('x.csv: Unbekanntes CSV-Format. Spalten: Buchungsdatum');
  await expect(page.getByText('Noch keine Umsätze.')).toBeVisible();
});
