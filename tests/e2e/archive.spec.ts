import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, openWith, picker, choosePeriod, storeFiles } from './helpers';

// Archiving a finished sub-category (Vincent, 2026-12-08): "Ausgaben · Urlaub · Teneriffa 2026".
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = JSON.stringify({ id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben · Wohnen', comment: '', pos: 0 }) + '\n';
const TRIP = 'Ausgaben · Urlaub · Teneriffa 2026';

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  // The card payment goes to the trip, by hand.
  await longPress(page, page.getByTestId('tx').first().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  await picker(page).getByLabel('Suche').fill('Ausgaben > Urlaub > Teneriffa 2026');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx').first()).toContainText(TRIP);
});

async function openTrip(page: Page) {
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await rows.filter({ hasText: 'Ausgaben' }).first().getByRole('button', { name: /zeigen: Ausgaben/ }).click();
  await rows.filter({ hasText: 'Urlaub' }).getByRole('button', { name: /zeigen: Urlaub/ }).click();
  await rows.filter({ hasText: 'Teneriffa 2026' }).getByRole('button', { name: /Teneriffa 2026/ }).click();
  return page.getByRole('dialog', { name: 'Teneriffa 2026' });
}

/** The screen of "Urlaub", the Oberkategorie of the trip. */
async function openHoliday(page: Page) {
  await page.getByTestId('stat-row').filter({ hasText: 'Urlaub' }).getByRole('button', { name: /^1\.2\s*Urlaub/ }).click();
  return page.getByRole('dialog', { name: 'Urlaub' });
}

test('"Archivieren" hides a sub-category in Auswertung, its sum stays in the Oberkategorie; "Archivierte" shows it, one step', async ({ page }) => {
  const screen = await openTrip(page);
  const rows = page.getByTestId('stat-row');
  const urlaub = rows.filter({ hasText: 'Urlaub' });
  const before = await urlaub.getByTestId('stat-value').textContent();
  await expect(page.getByTestId('stats-archived')).toHaveCount(0); // nothing archived yet
  await screen.getByRole('button', { name: 'Zurück' }).click();
  // A node only once all below it are archived (Vincent, 2026-12-08: nothing archived by mistake).
  let holiday = await openHoliday(page);
  await expect(holiday.getByRole('button', { name: 'Archivieren' })).toBeDisabled();
  await expect(holiday.getByTestId('statcat-status')).toContainText('Archivieren geht erst, wenn alle Unterkategorien archiviert sind.');
  await holiday.getByRole('button', { name: 'Zurück' }).click();
  await rows.filter({ hasText: 'Teneriffa 2026' }).getByRole('button', { name: /Teneriffa 2026/ }).click();
  await screen.getByRole('button', { name: 'Archivieren' }).click();
  await expect(screen).toBeHidden();
  // Not shown separately any more; Urlaub keeps the sum and has no sub-categories left to open.
  await expect(rows.filter({ hasText: 'Teneriffa' })).toHaveCount(0);
  await expect(urlaub.getByTestId('stat-value')).toHaveText(before!);
  await expect(urlaub.getByRole('button', { name: /zeigen: Urlaub|verbergen: Urlaub/ })).toHaveCount(0);
  // Now Urlaub could be archived too.
  holiday = await openHoliday(page);
  await expect(holiday.getByRole('button', { name: 'Archivieren' })).toBeEnabled();
  await expect(holiday.getByTestId('statcat-status')).not.toContainText('Archivieren');
  await holiday.getByRole('button', { name: 'Zurück' }).click();
  // The log line Vincent saw before it was built.
  const log = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  expect(log.at(-1)).toMatchObject({ type: 'categoryArchive', category: TRIP, archived: true, v: 3 });

  // "Archivierte" puts it back into the tree, marked; its screen takes the archiving back.
  // Urlaub stays open as it was.
  await page.getByTestId('stats-archived').click();
  const trip = rows.filter({ hasText: 'Teneriffa 2026' });
  await expect(trip.locator('[data-archived]')).toHaveText('Teneriffa 2026');
  await trip.getByRole('button', { name: /Teneriffa 2026/ }).click();
  await expect(screen.locator('h1 [data-archived]')).toHaveText('Teneriffa 2026');
  await screen.getByRole('button', { name: 'Archivierung aufheben' }).click();
  await expect(screen).toBeHidden();
  await expect(trip.locator('[data-archived]')).toHaveCount(0);
  // Rückgängig takes the step back: archived again.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(trip.locator('[data-archived]')).toHaveText('Teneriffa 2026');
  await page.getByTestId('stats-archived').click();
  await expect(rows.filter({ hasText: 'Teneriffa' })).toHaveCount(0);
});

test('lists mark an archived category; "Manuell" offers it only after "Archivierte", a rule never', async ({ page }) => {
  const screen = await openTrip(page);
  await screen.getByRole('button', { name: 'Archivieren' }).click();
  await expect(screen).toBeHidden();
  // A category a rule leads to can't be archived (Vincent, 2026-12-08: "Regeln können nichts mehr in eine archivierte Unterkategorie schieben").
  const rows = page.getByTestId('stat-row');
  await rows.filter({ hasText: 'Wohnen' }).getByRole('button', { name: /Wohnen/ }).click();
  const wohnen = page.getByRole('dialog', { name: 'Wohnen' });
  await expect(wohnen.getByRole('button', { name: 'Archivieren' })).toBeDisabled();
  await expect(wohnen.getByTestId('statcat-status')).toContainText('Archivieren geht nicht, solange eine Regel hierher führt.');
  await wohnen.getByRole('button', { name: 'Zurück' }).click();

  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  const tx = page.getByTestId('tx');
  // Marked in the list: the active part as usual, the archived part with the archive symbol in its own colour (not
  // the grey of a rule); in a narrow cell the active part gives way, the archived part stays whole.
  const cell = tx.first().locator('[data-col="category"]');
  await expect(cell).toHaveText(TRIP);
  await expect(cell.locator('[data-archived]')).toHaveText('Teneriffa 2026');
  const [cellColor, archColor, whole] = await cell.evaluate((el) => {
    const arch = el.querySelector('[data-archived]') as HTMLElement;
    return [getComputedStyle(el).color, getComputedStyle(arch).color, arch.scrollWidth <= arch.clientWidth];
  });
  expect(archColor).not.toBe(cellColor);
  expect(whole).toBe(true);
  // A double-click on the column's edge fits it: then nothing of the path is cut (the symbol and hidden parts count).
  await page.getByTestId('resize-category').dblclick();
  await expect
    .poll(() => cell.evaluate((el) => [...el.querySelectorAll('[data-fit] > *')].every((p) => p.scrollWidth <= p.clientWidth)))
    .toBe(true);

  // "Manuell": not offered; typed, it is named and never made new; the chip shows it.
  await longPress(page, tx.nth(1).getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  const pick = picker(page);
  await pick.getByLabel('Suche').fill('Teneriffa 2026');
  await expect(pick.getByRole('list', { name: 'Kategorien' }).getByRole('button')).toHaveCount(0);
  await expect(pick.getByTestId('archived-hint')).toHaveText('„Teneriffa 2026“ ist archiviert. „Archivierte“ zeigt sie.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  await pick.getByTestId('show-archived').click();
  await pick.getByRole('list', { name: 'Kategorien' }).getByRole('button', { name: /Teneriffa 2026/ }).click();
  const dialog = categoryDialog(page);
  await expect(dialog.getByTestId('category-value').locator('[data-archived]')).toHaveText('Teneriffa 2026');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(tx.nth(1).locator('[data-col="category"]')).toHaveText(TRIP);

  // The rule editor has no chip: no rule leads into an archived category.
  await longPress(page, tx.nth(1).getByRole('button'));
  await (await barAction(page, 'Regel')).click();
  const list = page.getByRole('dialog', { name: /^Regel · / });
  if (await list.isVisible()) await list.getByRole('button', { name: 'Neue Regel' }).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await editor.getByTestId('category-field').click();
  await expect(pick.getByTestId('show-archived')).toHaveCount(0);
  await pick.getByLabel('Suche').fill('Ausgaben > Urlaub > Teneriffa 2026');
  await expect(pick.getByTestId('archived-hint')).toHaveText('„Teneriffa 2026“ ist archiviert.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  // Below it neither.
  await pick.getByLabel('Suche').fill('Ausgaben > Urlaub > Teneriffa 2026 > Flug');
  await expect(pick.getByTestId('archived-hint')).toHaveText('„Teneriffa 2026“ ist archiviert.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
});
