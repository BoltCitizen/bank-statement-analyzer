import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { LOG_FORMAT as LOG } from '../../src/lib/log/types';
import { categoryDialog, choosePeriod, deviceLine, longPress, expectLevel, narrowLaptop, openWith, picker, storeFiles, toLevel, today } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben › Wohnen', comment: '', pos: 0 }) + '\n';

test('totals per category and period, derived from the bookings', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();

  // Opens on the last 5 years up to the last complete month: the data end on 29.05.2026, so with April
  // (Vincent, 2026-12-08: complete means the data reach the month's last day).
  await expect(page.getByTestId('period')).toHaveText('Letzte 5 Jahre');
  await expect(page.getByTestId('period-dates')).toHaveText('01.05.2025 – 30.04.2026');
  await expect(page.getByTestId('period-note')).toHaveText('1 Jahr, weniger Daten vorhanden');
  // The hint stands on its own line under the dates (Vincent, 2026-12-08).
  const [d, n] = [await page.getByTestId('period-dates').boundingBox(), await page.getByTestId('period-note').boundingBox()];
  expect(n!.y).toBeGreaterThanOrEqual(d!.y + d!.height - 1);
  await expect(page.getByTestId('expense')).toHaveText('−8.400,40 €');
  // A calendar month is "Letzter Monat", ending with the last complete month; ‹ › move by it.
  await choosePeriod(page, 'Letzte', async (s) => {
    await s.getByTestId('last-n').fill('1');
    await s.getByTestId('last-unit').selectOption({ label: 'Monate' });
    await expect(s.getByTestId('last-end')).toHaveValue('month');
  });
  await expect(page.getByTestId('period')).toHaveText('Letzter Monat');
  await expect(page.getByTestId('period-dates')).toHaveText('01.04.2026 – 30.04.2026');
  await expect(page.getByTestId('expense')).toHaveText('−2.200,20 €');
  await page.getByRole('button', { name: 'Zeitraum danach' }).click();
  await expect(page.getByTestId('period')).toHaveText('1 Monat');
  await expect(page.getByTestId('expense')).toHaveText('−28,29 €');
  await expect(page.getByRole('button', { name: 'Zeitraum danach' })).toBeDisabled(); // no bookings after it
  await page.getByRole('button', { name: 'Zeitraum davor' }).click();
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
  // "Werte" (Vincent, 2026-12-08): the total by default, else per time unit; both shares always beside it, with the sign
  // of the amount (Vincent, 2027-01-02). A top category has none above it.
  const value = rows.first().getByTestId('stat-value');
  const share = (row: number) => Promise.all(['stat-parent', 'stat-share'].map((id) => rows.nth(row).getByTestId(id).textContent()));
  expect(await share(0)).toEqual(['–', '–']); // no income in these bookings
  await expect(page.locator('.head')).toContainText('% Oberkategorie');
  await expect(page.locator('.head')).toContainText('% Einnahmen');
  // On the PC each in its own column beside the value, on the phone small under it.
  const [euro, pct] = [(await value.boundingBox())!, (await rows.first().getByTestId('stat-share').boundingBox())!];
  if (test.info().project.name === 'laptop') expect(pct.x).toBeGreaterThan(euro.x + euro.width);
  else expect(pct.y).toBeGreaterThanOrEqual(euro.y + euro.height - 1);
  await page.getByTestId('measure').selectOption({ label: 'pro Monat' });
  await expect(value).not.toHaveText('−8.400,40 €');
  expect(await share(0)).toEqual(['–', '–']);
  await page.getByTestId('measure').selectOption({ label: 'Gesamt' });
  await expect(value).toHaveText('−8.400,40 €');
  await rows.first().getByRole('button').first().click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Wohnen');
  expect(await share(1)).toEqual(['−100,0 %', '–']);

  // A category's bookings open on their own screen (Vincent, 2026-12-08); a manual category moves a booking at once.
  await rows.nth(1).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'Wohnen' });
  // The title names it, the box only its Oberkategorie (Vincent, 2026-12-10: not shown twice).
  await expect(screen.getByTestId('stat-above')).toHaveText('Ausgaben');
  await expect(screen.locator('.box').first()).not.toContainText('Wohnen');
  await expect(screen.getByTestId('stat-real')).toHaveCount(0); // Nominal: sum and bookings alike
  await longPress(page, screen.getByTestId('stat-tx').first().getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Manuell' }).click();
  await picker(page).getByLabel('Suche').fill('Ausgaben > Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(1)).toContainText('−8.400,40 €');

  // "Löschen" (Vincent's choice "Zuordnungen entfernen"): manual categories go, rules giving it are deleted; one step.
  await expect(screen.getByTestId('statcat-status')).toHaveText('Löschen entfernt 1 manuelle Zuordnung und 1 Regel.');
  await screen.getByRole('button', { name: 'Löschen', exact: true }).click();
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
  await narrowLaptop(page); // the screen "Zeitraum"; from 1000 px see 'PC: the choices stay open'
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');

  // Sub-categories show and hide with their own button; the bookings open with the row.
  const rows = page.getByTestId('stat-row');
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Zuklappen: Ausgaben' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();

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
  // A day that doesn't exist is corrected silently while typing, before the year (Vincent, 2026-12-22).
  await bis.fill('');
  await bis.pressSequentially('31.04');
  await expect(bis).toHaveValue('30.04');
  await bis.pressSequentially('.2026');
  await expect(bis).toHaveValue('30.04.2026');
  // Changing a day in the middle keeps the cursor there; deleting corrects nothing.
  await bis.press('Home');
  await bis.press('Delete');
  await bis.press('Delete');
  await bis.pressSequentially('31');
  await expect(bis).toHaveValue('30.04.2026');
  expect(await bis.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(2);
  await bis.fill('31.12.2025');
  for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Delete']) await bis.press(key);
  await expect(bis).toHaveValue('31.2.2025');
  await bis.fill('morgen');
  await bis.blur();
  await expect(bis).toHaveAttribute('aria-invalid', 'true');
  await expect(screen.getByText('Datum als TT.MM.JJJJ')).toBeVisible();
  await von.fill('1.4.26');
  await von.press('Enter');
  await expect(von).toHaveValue('01.04.2026');
  await bis.fill('30.04.2026');
  await expect(bis).toHaveAttribute('aria-invalid', 'false');
  // The calendar is the app's own, in German (Vincent, 2026-12-08: the browser's said "Clear" and "Today"): Von and
  // Bis both offer the first and the last day with bookings, no "Heute"; a day is taken at once.
  await screen.getByRole('button', { name: 'Kalender öffnen' }).nth(1).click();
  const cal = page.getByRole('dialog', { name: 'Datum wählen' });
  await expect(cal).toContainText('Bis: 30.04.2026');
  await expect(cal.getByRole('button', { name: 'Heute' })).toHaveCount(0);
  await expect(cal.getByRole('button', { name: 'Clear' })).toHaveCount(0);
  await expect(cal.getByRole('button', { name: 'Donnerstag, 30. April 2026' })).toHaveAttribute('aria-pressed', 'true');
  await cal.getByRole('button', { name: 'Letzter verfügbarer Tag' }).click();
  await expect(cal).toBeHidden();
  await expect(bis).toHaveValue('29.05.2026');
  await screen.getByRole('button', { name: 'Kalender öffnen' }).nth(1).click();
  await expect(cal.getByRole('button', { name: 'Freitag, 29. Mai 2026' })).toBeFocused();
  // Only days with bookings: none after 29.05.2026, no month after May.
  await expect(cal.getByRole('button', { name: 'Samstag, 30. Mai 2026' })).toBeDisabled();
  await expect(cal.getByRole('button', { name: 'Monat danach' })).toBeDisabled();
  await cal.getByRole('combobox', { name: 'Monat' }).selectOption({ label: 'April' });
  // Keys: the arrows move the focus from day to day, Enter takes it.
  await cal.getByRole('button', { name: 'Mittwoch, 29. April 2026' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(cal.getByRole('button', { name: 'Donnerstag, 30. April 2026' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cal).toBeHidden();
  await expect(bis).toHaveValue('30.04.2026');
  // Escape closes only the calendar.
  await screen.getByRole('button', { name: 'Kalender öffnen' }).first().click();
  await expect(cal.getByRole('button', { name: 'Erster verfügbarer Tag' })).toBeEnabled();
  await cal.getByRole('combobox', { name: 'Monat' }).selectOption({ label: 'Januar' });
  await expect(cal.getByRole('button', { name: 'Monat davor' })).toBeDisabled(); // no bookings before 01.01.2026
  await page.keyboard.press('Escape');
  await expect(cal).toBeHidden();
  await expect(screen).toBeVisible();
  await expect(von).toHaveValue('01.04.2026');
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
  expect(csv.suggestedFilename()).toBe(`${today()} · Auswertung · 2026-05-01 bis 2026-05-30.csv`);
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
  // A category's screen says that its sum is converted and its bookings are not (Vincent, 2026-12-11: a Vorgang adding up
  // to 0 showed a small minus in Real).
  await rows.first().locator('button.open').click();
  const realScreen = page.getByRole('dialog', { name: 'Ausgaben' });
  await expect(realScreen.getByTestId('stat-real')).toHaveText(/^Summe real, in Preisen von \w+ \d{4}; die Umsätze darunter nominal\.$/);
  await realScreen.getByRole('button', { name: 'Zurück' }).click();
  await expect(realScreen).toHaveCount(0);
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
  await narrowLaptop(page); // the screen "Zeitraum"; from 1000 px see 'PC: the choices stay open'
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Auswertung' }).click();
  const back = page.getByRole('button', { name: 'Zeitraum davor' });
  const at = await back.boundingBox();

  // 5 years by default, ending with the last complete month (April: the data end on 29.05.2026); the bookings
  // (01.01.–29.05.2026) fill no whole year, so it takes one, and says so (Vincent, 2026-12-08).
  await page.getByTestId('period-field').click();
  const screen = page.getByRole('dialog', { name: 'Zeitraum' });
  await expect(screen.getByTestId('last-n')).toHaveValue('5');
  await expect(screen.getByTestId('last-end')).toHaveValue('month');
  await screen.getByRole('radio', { name: 'Letzte' }).check();
  await expect(screen.getByTestId('last-dates')).toHaveText('01.05.2025 – 30.04.2026');
  await expect(screen.getByTestId('last-note')).toHaveText('1 Jahr, weniger Daten vorhanden');
  // The ⓘ explains "Endet" on these data (Vincent asked for it, 2026-12-08); it closes on its own.
  await screen.getByRole('button', { name: 'Erklärung zu Endet' }).click();
  const help = page.getByRole('dialog', { name: 'Endet' });
  await expect(help).toContainText('letzter vollständiger Monat');
  await expect(help).toContainText('29.05.2026');
  await expect(help).toContainText('bis 30.04.2026');
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(screen).toBeVisible();
  // "Endet" from fine to coarse: every unit ends now or with the last full day, each larger unit adds its own end;
  // a coarser end becomes the unit's own (Vincent, 2026-12-08).
  await screen.getByTestId('last-unit').selectOption({ label: 'Wochen' });
  await expect(screen.getByTestId('last-end').locator('option')).toHaveText(['letzte Daten (29.05.)', 'letzter vollständiger Tag', 'letzte vollständige Woche']);
  await expect(screen.getByTestId('last-end')).toHaveValue('week');
  await screen.getByTestId('last-unit').selectOption({ label: 'Tage' });
  await expect(screen.getByTestId('last-end').locator('option')).toHaveText(['letzte Daten (29.05.)', 'letzter vollständiger Tag']);
  await expect(screen.getByTestId('last-end')).toHaveValue('day');
  await screen.getByTestId('last-unit').selectOption({ label: 'Monate' });
  await expect(screen.getByTestId('last-end').locator('option')).toHaveText(['letzte Daten (29.05.)', 'letzter vollständiger Tag', 'letzte vollständige Woche', 'letzter vollständiger Monat']);
  await screen.getByTestId('last-end').selectOption({ label: 'letzter vollständiger Monat' });
  await screen.getByTestId('last-n').fill('');
  await expect(screen.getByRole('status')).toHaveText('Anzahl fehlt.');
  await expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
  await screen.getByTestId('last-n').fill('3');
  await expect(screen.getByTestId('last-dates')).toHaveText('01.02.2026 – 30.04.2026');
  await screen.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByTestId('period')).toHaveText('Letzte 3 Monate');
  await expect(page.getByTestId('period-dates')).toHaveText('01.02.2026 – 30.04.2026');
  await expect(page.getByTestId('period-note')).toHaveCount(0);
  await back.click();
  await expect(page.getByTestId('period')).toHaveText('3 Monate');
  await expect(page.getByTestId('period-dates')).toHaveText('01.11.2025 – 31.01.2026');
  await expect(page.getByTestId('period-note')).toHaveText('weniger Daten vorhanden');
  await expect(back).toBeDisabled();

  // The view stays when coming back (Vincent, 2026-12-08), and ‹ › never move whatever the field shows.
  await nav.getByRole('button', { name: 'Umsätze' }).click();
  await nav.getByRole('button', { name: 'Auswertung' }).click();
  await expect(page.getByTestId('period-dates')).toHaveText('01.11.2025 – 31.01.2026');
  await expect(page.getByTestId('period-note')).toHaveText('weniger Daten vorhanden');
  expect(await back.boundingBox()).toEqual(at);
  // A reload keeps the view and the place ‹ › moved to (Vincent, 2026-12-26); they go once the app closes.
  await page.reload();
  await expect(nav.getByRole('button', { name: 'Auswertung' })).toHaveAttribute('aria-current', 'page');
  await choosePeriod(page, 'Alles');
  await expect(page.getByTestId('period')).toHaveText('Alles');
  expect(await back.boundingBox()).toEqual(at);
  // Only Alles, Letzte and Von–Bis (Vincent, 2026-12-08: the running week, month, quarter and year went out).
  await page.getByTestId('period-field').click();
  await expect(screen.getByRole('radio')).toHaveCount(3);
  // ✕ discards.
  await screen.getByRole('radio', { name: 'Von–Bis' }).check();
  await screen.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('period')).toHaveText('Alles');
});

test('"Name ändern" gives a category a new Name; its uses move along, one step', async ({ page }) => {
  // A second rule (format 1, like the live data): "Miete" comes before "Wohnen" in the order they had.
  const miete = JSON.stringify({ v: 4, id: 'handy:3', device: 'handy', seq: 3, ts: '2026-01-01T10:00:03.000Z', action: 'handy:3', type: 'rule', rule: 'r_b', when: 'verwendungszweck contains "Miete"', category: 'Ausgaben › Miete', comment: '', pos: 1 }) + '\n';
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule + miete }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await rows.first().getByRole('button').first().click();
  // "Miete" has no booking in the period: it doesn't show (Vincent, 2026-12-11).
  await expect(rows.filter({ hasText: 'Miete' })).toHaveCount(0);
  await expect(rows.nth(1)).toContainText('Wohnen');
  await rows.nth(1).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'Wohnen' });
  await screen.getByRole('button', { name: 'Name ändern' }).click();
  const rename = page.getByRole('dialog', { name: 'Name ändern' });
  const name = rename.getByLabel('Name');
  await expect(name).toHaveValue('Wohnen');
  // No numbers any more (Vincent, 2026-12-11): no field for one.
  await expect(rename.getByLabel('Nummer')).toHaveCount(0);
  await expect(rename.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await name.fill('Miete');
  await expect(rename.getByTestId('rename-status')).toHaveText('„Ausgaben › Miete“ gibt es schon.');
  // A name may start with a digit.
  await name.fill('2026 Wohnen');
  await expect(rename.getByTestId('rename-status')).toHaveText('Ändert 0 manuelle Zuordnungen und 1 Regel.');
  await expect(rename.getByRole('button', { name: 'Speichern' })).toBeEnabled();
  // "›" separates the levels; "." and "·" are fine in a Name (Vincent, 2026-12-16).
  await name.fill('Wohnen › Strom');
  await expect(rename.getByTestId('rename-status')).toHaveText('Nur der Name dieser Ebene, ohne „›“ und „>“.');
  await name.fill('Whg. Nord · Süd');
  await expect(rename.getByTestId('rename-status')).toHaveText('Ändert 0 manuelle Zuordnungen und 1 Regel.');
  await name.fill('Wohnen & Energie');
  await expect(rename.getByTestId('rename-status')).toHaveText('Ändert 0 manuelle Zuordnungen und 1 Regel.');
  const before = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').length;
  await rename.getByRole('button', { name: 'Speichern' }).click();
  await expect(rename).toBeHidden();
  const renamed = page.getByRole('dialog', { name: 'Wohnen & Energie' });
  await expect(renamed).toContainText('Ausgaben › Wohnen & Energie');
  // No order is stored any more (Vincent, 2026-12-29).
  const lines = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').slice(before).map((l) => JSON.parse(l) as { type: string; action: string; category?: string; n?: number | null });
  expect(new Set(lines.map((l) => l.action)).size).toBe(1);
  expect([...new Set(lines.map((l) => l.type))]).toEqual(['rule']);
  await renamed.getByRole('button', { name: 'Zurück' }).click();
  await expect(rows.nth(1)).toContainText('Wohnen & Energie');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(1)).toContainText('Wohnen');
  await expect(rows.nth(1)).not.toContainText('Energie');
});

test('"Verschieben" puts a category below another Oberkategorie, also a new one; its uses follow, one step', async ({ page }) => {
  // Vincent, 2026-12-08: rebuilding the category tree. "Miete" (no booking, so not shown) and "Wohnen" (format 1 lines).
  const miete = JSON.stringify({ v: 4, id: 'handy:3', device: 'handy', seq: 3, ts: '2026-01-01T10:00:03.000Z', action: 'handy:3', type: 'rule', rule: 'r_b', when: 'verwendungszweck contains "Miete"', category: 'Ausgaben › Miete', comment: '', pos: 1 }) + '\n';
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule + miete }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await rows.first().getByRole('button').first().click();
  await expect(rows.nth(1)).toContainText('Wohnen');
  await rows.nth(1).getByRole('button').first().click();
  await page.getByRole('dialog', { name: 'Wohnen' }).getByRole('button', { name: 'Verschieben' }).click();
  // The Oberkategorie is chosen on its own screen, which opens at once.
  const picker = page.getByRole('dialog', { name: 'Oberkategorie wählen' });
  const move = page.getByRole('dialog', { name: 'Verschieben' });
  const status = move.getByTestId('move-status');
  await picker.getByRole('combobox').fill('Ausgaben > Wohnen');
  await picker.getByRole('combobox').press('Enter');
  await expect(status).toHaveText('Eine Kategorie kann nicht unter sich selbst liegen.');
  await expect(move.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await move.getByTestId('move-parent').click();
  await picker.getByRole('button', { name: 'Oberste Ebene' }).click();
  await expect(move.getByTestId('move-parent')).toContainText('Oberste Ebene');
  await expect(move.getByTestId('move-next')).toHaveText('Wohnen');
  // A new Oberkategorie.
  await move.getByTestId('move-parent').click();
  await picker.getByRole('combobox').fill('Ausgaben > Haus');
  await picker.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(move.getByTestId('move-next')).toHaveText('Ausgaben › Haus › Wohnen');
  await expect(status).toHaveText('Ändert 0 manuelle Zuordnungen und 1 Regel.');
  await move.getByRole('button', { name: 'Speichern' }).click();
  await expect(move).toBeHidden();
  const moved = page.getByRole('dialog', { name: 'Wohnen' });
  await expect(moved).toContainText('Ausgaben › Haus › Wohnen');
  await moved.getByRole('button', { name: 'Zurück' }).click();
  await expect(rows.nth(1)).toContainText('Haus');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(1)).toContainText('Wohnen');
});

test('PC: the choices stay open in the left pane and apply at once', async ({ page }) => {
  test.skip(test.info().project.name !== 'laptop', 'wide windows only');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  // No field and no screen from 1000 px (Vincent, 2026-12-08: "am Laptop braucht Zeitraum nicht noch ein Untermenü").
  const pane = page.getByRole('region', { name: 'Zeitraum' });
  await expect(page.getByTestId('period-field')).toHaveCount(0);
  await expect(pane.getByRole('radio')).toHaveCount(3);
  await expect(pane.getByRole('radio', { name: 'Letzte' })).toBeChecked();
  await expect(page.getByTestId('period')).toHaveText('Letzte 5 Jahre');
  const back = page.getByRole('button', { name: 'Zeitraum davor' });
  const at = await back.boundingBox();

  await pane.getByRole('radio', { name: 'Alles' }).check();
  await expect(page.getByTestId('period')).toHaveText('Alles');
  await expect(page.getByTestId('expense')).toHaveText('−8.428,69 €');
  // Von–Bis starts from the period shown.
  const von = pane.getByRole('textbox', { name: 'Von' });
  const bis = pane.getByRole('textbox', { name: 'Bis' });
  await expect(von).toHaveValue('01.01.2026');
  await expect(bis).toHaveValue('29.05.2026');
  await von.fill('1.4.26');
  await von.press('Enter');
  await expect(pane.getByRole('radio', { name: 'Von–Bis' })).toBeChecked();
  await bis.fill('30.04.2026');
  await bis.press('Enter');
  await expect(page.getByTestId('period')).toHaveText('Von–Bis');
  await expect(page.getByTestId('period-dates')).toHaveText('01.04.2026 – 30.04.2026');
  await expect(page.getByTestId('expense')).toHaveText('−2.200,20 €');
  // ‹ › move Von–Bis, and its fields show where.
  await page.getByRole('button', { name: 'Zeitraum danach' }).click();
  await expect(page.getByTestId('period-dates')).toHaveText('01.05.2026 – 30.05.2026');
  await expect(von).toHaveValue('01.05.2026');
  await expect(bis).toHaveValue('30.05.2026');
  // The calendar works here too.
  await pane.getByRole('button', { name: 'Kalender öffnen' }).first().click();
  await page.getByRole('dialog', { name: 'Datum wählen' }).getByRole('button', { name: 'Erster verfügbarer Tag' }).click();
  await expect(von).toHaveValue('01.01.2026');
  await expect(page.getByTestId('period-dates')).toHaveText('01.01.2026 – 30.05.2026');

  // Letzte: applies while typing; a count that is no number keeps the last one.
  await pane.getByTestId('last-n').fill('1');
  await pane.getByTestId('last-unit').selectOption({ label: 'Monate' });
  await expect(page.getByTestId('period')).toHaveText('Letzter Monat');
  await expect(page.getByTestId('period-dates')).toHaveText('01.04.2026 – 30.04.2026');
  await pane.getByTestId('last-n').fill('');
  await expect(pane.getByTestId('last-n')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('period')).toHaveText('Letzter Monat');
  expect(await back.boundingBox()).toEqual(at); // nothing moves
});

// Dragging categories in the tree (Vincent, 2026-12-08: "per Drag and Drop verschieben", the grip also on the phone;
// since 2026-12-29 it only changes the Oberkategorie, as every level is sorted by Name), in the mode "Verschieben": the whole
// tree open, the grip on the left where the arrow stands, the sums stay (Vincent, 2026-12-08).
const TREE: [string, string][] = [
  ['Miete', 'Ausgaben › Wohnen › Miete'],
  ['Strom', 'Ausgaben › Wohnen › Strom'],
  ['Internet', 'Ausgaben › Wohnen › Internet'],
  ['Router', 'Ausgaben › Internet'],
  ['Sport', 'Ausgaben › Freizeit › Sport'],
  ['Kino', 'Ausgaben › Freizeit › Kino'],
  ['Streaming', 'Ausgaben › Freizeit › Streaming'],
  ['Gehalt', 'Einnahmen › Gehalt'],
];
const TREE_NUMBERS: [string, number][] = [
  ['Ausgaben', 1], ['Einnahmen', 2], ['Ausgaben › Wohnen', 1], ['Ausgaben › Freizeit', 2], ['Ausgaben › Internet', 3],
  ['Ausgaben › Wohnen › Miete', 1], ['Ausgaben › Wohnen › Strom', 2], ['Ausgaben › Wohnen › Internet', 3],
  ['Ausgaben › Freizeit › Sport', 1], ['Ausgaben › Freizeit › Kino', 2], ['Ausgaben › Freizeit › Streaming', 3],
  ['Einnahmen › Gehalt', 1],
];
function treeFiles(vorgaenge: [string, 'open' | 'closed'][] = []): Record<string, string> {
  let seq = 2;
  const line = (o: Record<string, unknown>) => JSON.stringify({ ...o, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `handy:${seq++}`, v: 4 }) + '\n';
  let log = deviceLine('handy', 'Handy');
  TREE.forEach(([w, c], i) => (log += line({ type: 'rule', rule: `r${i}`, when: `verwendungszweck contains "${w}"`, category: c, comment: '', pos: i })));
  TREE_NUMBERS.forEach(([c, n]) => (log += line({ type: 'categoryNumber', category: c, n })));
  vorgaenge.forEach(([c, state]) => (log += line({ type: 'categoryVorgang', category: c, state })));
  return { 'log/handy.jsonl': log };
}
function treeCsv(): Buffer {
  const head =
    '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.01.2026";\n"Kontostand vom 31.01.2026:";"9.999,99 €"\n""\n' +
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
  const rows = TREE.map(([w], i) => {
    const d = `${String(i + 2).padStart(2, '0')}.01.26`;
    const income = w === 'Gehalt';
    return `"${d}";"${d}";"Gebucht";"Kim Muster";"Laden ${i}";"${w} Januar";"${income ? 'Eingang' : 'Ausgang'}";"DE00${1000 + i}";"${income ? '' : '-'}${10 + i},00";"";"";"KR${i}"`;
  });
  return Buffer.from(head + rows.join('\n') + '\n');
}
async function openTree(page: Page, sort = true, vorgaenge: [string, 'open' | 'closed'][] = [], sport = 'Sport') {
  const files = treeFiles(vorgaenge);
  // sport: another name for the category "Sport".
  files['log/handy.jsonl'] = files['log/handy.jsonl']!.replaceAll('› Sport"', `› ${sport}"`);
  await openWith(page, files, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: treeCsv() });
  await expect(page.getByTestId('tx')).toHaveCount(TREE.length);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  if (sort) await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
}
// By Name at every level, whatever order the older lines stored (TREE_NUMBERS; Vincent, 2026-12-29).
const ALL = ['Ausgaben', '· Freizeit', '·· Kino', '·· Sport', '·· Streaming', '· Internet', '· Wohnen', '·· Internet', '·· Miete', '·· Strom', 'Einnahmen', '· Gehalt'];
/** The tree as its names per shown row, a "·" for each level below the top ("·· Miete"): order and depth, no numbers. */
const tree = (page: Page) =>
  page.getByTestId('stat-row').evaluateAll((rows) =>
    rows.map((r) => {
      const depth = Number((r as HTMLElement).style.getPropertyValue('--depth')) || 0;
      const name = r.querySelector('.name > span:last-child')?.textContent?.trim() ?? '';
      return depth ? `${'·'.repeat(depth)} ${name}` : name;
    }),
  );
const statRow = (page: Page, name: string) => page.getByTestId('stat-row').filter({ has: page.getByRole('button', { name: `Verschieben: ${name}`, exact: true }) });

/** Drags a category's grip to a share of another row's height (pointer events, like a finger), dx sideways. */
async function dragCategory(page: Page, name: string, onto: Locator, at: number, dx = 0, keep = false) {
  const grip = page.getByRole('button', { name: `Verschieben: ${name}`, exact: true });
  // Both rows in the middle of what scrolls them, away from the edges where it scrolls along: the window (phone), the
  // tree's own box (PC, Vincent 2026-12-11).
  await grip.evaluate(
    (g, o) => {
      let box: HTMLElement | null = null;
      for (let e = g.parentElement; e && e !== document.body; e = e.parentElement) {
        const y = getComputedStyle(e).overflowY;
        if ((y === 'auto' || y === 'scroll') && e.scrollHeight > e.clientHeight) {
          box = e;
          break;
        }
      }
      const mid = (g.getBoundingClientRect().top + (o as Element).getBoundingClientRect().top) / 2;
      if (!box) return scrollBy(0, mid - innerHeight * 0.55);
      const r = box.getBoundingClientRect();
      box.scrollTop += mid - (r.top + r.height * 0.5);
    },
    await onto.elementHandle(),
  );
  const g = (await grip.boundingBox())!;
  const t = (await onto.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2 + dx, t.y + t.height * at, { steps: 10 });
  if (!keep) await page.mouse.up();
}

/** Opens a category's own screen from the tree, by its path (its row must be shown). */
const openCategory = (page: Page, path: string) => page.locator(`[data-testid="stat-row"][data-key="${path}"]`).locator('button.open').click();

test('deleting a category stores no order for the others, one step', async ({ page }) => {
  await openTree(page, false);
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await page.getByRole('button', { name: 'Aufklappen: Freizeit' }).click();
  const before = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').length;
  await openCategory(page, 'Ausgaben › Freizeit › Kino');
  const screen = page.getByRole('dialog', { name: 'Kino' });
  await screen.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(screen).toBeHidden();
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  // Its booking has no category now.
  expect(await tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Sport', '·· Streaming', '· Internet', '· Wohnen', '·· Internet', '·· Miete', '·· Strom', 'Einnahmen', '· Gehalt', 'Ohne Kategorie', '· Ausgaben']);
  // One step.
  const lines = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').slice(before).map((l) => JSON.parse(l) as { type: string; action: string; category?: string; n?: number; v: number });
  expect(new Set(lines.map((l) => l.action)).size).toBe(1);
  expect(lines.filter((l) => l.type === 'categoryNumber')).toEqual([]);
  expect(lines.every((l) => l.v === LOG)).toBe(true);
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  expect(await tree(page)).toEqual(ALL);
});

test('a category without bookings in the period is not shown; the others stand by Name (Vincent, 2026-12-11, 2026-12-29)', async ({ page }) => {
  // "Reisen" and "Spenden" exist through their rules, which decide no booking (shown with 0 from 2026-12-08 to 2026-12-11).
  const tops = ['Wohnen', 'Freizeit', 'Mobilität', 'Reisen', 'Spenden', 'Gehalt'];
  let seq = 2;
  const line = (o: Record<string, unknown>) => JSON.stringify({ ...o, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `handy:${seq++}`, v: 4 }) + '\n';
  let log = deviceLine('handy', 'Handy');
  tops.forEach((c, i) => (log += line({ type: 'rule', rule: `r${i}`, when: `verwendungszweck contains "${c}"`, category: c, comment: '', pos: i })));
  tops.forEach((c, i) => (log += line({ type: 'categoryNumber', category: c, n: i + 1 })));
  await openWith(page, { 'log/handy.jsonl': log }, 'handy');
  const head =
    '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.01.2026";\n"Kontostand vom 31.01.2026:";"9.999,99 €"\n""\n' +
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
  const rows = ['Gehalt', 'Mobilität', 'Freizeit', 'Wohnen'].map((w, i) => `"0${i + 2}.01.26";"0${i + 2}.01.26";"Gebucht";"Kim Muster";"Laden ${i}";"${w} Januar";"Ausgang";"DE00${1000 + i}";"-${10 + i},00";"";"";"KR${i}"`);
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: Buffer.from(head + rows.join('\n') + '\n') });
  await expect(page.getByTestId('tx')).toHaveCount(4);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  expect(await tree(page)).toEqual(['Freizeit', 'Gehalt', 'Mobilität', 'Wohnen']);
  await expect(page.getByTestId('stat-row').locator('.nr')).toHaveCount(0);
});

test('"Zusammenführen" puts a category into another one that is there, one step; the picker makes none new', async ({ page }) => {
  // Vincent, 2026-12-08: "alle, die jetzt bei Geschenke sind, zu Mischwaren hinzufügen".
  await openTree(page, false);
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await openCategory(page, 'Ausgaben › Internet');
  const screen = page.getByRole('dialog', { name: 'Internet' });
  await screen.getByRole('button', { name: 'Zusammenführen' }).click();
  // The Zielkategorie is chosen on its own screen, which opens at once; it offers no "Neue Kategorie".
  const picker = page.getByRole('dialog', { name: 'Zielkategorie wählen' });
  const merge = page.getByRole('dialog', { name: 'Zusammenführen' });
  const status = merge.getByTestId('merge-status');
  await expect(picker.getByRole('button', { name: 'Neue Kategorie' })).toHaveCount(0);
  await picker.getByRole('combobox').fill('Ausgaben > Haus');
  await picker.getByRole('combobox').press('Enter');
  await expect(picker).toBeVisible();
  await picker.getByRole('combobox').fill('Ausgaben > Internet');
  await picker.getByRole('combobox').press('Enter');
  await expect(status).toHaveText('Nicht mit sich selbst oder einer eigenen Unterkategorie.');
  await expect(merge.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await merge.getByTestId('merge-target').click();
  await picker.getByRole('combobox').fill('Ausgaben > Wohnen > Internet');
  await picker.getByRole('combobox').press('Enter');
  await expect(merge.getByTestId('merge-target')).toContainText('Ausgaben › Wohnen › Internet');
  await expect(status).toHaveText('Ändert 0 manuelle Zuordnungen und 1 Regel; „Internet“ gibt es danach nicht mehr.');
  await expect(merge.getByTestId('merge-sub')).toHaveCount(0);
  await merge.getByRole('button', { name: 'Speichern' }).click();
  await expect(merge).toBeHidden();
  // The screen follows to the target, which now holds both bookings.
  const into = page.getByRole('dialog', { name: 'Internet' });
  await expect(into).toContainText('Ausgaben › Wohnen › Internet');
  await expect(into.getByTestId('stat-tx')).toHaveCount(2);
  await into.getByRole('button', { name: 'Zurück' }).click();
  expect(await tree(page)).toEqual(['Ausgaben', '· Freizeit', '· Wohnen', 'Einnahmen']);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  expect(await tree(page)).toEqual(['Ausgaben', '· Freizeit', '· Internet', '· Wohnen', 'Einnahmen']);
});

test('"Zusammenführen" of a node: a sub-category of the same Name meets its namesake, the others come new; only known lines', async ({ page }) => {
  await openTree(page, false);
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await openCategory(page, 'Ausgaben › Wohnen');
  await page.getByRole('dialog', { name: 'Wohnen' }).getByRole('button', { name: 'Zusammenführen' }).click();
  const picker = page.getByRole('dialog', { name: 'Zielkategorie wählen' });
  const merge = page.getByRole('dialog', { name: 'Zusammenführen' });
  // A level without bookings of its own can be chosen: typed, or by its name in the boxes; the search finds it.
  await picker.getByRole('combobox').fill('Freizeit');
  await expect(picker.getByRole('list', { name: 'Kategorien' }).getByTestId('category-option').first()).toHaveText('Ausgaben › Freizeit');
  await picker.getByRole('combobox').fill('Ausgaben');
  // A box above: the list doesn't repeat it, its name chooses it and its "›" opens it (Vincent, 2026-12-10).
  await expect(picker.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Ausgaben', exact: true })).toBeVisible();
  await expect(picker.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Ebene öffnen: Ausgaben' })).toBeVisible();
  await expect(picker.getByRole('list', { name: 'Kategorien' }).getByTestId('category-option').filter({ hasText: /^Ausgaben$/ })).toHaveCount(0);
  await picker.getByRole('combobox').press('Enter');
  await expect(merge.getByTestId('merge-target')).toContainText('Ausgaben');
  await expect(merge.getByTestId('merge-sub')).toHaveText(['Internet Ausgaben › Internet', 'Miete Ausgaben › Miete neu', 'Strom Ausgaben › Strom neu']);
  await expect(merge.getByTestId('merge-status')).toHaveText('Ändert 0 manuelle Zuordnungen und 3 Regeln; „Wohnen“ gibt es danach nicht mehr.');
  const before = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').length;
  await merge.getByRole('button', { name: 'Speichern' }).click();
  await expect(merge).toBeHidden();
  await page.getByRole('dialog', { name: 'Ausgaben' }).getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  expect(await tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Kino', '·· Sport', '·· Streaming', '· Internet', '· Miete', '· Strom', 'Einnahmen', '· Gehalt']);
  await expect(statRow(page, 'Internet').getByTestId('stat-value')).toHaveText('−25,00 €');
  // One step of the line types "Verschieben" writes (format 3 stays).
  const lines = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').slice(before).map((l) => JSON.parse(l) as { type: string; action: string; v: number });
  expect(new Set(lines.map((l) => l.action)).size).toBe(1);
  expect([...new Set(lines.map((l) => l.type))].sort()).toEqual(['rule']);
  expect(lines.every((l) => l.v === LOG)).toBe(true);
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  expect(await tree(page)).toEqual(ALL);
});

test('"Verschieben" offers an Oberkategorie that has sub-categories: typed, or by its name in the boxes', async ({ page }) => {
  // Vincent, 2026-12-08: "Medien", made new for "Abos", was then not offered for "Internet", only "Ausgaben › Medien › Abos".
  await openTree(page, false);
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await openCategory(page, 'Ausgaben › Internet');
  await page.getByRole('dialog', { name: 'Internet' }).getByRole('button', { name: 'Verschieben' }).click();
  const picker = page.getByRole('dialog', { name: 'Oberkategorie wählen' });
  const move = page.getByRole('dialog', { name: 'Verschieben' });
  const field = picker.getByRole('combobox');
  const offers = picker.getByRole('list', { name: 'Kategorien' }).getByTestId('category-option');
  await field.fill('Ausgaben > Medien');
  await picker.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(move.getByTestId('move-next')).toHaveText('Ausgaben › Medien › Internet');
  await move.getByRole('button', { name: 'Speichern' }).click();
  await expect(move).toBeHidden();
  await page.getByRole('dialog', { name: 'Internet' }).getByRole('button', { name: 'Zurück' }).click();
  // Now "Kino" below the new "Medien": typed, the level comes first and Enter takes it.
  await page.getByRole('button', { name: 'Aufklappen: Freizeit' }).click();
  await openCategory(page, 'Ausgaben › Freizeit › Kino');
  await page.getByRole('dialog', { name: 'Kino' }).getByRole('button', { name: 'Verschieben' }).click();
  await field.fill('Medien');
  await expect(offers).toHaveText(['Ausgaben › Medien', 'Ausgaben › Medien › Internet']);
  await field.press('Enter');
  await expect(move.getByTestId('move-parent')).toContainText('Ausgaben › Medien');
  await expect(move.getByTestId('move-next')).toHaveText('Ausgaben › Medien › Kino');
  // Its whole path is no "Neue Kategorie".
  await move.getByTestId('move-parent').click();
  await field.fill('Ausgaben > Medien');
  await expect(picker.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  const levels = picker.getByRole('group', { name: 'Ebene' });
  await expect(levels.getByRole('button', { name: 'Medien', exact: true })).toBeVisible();
  await expect(offers).toHaveText(['Ausgaben › Medien › Internet']);
  await picker.getByRole('button', { name: 'Oberste Ebene' }).click();
  await expect(move.getByTestId('move-parent')).toContainText('Oberste Ebene');
  // Through the boxes: its name chooses a level that has sub-categories (Vincent, 2026-12-10); "›" opens it, and the
  // path above names the open level, nothing below repeats it.
  await move.getByTestId('move-parent').click();
  await levels.getByRole('button', { name: 'Ebene öffnen: Ausgaben' }).click();
  await levels.getByRole('button', { name: 'Ebene öffnen: Medien' }).click();
  await expectLevel(picker, ['Ausgaben', 'Medien']);
  await expect(levels.getByRole('button', { name: /Medien/ })).toHaveCount(0);
  await toLevel(picker, 'Ausgaben');
  await levels.getByRole('button', { name: 'Medien', exact: true }).click();
  await expect(move.getByTestId('move-next')).toHaveText('Ausgaben › Medien › Kino');
  await move.getByRole('button', { name: 'Speichern' }).click();
  await expect(move).toBeHidden();
  await page.getByRole('dialog', { name: 'Kino' }).getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  // "Kino" left "Freizeit"; the new "Medien" holds "Internet" and "Kino".
  expect(await tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Sport', '·· Streaming', '· Medien', '·· Internet', '·· Kino', '· Wohnen', '·· Internet', '·· Miete', '·· Strom', 'Einnahmen', '· Gehalt']);
});

test('"Verschieben" opens the whole tree, a grip left of every category instead of the arrow; nothing moves, sums stay', async ({ page }) => {
  await openTree(page, false);
  // Without the mode: no grip, the tree as it was left.
  await expect(page.locator('[data-grip]')).toHaveCount(0);
  expect(await tree(page)).toEqual(['Ausgaben', 'Einnahmen']);
  const name = page.getByTestId('stat-row').first().locator('.name');
  const before = (await name.boundingBox())!;
  const sort = page.getByRole('button', { name: 'Verschieben', exact: true });
  const width = (await sort.boundingBox())!.width;
  await sort.click();
  await expect(sort).toHaveAttribute('aria-pressed', 'true');
  expect((await sort.boundingBox())!.width).toBe(width);
  expect(await tree(page)).toEqual(ALL);
  await expect(page.locator('[data-grip]')).toHaveCount(ALL.length);
  await expect(page.getByRole('button', { name: /^(Auf|Zu)klappen: / })).toHaveCount(0);
  expect(await name.boundingBox()).toEqual(before);
  const grip = (await statRow(page, 'Ausgaben').getByRole('button', { name: 'Verschieben: Ausgaben' }).boundingBox())!;
  expect(grip.x + grip.width).toBeLessThanOrEqual(before.x);
  await expect(statRow(page, 'Ausgaben').getByTestId('stat-value')).toHaveText('−91,00 €');
  await expect(page.getByRole('navigation', { name: 'Ansichten' })).toHaveAttribute('inert');
  // Escape ends it, and the tree is as before; a category moved into a closed one opens its way.
  await page.keyboard.press('Escape');
  await expect(sort).toHaveAttribute('aria-pressed', 'false');
  expect(await tree(page)).toEqual(['Ausgaben', 'Einnahmen']);
  await sort.click();
  await dragCategory(page, 'Strom', statRow(page, 'Internet').first(), 0.3);
  await expect.poll(() => tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Kino', '·· Sport', '·· Streaming', '·· Strom', '· Internet', '· Wohnen', '·· Internet', '·· Miete', 'Einnahmen', '· Gehalt']);
  await sort.click();
  expect(await tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Kino', '·· Sport', '·· Streaming', '·· Strom', '· Internet', '· Wohnen', 'Einnahmen']);
  await expect(page.locator('[data-grip]')).toHaveCount(0);
  // The back gesture ends it too.
  await sort.click();
  await page.goBack();
  await expect(sort).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('navigation', { name: 'Ansichten' })).not.toHaveAttribute('inert');
});

test('"Alle aufklappen" and "Alle zuklappen"; the export holds exactly the rows shown', async ({ page }) => {
  await openTree(page, false);
  const expand = page.getByRole('button', { name: 'Alle aufklappen' });
  const collapse = page.getByRole('button', { name: 'Alle zuklappen' });
  // The path of every category row in the CSV (after period, mode, income, expenses, a blank line and the heads).
  const exported = async () => {
    // By position: for 2 s the button shows a check instead of its name.
    const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('.export').getByRole('button').first().click()]);
    const text = await (await csv.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
    return text.split('\r\n').slice(6).filter(Boolean).map((l) => l.split(';')[2]);
  };
  // Nothing open: only the top categories, each with its own total (Vincent, 2026-12-08).
  expect(await tree(page)).toEqual(['Ausgaben', 'Einnahmen']);
  await expect(collapse).toBeDisabled();
  expect(await exported()).toEqual(['Ausgaben', 'Einnahmen']);
  const width = (await expand.boundingBox())!.width;
  const name = page.getByTestId('stat-row').first().locator('.name');
  const before = (await name.boundingBox())!;
  await expand.click();
  expect(await tree(page)).toEqual(ALL);
  await expect(expand).toBeDisabled();
  await expect(collapse).toBeEnabled();
  // Text and width stay; nothing above the tree moves.
  expect((await expand.boundingBox())!.width).toBe(width);
  expect(await name.boundingBox()).toEqual(before);
  const all = ['Ausgaben', 'Ausgaben › Freizeit', 'Ausgaben › Freizeit › Kino', 'Ausgaben › Freizeit › Sport', 'Ausgaben › Freizeit › Streaming', 'Ausgaben › Internet', 'Ausgaben › Wohnen', 'Ausgaben › Wohnen › Internet', 'Ausgaben › Wohnen › Miete', 'Ausgaben › Wohnen › Strom', 'Einnahmen', 'Einnahmen › Gehalt'];
  expect(await exported()).toEqual(all);
  // One closed again by its own arrow: its sub-categories leave the view and the export, its own row stays.
  await page.getByRole('button', { name: 'Zuklappen: Wohnen' }).click();
  await expect(expand).toBeEnabled();
  expect(await exported()).toEqual(all.filter((p) => !p.startsWith('Ausgaben › Wohnen › ')));
  await collapse.click();
  expect(await tree(page)).toEqual(['Ausgaben', 'Einnahmen']);
  await expect(collapse).toBeDisabled();
  // In "Verschieben" the whole tree is open anyway: both are greyed out, and the export holds every row.
  await page.getByRole('button', { name: 'Verschieben', exact: true }).click();
  await expect(expand).toBeDisabled();
  await expect(collapse).toBeDisabled();
  expect(await exported()).toEqual(all);
  await page.keyboard.press('Escape');
  await expect(expand).toBeEnabled();
});

// "Nur unterste Ebene" (Vincent, 2026-12-11): a switch in the export box; the file then holds only the leaves, whatever
// is open, and every export marks its rows with "Unterste Ebene" TRUE/FALSE (a closed category with sub-categories FALSE).
test('"Nur unterste Ebene" exports only the leaves, whatever is open; every row says whether it is one', async ({ page }) => {
  await openTree(page, false);
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('.export').getByRole('button').first().click()]);
    const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
    return { name: file.suggestedFilename(), lines: text.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean) };
  };
  const leaves = page.getByRole('switch', { name: 'Nur unterste Ebene' });
  await expect(leaves).toHaveAttribute('aria-checked', 'false');
  // Off: what is shown, with the new last column; the closed top categories have sub-categories, so FALSE.
  let { name, lines } = await download();
  expect(name).toMatch(new RegExp(`^${today()} · Auswertung · \\d{4}-\\d\\d-\\d\\d bis \\d{4}-\\d\\d-\\d\\d\\.csv$`));
  expect(lines[4]).toBe('Kategorie;Ebene;Pfad;Summe;% Oberkategorie;% Einnahmen;Ø/Monat;Umsätze;Unterste Ebene');
  expect(lines.slice(5).map((l) => [l.split(';')[2], l.split(';').at(-1)])).toEqual([
    ['Ausgaben', 'FALSE'],
    ['Einnahmen', 'FALSE'],
  ]);
  // On: only the leaves at every depth, though nothing is open; the view stays as it is.
  const before = await tree(page);
  const box = (await page.locator('.export').getByRole('button').first().boundingBox())!;
  await leaves.click();
  await expect(leaves).toHaveAttribute('aria-checked', 'true');
  expect(await tree(page)).toEqual(before);
  expect(await page.locator('.export').getByRole('button').first().boundingBox()).toEqual(box);
  ({ name, lines } = await download());
  expect(name).toContain(`${today()} · Auswertung unterste Ebene · 20`);
  expect(lines[2]).toBe('Kategorien;Nur unterste Ebene');
  expect(lines[5]).toBe('Kategorie;Ebene;Pfad;Summe;% Oberkategorie;% Einnahmen;Ø/Monat;Umsätze;Unterste Ebene');
  const rows = lines.slice(6).map((l) => l.split(';'));
  expect(rows.map((r) => [r[2], r[1], r.at(-1)])).toEqual([
    ['Ausgaben › Freizeit › Kino', '3', 'TRUE'],
    ['Ausgaben › Freizeit › Sport', '3', 'TRUE'],
    ['Ausgaben › Freizeit › Streaming', '3', 'TRUE'],
    ['Ausgaben › Internet', '2', 'TRUE'],
    ['Ausgaben › Wohnen › Internet', '3', 'TRUE'],
    ['Ausgaben › Wohnen › Miete', '3', 'TRUE'],
    ['Ausgaben › Wohnen › Strom', '3', 'TRUE'],
    ['Einnahmen › Gehalt', '2', 'TRUE'],
  ]);
  // The leaves add up to Einnahmen and Ausgaben.
  const cents = (v: string) => Math.round(Number(v.replace(',', '.')) * 100);
  const total = cents(lines[3]!.split(';')[1]!) + cents(lines[4]!.split(';')[1]!);
  expect(rows.reduce((s, r) => s + cents(r[3]!), 0)).toBe(total);
  // Remembered per device, like the view's settings: back from another view it is still on.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await expect(page.getByRole('switch', { name: 'Nur unterste Ebene' })).toHaveAttribute('aria-checked', 'true');
});

test('a category is dragged into another branch: it stands there by its Name, its rule follows, one step', async ({ page }) => {
  await openTree(page);
  expect(await tree(page)).toEqual(ALL);
  // While dragging, the gap shows where it lands.
  await dragCategory(page, 'Miete', statRow(page, 'Kino'), 0.3, 0, true);
  await expect(page.getByTestId('drop-slot')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.getByTestId('drop-slot')).toHaveCount(0);
  await expect.poll(() => tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Kino', '·· Miete', '·· Sport', '·· Streaming', '· Internet', '· Wohnen', '·· Internet', '·· Strom', 'Einnahmen', '· Gehalt']);
  // The rule giving it moved along: its booking is still on it.
  await expect(statRow(page, 'Miete').getByTestId('stat-value')).toHaveText('−10,00 €');
  const log = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  const step = log.filter((e) => e.action === log.at(-1).action);
  expect(step.map((e) => [e.type, e.category])).toEqual([['rule', 'Ausgaben › Freizeit › Miete']]);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect.poll(() => tree(page)).toEqual(ALL);
});

test('dragging on its level is refused with the reason (Vincent, 2026-12-29: always by Name); sideways chooses the level', async ({ page }) => {
  await openTree(page);
  const alert = page.getByRole('alert');
  // Put back where it was: nothing happens, no message.
  await dragCategory(page, 'Sport', statRow(page, 'Sport'), 0.6);
  await expect(page.getByTestId('drop-slot')).toHaveCount(0);
  await expect(alert).toHaveCount(0);
  await dragCategory(page, 'Streaming', statRow(page, 'Sport'), 0.2);
  await expect(alert).toContainText('Kategorien stehen immer alphabetisch. Ziehen ändert nur die Oberkategorie.');
  await alert.getByRole('button', { name: 'Schließen' }).click();
  expect(await tree(page)).toEqual(ALL);
  // Strom dragged below the last of Freizeit, at its own level, goes into it.
  await dragCategory(page, 'Strom', statRow(page, 'Internet').first(), 0.3);
  await expect.poll(() => tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Kino', '·· Sport', '·· Streaming', '·· Strom', '· Internet', '· Wohnen', '·· Internet', '·· Miete', 'Einnahmen', '· Gehalt']);
  // Sideways chooses the level: Kino below the last category of Freizeit, a step to the left, goes up to that level.
  await dragCategory(page, 'Kino', statRow(page, 'Internet').first(), 0.3, -40);
  await expect.poll(() => tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Sport', '·· Streaming', '·· Strom', '· Internet', '· Kino', '· Wohnen', '·· Internet', '·· Miete', 'Einnahmen', '· Gehalt']);
});

test('the grip moves a category out and in with ← and → and keeps the focus; a Name its new level has is refused', async ({ page }) => {
  await openTree(page);
  const grip = (name: string) => page.getByRole('button', { name: `Verschieben: ${name}`, exact: true });
  await grip('Streaming').focus();
  // ← out of Freizeit, to its place by Name; → back into the next category above that has sub-categories.
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => tree(page)).toEqual(['Ausgaben', '· Freizeit', '·· Kino', '·· Sport', '· Internet', '· Streaming', '· Wohnen', '·· Internet', '·· Miete', '·· Strom', 'Einnahmen', '· Gehalt']);
  await expect(grip('Streaming')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => tree(page)).toEqual(ALL);
  await expect(grip('Streaming')).toBeFocused();
  // "Ausgaben › Internet" exists: Internet of Wohnen can't go out to that level.
  await grip('Internet').last().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('alert')).toContainText('„Ausgaben › Internet“ gibt es schon.');
  expect(await tree(page)).toEqual(ALL);
});

test('Vorgänge stand below the other sub-categories, sorted by Name, and keep that place (Vincent, 2026-12-22)', async ({ page }) => {
  await openTree(page, true, [['Ausgaben › Freizeit › Sport', 'open'], ['Ausgaben › Freizeit › Kino', 'open']]);
  const freizeit = async () => (await tree(page)).slice(2, 5);
  await expect.poll(freizeit).toEqual(['·· Streaming', '·· Kino', '·· Sport']);
  const alert = page.getByRole('alert');
  await dragCategory(page, 'Sport', statRow(page, 'Streaming'), 0.2);
  await expect(alert).toContainText('Kategorien stehen immer alphabetisch.');
  await alert.getByRole('button', { name: 'Schließen' }).click();
  await expect.poll(freizeit).toEqual(['·· Streaming', '·· Kino', '·· Sport']);
  // Into another Oberkategorie it goes to its place there; a sub-category that comes to Freizeit stands above the Vorgänge.
  await dragCategory(page, 'Sport', statRow(page, 'Miete'), 0.2);
  await expect.poll(async () => (await tree(page)).slice(5, 10)).toEqual(['· Wohnen', '·· Internet', '·· Miete', '·· Strom', '·· Sport']);
  await dragCategory(page, 'Strom', statRow(page, 'Kino'), 0.8);
  await expect.poll(async () => (await tree(page)).slice(1, 5)).toEqual(['· Freizeit', '·· Streaming', '·· Strom', '·· Kino']);
});

test('"Nur Vorgänge" lists them with their path, by Oberkategorie, then by Name (Vincent, 2026-12-29)', async ({ page }) => {
  await openTree(page, false, [['Ausgaben › Wohnen › Internet', 'open'], ['Ausgaben › Freizeit › Sport', 'open'], ['Ausgaben › Freizeit › Kino', 'closed']]);
  await page.getByTestId('stats-vorgaenge').selectOption('all');
  await page.getByTestId('stats-only-vorgaenge').click();
  await expect(page.getByTestId('stat-row').locator('.name')).toHaveText(['Ausgaben › Freizeit › Kino', 'Ausgaben › Freizeit › Sport', 'Ausgaben › Wohnen › Internet']);
  // Only the Vorgang itself has its colour, the path stays plain.
  await expect(page.getByTestId('stat-row').locator('[data-vorgang]')).toHaveText(['Kino', 'Sport', 'Internet']);
  await expect(page.getByText('Letzte Buchung')).toHaveCount(0);
});

test('no name wraps while the window has room, and opening a category moves no value (Vincent, 2026-12-29)', async ({ page }) => {
  const phone = test.info().project.name !== 'laptop';
  // On the PC longer than 24rem; on the phone one that fits only without the arrows' empty column.
  await openTree(page, false, [['Ausgaben › Freizeit › Sport', 'open']], phone ? 'Einreichung 10' : 'Sommerurlaub mit der ganzen Familie auf Teneriffa');
  if (!phone) await page.setViewportSize({ width: 1600, height: 900 });
  const rows = page.getByTestId('stat-row');
  const wrapped = () => rows.locator('.name > span').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 30).map((e) => e.textContent));
  const right = () => page.getByTestId('stat-value').first().evaluate((e) => e.getBoundingClientRect().right);
  const before = await right();
  await page.getByTestId('expand-all').click();
  expect(await right()).toBe(before);
  expect(await wrapped()).toEqual([]);
  await expect(rows.filter({ hasText: 'Gehalt' }).getByTestId('stat-share')).toHaveText('100,0 %');
  await page.getByTestId('stats-only-vorgaenge').click();
  await expect(rows).toHaveCount(1);
  await expect.poll(wrapped).toEqual([]); // the width is measured a frame after the rows change
  // The value stays beside the name, on one line and inside the box.
  const [name, value, box] = await Promise.all([rows.locator('.name > span'), page.getByTestId('stat-value'), page.locator('.tree')].map((l) => l.boundingBox()));
  expect(value!.x).toBeGreaterThanOrEqual(name!.x + name!.width);
  expect(value!.x + value!.width).toBeLessThanOrEqual(box!.x + box!.width);
});

test('a year without a booking on 01.01. counts as a whole year (Vincent, 2026-12-22)', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  // Bookings from 10.01.2024 on: past the first week, but the statement's Zeitraum starts on 01.01.2024.
  const [head] = FIXTURE.toString().split('"01.01.26"');
  const row = (d: string) => `"${d}";"${d}";"Gebucht";"Kim Muster";"Laden";"Einkauf ${d}";"Ausgang";"DE1";"-10";"";"";"KR${d}"`;
  const csv = head + ['10.01.24', '15.06.25', '20.03.26'].map(row).join('\n') + '\n';
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByTestId('tx')).toHaveCount(3);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Letzte', async (s) => {
    await s.getByTestId('last-end').selectOption({ label: 'letztes vollständiges Jahr' });
  });
  await expect(page.getByTestId('period-dates')).toHaveText('01.01.2024 – 31.12.2025');
  await expect(page.getByTestId('period-note')).toHaveText('2 Jahre, weniger Daten vorhanden');
  await expect(page.getByTestId('expense')).toHaveText('−20,00 €');
});
