import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { choosePeriod, deviceLine, openWith } from './helpers';

// Vincent (2026-12-16): "Unter Kategorien, ich wähle eine Subkategorie aus, kann sie aber nicht zum Vorgang machen".
// A level in two spellings ("Ausgaben › Wohnen" from an older line, "ausgaben › wohnen › Strom") showed twice in
// Auswertung, and the screen of the category below the second spelling greyed "Vorgang" and "Name ändern" out.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const line = (seq: number, o: object, v = 4) =>
  JSON.stringify({ v, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, ...o }) + '\n';

test('a level in two spellings is one category: one row in Auswertung, the category below can become a Vorgang', async ({ page }) => {
  const log =
    deviceLine('handy', 'Handy') +
    line(2, { type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben · Wohnen', comment: '', pos: 0 }, 3) +
    line(3, { type: 'rule', rule: 'r_b', when: 'betrag < 0', category: 'ausgaben › wohnen › Strom', comment: '', pos: 1 });
  await openWith(page, { 'log/handy.jsonl': log }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  for (const name of ['Ausgaben', 'Wohnen']) {
    const show = rows.filter({ hasText: name }).first().getByRole('button', { name: `Aufklappen: ${name}` });
    if (await show.isVisible()) await show.click();
  }
  await expect(rows.filter({ hasText: /^\s*ausgaben/i })).toHaveCount(1);
  await expect(rows.filter({ hasText: /^\s*wohnen/i })).toHaveCount(1);
  await rows.filter({ hasText: 'Strom' }).getByRole('button', { name: /Strom/ }).click();
  const screen = page.getByRole('dialog', { name: 'Strom' });
  await expect(screen.getByRole('button', { name: 'Name ändern' })).toBeEnabled();
  const vorgang = screen.getByTestId('vorgang-switch');
  await expect(vorgang).toBeEnabled();
  await vorgang.click();
  await expect(vorgang).toHaveAttribute('aria-checked', 'true');
});
