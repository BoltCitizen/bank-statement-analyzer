import { expect, test, type Page } from '@playwright/test';
import { barAction, categoryDialog, choosePeriod, deviceLine, longPress, openWith, picker } from './helpers';

/**
 * A Vorgang is a case, not a period (Vincent, 2026-12-12: of a Vorgang with three bills and two refunds, the two refunds,
 * both "Geprüft", were missing from its screen; they lay after the Zeitraum's end). Its screen and "Nur Vorgänge" take all
 * its bookings, whatever the Zeitraum; the tree keeps the Zeitraum.
 */
const head =
  '"Girokonto";"DE00 0000"\n"Zeitraum:";"01.11.2026 – 08.12.2026";\n"Kontostand vom 08.12.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const line = (d: string, who: string, what: string, type: string, amount: string, ref: string) =>
  `"${d}";"${d}";"Gebucht";"Kim Muster";"${who}";"${what}";"${type}";"DE00 0000";"${amount}";"";"";"${ref}"`;
const CSV = Buffer.from(
  head +
    [
      line('03.11.26', 'Praxis Muster', 'Rechnung 1', 'Ausgang', '-100', 'R1'),
      line('05.11.26', 'Labor Muster', 'Rechnung 2', 'Ausgang', '-50', 'R2'),
      line('07.11.26', 'Apotheke Muster', 'Rechnung 3', 'Ausgang', '-30', 'R3'),
      line('02.12.26', 'Kasse Muster', 'Erstattung 1', 'Eingang', '80', 'E1'),
      line('08.12.26', 'Kasse Muster', 'Erstattung 2', 'Eingang', '40', 'E2'),
    ].join('\n') +
    '\n',
);

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  const tx = page.getByTestId('tx');
  await expect(tx).toHaveCount(5);
  // All five into a new Vorgang, by hand; the two refunds checked.
  await longPress(page, tx.first().getByRole('button'));
  await longPress(page, tx.last().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  await picker(page).getByLabel('Suche').fill('Ausgaben > Gesundheit > Einreichung 1');
  await picker(page).getByRole('button', { name: 'Neuer Vorgang' }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(tx.filter({ hasText: 'Einreichung 1' })).toHaveCount(5);
  for (const name of ['Erstattung 1', 'Erstattung 2']) await tx.filter({ hasText: name }).getByTestId('check').click();
  await expect(tx.getByRole('checkbox', { checked: true })).toHaveCount(2);
  // Auswertung for November only: the refunds lie after it.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Von–Bis', async (screen) => {
    for (const [name, value] of [['Von', '01.11.2026'], ['Bis', '30.11.2026']] as const) {
      const field = screen.getByRole('textbox', { name });
      await field.fill(value);
      await field.blur();
    }
  });
  await expect(page.getByTestId('period-dates')).toHaveText('03.11.2026 – 30.11.2026'); // Von starts at the first booking
  const rows = page.getByTestId('stat-row');
  for (const name of ['Ausgaben', 'Gesundheit']) {
    const show = rows.filter({ hasText: name }).first().getByRole('button', { name: `Aufklappen: ${name}` });
    if (await show.isVisible()) await show.click();
  }
  return rows;
}

test('a Vorgang\'s screen shows all its bookings, whatever the Zeitraum; the tree and plain categories keep it', async ({ page }) => {
  const rows = await start(page);
  // The tree keeps the Zeitraum: only the November bills.
  const vorgang = rows.filter({ hasText: 'Einreichung 1' });
  await expect(vorgang.getByTestId('stat-value')).toHaveText('−180,00 €');
  await vorgang.getByRole('button', { name: /Einreichung 1/ }).click();
  const screen = page.getByRole('dialog', { name: 'Einreichung 1' });
  await expect(screen.getByTestId('stat-period')).toHaveText('Ganzer Vorgang · 03.11.2026–08.12.2026');
  await expect(screen.getByTestId('stat-tx')).toHaveCount(5);
  await expect(screen.getByTestId('stat-tx').filter({ hasText: 'Erstattung' })).toHaveCount(2);
  await expect(screen.getByTestId('stat-tx').getByRole('checkbox', { checked: true })).toHaveCount(2);
  await expect(screen.locator('.row.pair', { hasText: 'Umsätze' })).toContainText('5');
  await expect(screen.locator('.row.pair', { hasText: 'Summe' })).toContainText('−60,00 €');
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(screen).toHaveCount(0);

  // Its Oberkategorie is no Vorgang: the Zeitraum applies there.
  await rows.filter({ hasText: 'Gesundheit' }).first().getByRole('button', { name: /^1\.1\s*Gesundheit/ }).click();
  const above = page.getByRole('dialog', { name: 'Gesundheit' });
  await expect(above.getByTestId('stat-period')).toHaveText('03.11.2026–30.11.2026');
  await expect(above.getByTestId('stat-tx')).toHaveCount(3);
  await above.getByRole('button', { name: 'Zurück' }).click();
});

test('"Nur Vorgänge" shows whole Vorgänge: their sum and last booking, whatever the Zeitraum', async ({ page }) => {
  const rows = await start(page);
  await page.getByTestId('stats-only-vorgaenge').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByTestId('stat-value')).toHaveText('−60,00 €');
  await expect(rows.first().getByTestId('stat-last')).toHaveText('Letzte Buchung 08.12.2026');
  await rows.first().getByRole('button', { name: /Einreichung 1/ }).click();
  await expect(page.getByRole('dialog', { name: 'Einreichung 1' }).getByTestId('stat-tx')).toHaveCount(5);
});
