import { expect, test } from '@playwright/test';
import { barAction, choosePeriod, columnFilter, deviceLine, mark, openWith, picker, toLevel } from './helpers';

// On each level "Sonstige" stands last of the categories, then the Vorgänge, one named "Sonstige" last (Vincent, 2026-12-30).
const CATS = ['Ausgaben › Sonstige', 'Ausgaben › Urlaub', 'Ausgaben › Auto', 'Ausgaben › Umzug 2026'];
const ORDER = ['Auto', 'Urlaub', 'Sonstige', 'Umzug 2026'];
const line = (seq: number, o: object) => JSON.stringify({ v: 5, id: `handy:${seq}`, device: 'handy', seq, ts: '2026-01-01T10:00:03.000Z', action: `handy:${seq}`, ...o }) + '\n';
const LOG =
  deviceLine('handy', 'Handy') +
  CATS.map((c, i) => line(i + 2, { type: 'rule', rule: `r_${i}`, when: `verwendungszweck contains "Xq${i}zz"`, category: c, comment: '', pos: i })).join('') +
  line(9, { type: 'categoryVorgang', category: 'Ausgaben › Umzug 2026', state: 'open' });
const CSV = Buffer.from(
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n' +
    CATS.map((_, i) => `"0${i + 1}.03.26";"0${i + 1}.03.26";"Gebucht";"Kim Muster";"Laden ${i}";"Xq${i}zz Kauf";"Ausgang";"DE10${i}";"-1${i},00";"";"";"KR${i}"`).join('\n') +
    '\n',
);

test('"Sonstige" stands below the categories and above the Vorgänge: in Kategorien, "Kategorie wählen", the Kategorie filter and a list sorted by Kategorie either way', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  const tx = page.getByTestId('tx');
  await expect(tx).toHaveCount(4);

  // The list sorted by Kategorie, and that column's filter.
  for (const [way, want] of [['Aufsteigend', ORDER], ['Absteigend', ['Urlaub', 'Auto', 'Sonstige', 'Umzug 2026']]] as const) {
    const filter = await columnFilter(page, page, 'category', 'Kategorie');
    await filter.getByRole('radio', { name: way }).click();
    if (way === 'Aufsteigend') await expect(filter.getByRole('list', { name: 'Werte' }).getByRole('button')).toHaveText(['Ausgaben', ...ORDER].map((n) => new RegExp(n)));
    await filter.getByRole('button', { name: 'Schließen' }).click();
    await expect(filter).toBeHidden();
    await expect(tx).toHaveText(want.map((n) => new RegExp(n)));
  }

  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Kategorien' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await rows.first().getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await expect(rows).toHaveText(['Ausgaben', ...ORDER].map((n) => new RegExp(n)));

  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await mark(tx.first().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  const pick = picker(page);
  await toLevel(pick, 'Ausgaben');
  const names = await pick.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: new RegExp(`^(${ORDER.join('|')})$`) }).allTextContents();
  expect(names.map((n) => n.trim())).toEqual(ORDER);
});
