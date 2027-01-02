import { expect, test } from '@playwright/test';
import { barAction, categoryDialog, deviceLine, mark, openWith, picker, syntheticCsv } from './helpers';

// An Oberkategorie whose bookings all lie in closed Vorgänge stays in "Kategorie wählen" (Vincent, 2027-01-02: "3
// Durchlaufposten" was missing on the top level, only typing found it).
const CATS = ['1 Ausgaben › Auto', '2 Einnahmen › Gehalt', '3 Durchlaufposten › Auslagen › Hotel 2026', '4 Erstattungen › Arzt 2026'];
const line = (seq: number, o: object) => JSON.stringify({ v: 5, id: `handy:${seq}`, device: 'handy', seq, ts: '2026-01-01T10:00:03.000Z', action: `handy:${seq}`, ...o }) + '\n';
const LOG =
  deviceLine('handy', 'Handy') +
  CATS.map((c, i) => line(i + 2, { type: 'rule', rule: `r_${i}`, when: `verwendungszweck contains "Xq${i}zz"`, category: c, comment: '', pos: i })).join('') +
  line(8, { type: 'categoryVorgang', category: CATS[2], state: 'closed' }) +
  line(9, { type: 'categoryVorgang', category: CATS[3], state: 'closed' });

test('"Kategorie wählen" shows an Oberkategorie also when all Vorgänge below it are closed, and opens or chooses it', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(3) });
  const tx = page.getByTestId('tx');
  await expect(tx).toHaveCount(3);
  await mark(tx.first().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  const pick = picker(page);
  const level = pick.getByRole('group', { name: 'Ebene' });
  for (const c of CATS) await expect(level.getByRole('button', { name: new RegExp(`^${c.split(' › ')[0]}`) })).toBeVisible();

  // The closed Vorgang itself stays hidden until "Abgeschlossene".
  await level.getByRole('button', { name: 'Ebene öffnen: 4 Erstattungen' }).click();
  await expect(level.getByRole('button')).toHaveCount(0);
  await pick.getByTestId('show-archived').click();
  await expect(level.getByRole('button', { name: 'Arzt 2026', exact: true })).toBeVisible();
  await pick.getByTestId('show-archived').click();
  await page.keyboard.press('Escape');

  // Only Vorgänge below "Auslagen": it can be chosen, like one with open Vorgänge.
  await level.getByRole('button', { name: /^3 Durchlaufposten/ }).click();
  await level.getByRole('button', { name: 'Auslagen', exact: true }).click();
  await expect(pick).toBeHidden();
  await expect(categoryDialog(page)).toContainText('3 Durchlaufposten › Auslagen');
});
