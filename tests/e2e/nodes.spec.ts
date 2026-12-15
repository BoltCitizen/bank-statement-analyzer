import { expect, test } from '@playwright/test';
import { barAction, choosePeriod, deviceLine, mark, openWith, picker } from './helpers';

// Knoten and leaves look different wherever a category is shown (Vincent, 2026-12-14: "was ist Node, was ist Leaf"):
// a Knoten carries the tree symbol in its own colour; a category with only Vorgänge below looks like a leaf.
const CATS = ['Ausgaben · Wohnen · Miete', 'Ausgaben · Wohnen · Strom', 'Ausgaben · Lebensmittel', 'Ausgaben · Urlaub · Teneriffa 2026'];
let seq = 1;
const line = (o: object) => {
  seq++;
  return JSON.stringify({ id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `handy:${seq}`, ...o }) + '\n';
};
const log = () => {
  seq = 1;
  return (
    deviceLine('handy', 'Handy') +
    CATS.map((c, i) => line({ type: 'rule', rule: `r_${i}`, when: `verwendungszweck contains "Xq${i}zz"`, category: c, comment: '', pos: i })).join('') +
    line({ type: 'categoryVorgang', category: 'Ausgaben · Urlaub · Teneriffa 2026', state: 'open', v: 3 })
  );
};
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const CSV = Buffer.from(HEAD + CATS.map((_, i) => `"0${i + 1}.03.26";"0${i + 1}.03.26";"Gebucht";"Kim Muster";"Laden ${i}";"Xq${i}zz Kauf";"Ausgang";"DE10${i}";"-1${i},00";"";"";"KR${i}"`).join('\n') + '\n');

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': log() }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(page.getByTestId('tx')).toHaveCount(4);
});

test('"Kategorie wählen" marks Knoten, not leaves nor a category with only Vorgänge below', async ({ page }) => {
  await mark(page.getByTestId('tx').first().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  const deeper = picker(page).getByRole('group', { name: 'Ebene' });
  await expect(deeper.getByRole('button', { name: 'Ausgaben ›' }).locator('[data-node]')).toHaveCount(1);
  await deeper.getByRole('button', { name: 'Ausgaben ›' }).click();
  await expect(deeper.getByRole('button', { name: 'Wohnen ›' }).locator('[data-node]')).toHaveCount(1);
  await expect(deeper.getByRole('button', { name: 'Lebensmittel', exact: true }).locator('[data-node]')).toHaveCount(0);
  await expect(deeper.getByRole('button', { name: /^Urlaub/ }).locator('[data-node]')).toHaveCount(0);
  // The symbol stands in the chip's own colour, not the primary or the Vorgang colour.
  const color = await deeper.locator('[data-node]').first().evaluate((e) => getComputedStyle(e).color);
  const plain = await deeper.getByRole('button', { name: 'Lebensmittel', exact: true }).evaluate((e) => getComputedStyle(e).color);
  expect(color).not.toBe(plain);
});

test('the Auswertung tree marks Knoten the same way', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await expect(rows.filter({ hasText: 'Ausgaben' }).first().locator('[data-node]')).toHaveText('Ausgaben');
  const show = page.getByRole('button', { name: 'Alle aufklappen' });
  if (await show.isEnabled()) await show.click();
  await expect(page.locator('[data-key="Ausgaben · Wohnen"] [data-node]')).toHaveText('Wohnen');
  await expect(page.locator('[data-key="Ausgaben · Wohnen · Miete"] [data-node]')).toHaveCount(0);
  await expect(page.locator('[data-key="Ausgaben · Urlaub"] [data-node]')).toHaveCount(0);
});
