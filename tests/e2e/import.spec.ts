import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, deviceLine, longPress, openWith, storeFiles } from './helpers';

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

test('a rule\'s Nachverfolgen comes with the import for each transaction it newly categorizes; closed, it is gone for good', async ({ page }) => {
  // Synthetic: a rule from another device that carries a note (Vincent, 2026-12-07, "Variante 2").
  const rule = { id: 'pc:2', device: 'pc', seq: 2, ts: '2026-01-01T10:00:01.000Z', action: 'pc:2', type: 'rule', rule: 'r_pc_2', when: 'zahlungsempfaenger contains "Kiosk"', category: 'Bar', comment: 'Kiosk', followUp: 'Beleg suchen', pos: 0 };
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy'), 'log/pc.jsonl': deviceLine('pc', 'PC') + JSON.stringify(rule) + '\n' }, 'handy');
  await page.getByTestId('csv-input').setInputFiles(file('a.csv', HEAD + line('01.03.26', 'Kiosk Nord', 'a', '-5', 'DE1') + line('02.03.26', 'Bäcker', 'b', '-3', 'DE2')));
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Kiosk Nord' })).toContainText('Beleg suchen');
  const log = (await storeFiles(page))['log/handy.jsonl'];
  expect(log).toContain('"type":"followup","tx":');
  expect(log).toContain('"note":"Beleg suchen","due":null,"rule":"r_pc_2"');
  // Closed (trash, Speichern), then a later statement with the same booking: the note does not come back.
  await longPress(page, rows.filter({ hasText: 'Kiosk Nord' }).getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  const form = page.getByRole('dialog', { name: /Bearbeiten · 1/ });
  await form.getByRole('button', { name: 'Nachverfolgen löschen' }).click();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(0);
  await page.getByTestId('csv-input').setInputFiles(file('b.csv', HEAD + line('01.03.26', 'Kiosk Nord', 'a', '-5', 'DE1') + line('02.03.26', 'Bäcker', 'b', '-3', 'DE2') + line('03.03.26', 'Kiosk Süd', 'c', '-4', 'DE3')));
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Kiosk Süd' })).toContainText('Beleg suchen');
});

test('a broken file is refused with its reason at the bottom', async ({ page }) => {
  await page.getByTestId('csv-input').setInputFiles(file('x.csv', FIXTURE.toString().replace('"Betrag (€)"', '"Betrag (EUR)"')));
  await expect(page.getByRole('alert')).toContainText('x.csv: Unbekanntes CSV-Format. Spalten: Buchungsdatum');
  await expect(page.getByText('Noch keine Umsätze.')).toBeVisible();
});
