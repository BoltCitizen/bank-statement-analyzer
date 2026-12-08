import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, openWith, picker, choosePeriod, storeFiles } from './helpers';

// Vorgänge (Vincent, 2026-12-08): "Ausgaben · Urlaub · Teneriffa 2026" is marked as one, then closed when complete.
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
  // Opened before, the tree stays open.
  for (const name of ['Ausgaben', 'Urlaub']) {
    const show = rows.filter({ hasText: name }).first().getByRole('button', { name: `Aufklappen: ${name}` });
    await expect(rows.filter({ hasText: name }).first()).toBeVisible();
    if (await show.isVisible()) await show.click();
  }
  await rows.filter({ hasText: 'Teneriffa 2026' }).getByRole('button', { name: /Teneriffa 2026/ }).click();
  return page.getByRole('dialog', { name: 'Teneriffa 2026' });
}

/** The screen of "Urlaub", the Oberkategorie of the trip. */
async function openHoliday(page: Page) {
  await page.getByTestId('stat-row').filter({ hasText: 'Urlaub' }).getByRole('button', { name: /^1\.2\s*Urlaub/ }).click();
  return page.getByRole('dialog', { name: 'Urlaub' });
}

/** A box in whole pixels: text in its own span may be a hundredth of a pixel wider. */
const px = (b: { x: number; y: number; width: number; height: number } | null) => b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };

/** Marks the trip as a Vorgang and closes it ("Abschließen"); its screen closes. */
async function closeTrip(page: Page) {
  const screen = await openTrip(page);
  await screen.getByTestId('vorgang-switch').click();
  await expect(screen.getByTestId('vorgang-state')).toHaveText('offen');
  await screen.getByRole('button', { name: 'Abschließen' }).click();
  await expect(screen).toBeHidden();
  return screen;
}

test('a Vorgang is closed with "Abschließen": hidden in Auswertung, its sum stays in the Oberkategorie; "Vorgänge" shows it, one step', async ({ page }) => {
  let screen = await openTrip(page);
  const rows = page.getByTestId('stat-row');
  const urlaub = rows.filter({ hasText: 'Urlaub' });
  const before = await urlaub.getByTestId('stat-value').textContent();
  await expect(page.getByTestId('stats-vorgaenge')).toHaveCount(0); // no Vorgang yet
  // Only a Vorgang can be closed: the switch makes one, open.
  await expect(screen.getByRole('button', { name: 'Abschließen' })).toBeDisabled();
  await expect(screen.getByTestId('vorgang-switch')).toHaveAttribute('aria-checked', 'false');
  // "Abschließen" stands right under the switch, not in the footer (Vincent, 2026-12-08: he did not find it there).
  await expect(screen.locator('footer').getByTestId('close-vorgang')).toHaveCount(0);
  const switchBox = (await screen.getByTestId('vorgang-switch').boundingBox())!;
  const closeBox = (await screen.getByTestId('close-vorgang').boundingBox())!;
  expect(closeBox.y - (switchBox.y + switchBox.height)).toBeGreaterThanOrEqual(0);
  expect(closeBox.y - (switchBox.y + switchBox.height)).toBeLessThan(24);
  await screen.getByTestId('vorgang-switch').click();
  await expect(screen.getByTestId('vorgang-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(screen.getByTestId('vorgang-state')).toHaveText('offen');
  await expect(screen.getByRole('button', { name: 'Abschließen' })).toBeEnabled();
  // Nothing moved when the state changed.
  expect(px(await screen.getByTestId('vorgang-switch').boundingBox())).toEqual(px(switchBox));
  expect(px(await screen.getByTestId('close-vorgang').boundingBox())).toEqual(px(closeBox));
  await expect(screen.locator('h1 [data-vorgang="open"]')).toHaveText('Teneriffa 2026');
  await screen.getByRole('button', { name: 'Zurück' }).click();
  // A Vorgang above an open one closes only after it (Vincent, 2026-12-08: nothing closed by mistake).
  let holiday = await openHoliday(page);
  await holiday.getByTestId('vorgang-switch').click();
  await expect(holiday.getByRole('button', { name: 'Abschließen' })).toBeDisabled();
  await expect(holiday.getByTestId('statcat-status')).toContainText('Abschließen geht erst, wenn alle Vorgänge darunter abgeschlossen sind.');
  await holiday.getByTestId('vorgang-switch').click();
  await expect(holiday.getByTestId('vorgang-switch')).toHaveAttribute('aria-checked', 'false');
  await holiday.getByRole('button', { name: 'Zurück' }).click();

  screen = await openTrip(page);
  await screen.getByRole('button', { name: 'Abschließen' }).click();
  await expect(screen).toBeHidden();
  // Not shown separately any more; Urlaub keeps the sum and has no sub-categories left to open.
  await expect(rows.filter({ hasText: 'Teneriffa' })).toHaveCount(0);
  await expect(urlaub.getByTestId('stat-value')).toHaveText(before!);
  await expect(urlaub.getByRole('button', { name: /^(Auf|Zu)klappen: Urlaub$/ })).toHaveCount(0);
  const log = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  expect(log.at(-1)).toMatchObject({ type: 'categoryVorgang', category: TRIP, state: 'closed', v: 3 });

  // "Vorgänge: Offene und abgeschlossene" puts it back into the tree, marked; its screen opens it again.
  await page.getByTestId('stats-vorgaenge').selectOption('all');
  const trip = rows.filter({ hasText: 'Teneriffa 2026' });
  await expect(trip.locator('[data-vorgang="closed"]')).toHaveText('Teneriffa 2026');
  // "Nur Vorgänge": just the Vorgänge, flat, with their last booking.
  await page.getByTestId('stats-only-vorgaenge').click();
  await expect(rows).toHaveCount(1);
  // A flat list: nothing to open or close.
  await expect(page.getByTestId('expand-all')).toBeDisabled();
  await expect(page.getByTestId('collapse-all')).toBeDisabled();
  await expect(trip.getByTestId('stat-last')).toHaveText(/^Letzte Buchung \d\d\.\d\d\.\d{4}$/);
  await trip.getByRole('button', { name: /Teneriffa 2026/ }).click();
  await expect(screen.getByTestId('vorgang-state')).toHaveText('abgeschlossen');
  await expect(screen.getByTestId('vorgang-switch')).toBeDisabled();
  const reopenBox = await screen.getByTestId('close-vorgang').boundingBox();
  await screen.getByRole('button', { name: 'Wieder öffnen' }).click();
  await expect(screen.getByTestId('vorgang-state')).toHaveText('offen');
  // The button keeps its place and width with the other text.
  expect(px(await screen.getByTestId('close-vorgang').boundingBox())).toEqual(px(reopenBox));
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(trip.locator('[data-vorgang="open"]')).toHaveText('Teneriffa 2026');
  // Rückgängig takes the step back: closed again.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(trip.locator('[data-vorgang="closed"]')).toHaveText('Teneriffa 2026');
  await page.getByTestId('stats-only-vorgaenge').click();
  await page.getByTestId('stats-vorgaenge').selectOption('open');
  await expect(rows.filter({ hasText: 'Teneriffa' })).toHaveCount(0);
});

test('lists mark a Vorgang, open or closed; "Manuell" offers a closed one only after "Abgeschlossene", a rule never', async ({ page }) => {
  // A Vorgang a rule leads to can't be closed (Vincent, 2026-12-08: "Regeln können nichts mehr in eine archivierte Unterkategorie schieben").
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await rows.filter({ hasText: 'Ausgaben' }).first().getByRole('button', { name: /^Aufklappen: Ausgaben$/ }).click();
  await rows.filter({ hasText: 'Wohnen' }).getByRole('button', { name: /Wohnen/ }).click();
  const wohnen = page.getByRole('dialog', { name: 'Wohnen' });
  await wohnen.getByTestId('vorgang-switch').click();
  await expect(wohnen.getByRole('button', { name: 'Abschließen' })).toBeDisabled();
  await expect(wohnen.getByTestId('statcat-status')).toContainText('Abschließen geht nicht, solange eine Regel hierher führt.');
  await wohnen.getByRole('button', { name: 'Zurück' }).click();

  // An open Vorgang in the list: the path above as usual, the Vorgang with its symbol in its own colour (not the grey
  // of a rule); in a narrow cell the path above gives way, the Vorgang stays whole.
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Umsätze' }).click();
  const tx = page.getByTestId('tx');
  const wohnenCell = tx.filter({ hasText: 'Wohnen' }).first().locator('[data-col="category"]');
  await expect(wohnenCell.locator('[data-vorgang="open"]')).toHaveText('Wohnen');

  await nav.getByRole('button', { name: 'Auswertung' }).click();
  await closeTrip(page);
  await nav.getByRole('button', { name: 'Umsätze' }).click();
  const cell = tx.first().locator('[data-col="category"]');
  await expect(cell).toHaveText(TRIP);
  await expect(cell.locator('[data-vorgang="closed"]')).toHaveText('Teneriffa 2026');
  const [cellColor, markColor, whole] = await cell.evaluate((el) => {
    const mark = el.querySelector('[data-vorgang]') as HTMLElement;
    return [getComputedStyle(el).color, getComputedStyle(mark).color, mark.scrollWidth <= mark.clientWidth];
  });
  expect(markColor).not.toBe(cellColor);
  expect(whole).toBe(true);
  // Open and closed differ at a glance (Vincent, 2026-12-08): each has its own symbol and its own colour.
  const icon = async (c: typeof cell) => c.locator('[data-vorgang] svg path').getAttribute('d');
  const color = async (c: typeof cell) => c.locator('[data-vorgang]').evaluate((el) => getComputedStyle(el).color);
  expect(await icon(cell)).not.toBe(await icon(wohnenCell));
  expect(await color(cell)).not.toBe(await color(wohnenCell));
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
  await expect(pick.getByTestId('archived-hint')).toHaveText('„Teneriffa 2026“ ist abgeschlossen. „Abgeschlossene“ zeigt es.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  await pick.getByTestId('show-archived').click();
  await pick.getByRole('list', { name: 'Kategorien' }).getByRole('button', { name: /Teneriffa 2026/ }).click();
  const dialog = categoryDialog(page);
  await expect(dialog.getByTestId('category-value').locator('[data-vorgang="closed"]')).toHaveText('Teneriffa 2026');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(tx.nth(1).locator('[data-col="category"]')).toHaveText(TRIP);

  // The rule editor has no chip: no rule leads into a closed Vorgang.
  await longPress(page, tx.nth(1).getByRole('button'));
  await (await barAction(page, 'Regel')).click();
  const list = page.getByRole('dialog', { name: /^Regel · / });
  if (await list.isVisible()) await list.getByRole('button', { name: 'Neue Regel' }).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await editor.getByTestId('category-field').click();
  await expect(pick.getByTestId('show-archived')).toHaveCount(0);
  await pick.getByLabel('Suche').fill('Ausgaben > Urlaub > Teneriffa 2026');
  await expect(pick.getByTestId('archived-hint')).toHaveText('„Teneriffa 2026“ ist abgeschlossen.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  // Below it neither.
  await pick.getByLabel('Suche').fill('Ausgaben > Urlaub > Teneriffa 2026 > Flug');
  await expect(pick.getByTestId('archived-hint')).toHaveText('„Teneriffa 2026“ ist abgeschlossen.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
});
