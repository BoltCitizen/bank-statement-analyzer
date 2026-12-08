import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { categoryDialog, choosePeriod, deviceLine, longPress, openWith, picker } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = JSON.stringify({ id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben · Wohnen', comment: '', pos: 0 }) + '\n';

test('totals per category and period, derived from the bookings', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();

  // Opens on the month of the newest booking.
  await expect(page.getByTestId('period')).toHaveText('Monat · Mai 2026');
  await expect(page.getByTestId('expense')).toHaveText('−28,29 €');
  await expect(page.getByRole('button', { name: 'Zeitraum danach' })).toBeDisabled(); // no bookings after it
  await page.getByRole('button', { name: 'Zeitraum davor' }).click();
  await expect(page.getByTestId('period')).toHaveText('Monat · Apr 2026');
  await expect(page.getByTestId('expense')).toHaveText('−2.200,20 €');

  await choosePeriod(page, 'Alles');
  await expect(page.getByTestId('period')).toHaveText('Alles');
  await expect(page.getByTestId('period-dates')).toHaveText('01.01.2026 – 29.05.2026');
  await expect(page.getByTestId('expense')).toHaveText('−8.428,69 €');
  await expect(page.getByTestId('balance')).toHaveCount(0); // no "Saldo" (Vincent, 2026-12-08)
  const rows = page.getByTestId('stat-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Ausgaben');
  await expect(rows.first()).toContainText('−8.400,40 €');
  // "Werte" (Vincent, 2026-12-08): one value per category, the total by default, else per time unit or a share
  // (netted, of all expenses or all income).
  const value = rows.first().getByTestId('stat-value');
  await page.getByTestId('measure').selectOption({ label: '% an Gesamt' });
  await expect(value).toHaveText('99,7 %');
  await expect(page.locator('.head')).toContainText('% an Gesamt');
  await page.getByTestId('measure').selectOption({ label: 'Gesamt' });
  await expect(value).toHaveText('−8.400,40 €');
  await rows.first().getByRole('button').first().click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Wohnen');

  // A category's bookings open on their own screen (Vincent, 2026-12-08); a manual category moves a booking at once.
  await rows.nth(1).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'Wohnen' });
  await expect(screen).toContainText('Ausgaben · Wohnen');
  await longPress(page, screen.getByTestId('stat-tx').first().getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  await picker(page).getByRole('button', { name: 'Ausgaben · Wohnen' }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(1)).toContainText('−8.400,40 €');

  // "Löschen" (Vincent's choice "Zuordnungen entfernen"): manual categories go, rules giving it are deleted; one step.
  await expect(screen.getByTestId('statcat-status')).toHaveText('Löschen entfernt 1 manuelle Zuordnung und 1 Regel.');
  await screen.getByRole('button', { name: 'Löschen' }).click();
  await expect(screen).toBeHidden();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Ohne Kategorie');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveCount(3);

  // The back arrow closes the screen.
  await rows.nth(1).getByRole('button').first().click();
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(screen).toBeHidden();
});

test('tree, exact dates, export and real values', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');

  // Sub-categories show and hide with their own button; the bookings open with the row.
  const rows = page.getByTestId('stat-row');
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Unterkategorien zeigen: Ausgaben' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Unterkategorien verbergen: Ausgaben' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Unterkategorien zeigen: Ausgaben' }).click();

  // Exact dates: April 2026 only, on the screen "Zeitraum" (Vincent, 2026-12-08).
  await page.getByTestId('period-field').click();
  const screen = page.getByRole('dialog', { name: 'Zeitraum' });
  // Von–Bis starts from the period shown ("Alles": the first and the newest booking).
  const von = screen.getByRole('textbox', { name: 'Von' });
  const bis = screen.getByRole('textbox', { name: 'Bis' });
  await expect(von).toHaveValue('01.01.2026');
  await expect(bis).toHaveValue('29.05.2026');
  // Dates with dots in every browser language (Vincent, 2026-12-08), also typed short. Only dates with bookings: one
  // before the fixture's first booking (01.01.2026) becomes that one. Typing a date chooses Von–Bis.
  await expect(von).toHaveAttribute('placeholder', 'TT.MM.JJJJ');
  await von.fill('15.12.2025');
  await von.blur();
  await expect(von).toHaveValue('01.01.2026');
  await expect(screen.getByRole('radio', { name: 'Von–Bis' })).toBeChecked();
  await bis.fill('31.02.2026');
  await bis.blur();
  await expect(bis).toHaveAttribute('aria-invalid', 'true');
  await expect(screen.getByText('Datum als TT.MM.JJJJ')).toBeVisible();
  await von.fill('1.4.26');
  await von.press('Enter');
  await expect(von).toHaveValue('01.04.2026');
  await bis.fill('30.04.2026');
  await expect(bis).toHaveAttribute('aria-invalid', 'false');
  // Nothing changes before "Übernehmen".
  await expect(page.getByTestId('period')).toHaveText('Alles');
  await screen.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(screen).toBeHidden();
  await expect(page.getByTestId('period')).toHaveText('Von–Bis');
  await expect(page.getByTestId('period-dates')).toHaveText('01.04.2026 – 30.04.2026');
  await expect(page.getByTestId('expense')).toHaveText('−2.200,20 €');
  await page.getByRole('button', { name: 'Zeitraum danach' }).click();
  await expect(page.getByTestId('period-dates')).toHaveText('01.05.2026 – 30.05.2026');
  await expect(page.getByRole('button', { name: 'Zeitraum danach' })).toBeDisabled();

  // Export: the file downloads; the button shows a check for a moment.
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
  expect(csv.suggestedFilename()).toBe('Auswertung 01.05.2026-30.05.2026.csv');
  const text = await (await csv.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
  expect(text).toContain('Zeitraum;01.05.2026–30.05.2026');
  expect(text).not.toContain('Saldo');
  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'XLSX' }).click()]);
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);

  // Real: names the index month; a newer index file moves it on.
  await choosePeriod(page, 'Alles');
  await expect(page.getByTestId('real')).toHaveText(/Real · Preise \w+ \d{4}/);
  const nominal = (await page.getByTestId('expense').textContent())!;
  await page.getByTestId('real').click();
  await expect(page.getByTestId('expense')).not.toHaveText(nominal);
  await expect(page.getByRole('region', { name: 'Kategorien' })).not.toContainText('≈'); // no "≈" (Vincent, 2026-12-08)
  await page.getByRole('button', { name: 'Hilfe zu Inflation' }).click();
  const file = ['"";BBDP1.M.DE.N.VPI.C.A00000.I20.A;BBDP1.M.DE.N.VPI.C.A00000.I20.A_FLAGS', 'Einheit;2020=100;', '2040-01;200,0;'].join('\n');
  await page.getByTestId('cpi-input').setInputFiles({ name: 'vpi.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(page.getByTestId('real')).toHaveText('Real · Preise Jan 2040');
  // The view state stays on this device.
  await page.reload();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await expect(page.getByTestId('real')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('period')).toHaveText('Alles');
});

test('Letzte x: unit, where it ends, whole years; the view stays and nothing moves', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Auswertung' }).click();
  const back = page.getByRole('button', { name: 'Zeitraum davor' });
  const at = await back.boundingBox();

  // 5 years by default, ending with the last full month; the bookings (01.01.–29.05.2026) fill no whole year, so it
  // takes one, up to the newest booking's month, and says so under the field (Vincent, 2026-12-08).
  await page.getByTestId('period-field').click();
  const screen = page.getByRole('dialog', { name: 'Zeitraum' });
  await expect(screen.getByTestId('last-n')).toHaveValue('5');
  await expect(screen.getByTestId('last-end')).toHaveValue('month');
  await screen.getByRole('radio', { name: 'Letzte' }).check();
  await expect(screen.getByTestId('last-dates')).toHaveText('01.06.2025 – 31.05.2026 (1 Jahr, weniger Daten vorhanden)');
  // Weeks and days end today or with the last full week; years and months also with the last full month or year.
  await screen.getByTestId('last-unit').selectOption({ label: 'Wochen' });
  await expect(screen.getByTestId('last-end').locator('option')).toHaveText(['heute', 'am Ende der letzten vollen Woche']);
  await expect(screen.getByTestId('last-end')).toHaveValue('today');
  await screen.getByTestId('last-unit').selectOption({ label: 'Monate' });
  await expect(screen.getByTestId('last-end').locator('option')).toHaveText(['heute', 'am Ende des letzten vollen Monats', 'am Ende des letzten vollen Jahres']);
  await screen.getByTestId('last-end').selectOption({ label: 'am Ende des letzten vollen Monats' });
  await screen.getByTestId('last-n').fill('');
  await expect(screen.getByRole('status')).toHaveText('Anzahl fehlt.');
  await expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
  await screen.getByTestId('last-n').fill('3');
  await expect(screen.getByTestId('last-dates')).toHaveText('01.03.2026 – 31.05.2026');
  await screen.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByTestId('period')).toHaveText('Letzte 3 Monate');
  await expect(page.getByTestId('period-dates')).toHaveText('01.03.2026 – 31.05.2026');
  await back.click();
  await expect(page.getByTestId('period')).toHaveText('3 Monate');
  await expect(page.getByTestId('period-dates')).toHaveText('01.12.2025 – 28.02.2026 (weniger Daten vorhanden)');
  await expect(back).toBeDisabled();

  // The view stays when coming back (Vincent, 2026-12-08), and ‹ › never move whatever the field shows.
  await nav.getByRole('button', { name: 'Umsätze' }).click();
  await nav.getByRole('button', { name: 'Auswertung' }).click();
  await expect(page.getByTestId('period-dates')).toHaveText('01.12.2025 – 28.02.2026 (weniger Daten vorhanden)');
  expect(await back.boundingBox()).toEqual(at);
  // The kind and its settings stay on this device; the place ‹ › moved to only until the app closes.
  await page.reload();
  await nav.getByRole('button', { name: 'Auswertung' }).click();
  await expect(page.getByTestId('period')).toHaveText('Letzte 3 Monate');
  await choosePeriod(page, 'Jahr');
  await expect(page.getByTestId('period')).toHaveText('Jahr · 2026');
  expect(await back.boundingBox()).toEqual(at);
  // ✕ discards.
  await page.getByTestId('period-field').click();
  await screen.getByRole('radio', { name: 'Quartal' }).check();
  await screen.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('period')).toHaveText('Jahr · 2026');
});

test('"Ändern" gives a category a new Name; its rules and manual categorizations move along, one step', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  // Numbers like the Python app's tree ids.
  await expect(rows.first().locator('.nr')).toHaveText('1');
  await rows.first().getByRole('button').first().click();
  await expect(rows.nth(1).locator('.nr')).toHaveText('1.1');
  await rows.nth(1).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'Wohnen' });
  await screen.getByRole('button', { name: 'Ändern' }).click();
  const rename = page.getByRole('dialog', { name: 'Kategorie ändern' });
  const name = rename.getByLabel('Name');
  await expect(name).toHaveValue('Wohnen');
  await expect(rename.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await name.fill('1.2');
  await expect(rename.getByTestId('rename-status')).toHaveText('Ein Name beginnt nicht mit einer Nummer wie „1.2“.');
  await name.fill('Wohnen & Energie');
  await expect(rename.getByTestId('rename-status')).toHaveText('Ändert 0 manuelle Zuordnungen und 1 Regel.');
  await rename.getByRole('button', { name: 'Speichern' }).click();
  await expect(rename).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Wohnen & Energie' })).toContainText('Ausgaben · Wohnen & Energie');
  await page.getByRole('dialog', { name: 'Wohnen & Energie' }).getByRole('button', { name: 'Zurück' }).click();
  await expect(rows.nth(1)).toContainText('Wohnen & Energie');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(1)).toContainText('Wohnen');
  await expect(rows.nth(1)).not.toContainText('Energie');
});
