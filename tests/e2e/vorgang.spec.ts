import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, mark, openWith, picker, choosePeriod, storeFiles } from './helpers';

// Vorgänge (Vincent, 2026-12-08): "Ausgaben › Urlaub › Teneriffa 2026" is marked as one, then closed when complete.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben › Wohnen', comment: '', pos: 0 }) + '\n';
const TRIP = 'Ausgaben › Urlaub › Teneriffa 2026';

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
  await page.getByTestId('stat-row').filter({ hasText: 'Urlaub' }).getByRole('button', { name: /^Urlaub/ }).click();
  return page.getByRole('dialog', { name: 'Urlaub' });
}

/** Marks the trip as a Vorgang and closes it (switch "Abgeschlossen"); its screen closes. */
async function closeTrip(page: Page) {
  const screen = await openTrip(page);
  await screen.getByTestId('vorgang-switch').click();
  await expect(screen.getByTestId('vorgang-switch')).toHaveAttribute('aria-checked', 'true');
  await screen.getByTestId('closed-switch').click();
  await expect(screen).toBeHidden();
  return screen;
}

test('a Vorgang is closed with the switch "Abgeschlossen": hidden in Auswertung, its sum stays in the Oberkategorie; "Vorgänge" shows it, one step', async ({ page }) => {
  let screen = await openTrip(page);
  const rows = page.getByTestId('stat-row');
  const urlaub = rows.filter({ hasText: 'Urlaub' });
  const before = await urlaub.getByTestId('stat-value').textContent();
  await expect(page.getByTestId('stats-vorgaenge')).toHaveCount(0); // no Vorgang yet
  // Two switches, one under the other (Vincent, 2026-12-08): "Vorgang" makes one, open; "Abgeschlossen" closes it.
  const closed = screen.getByRole('switch', { name: 'Abgeschlossen' });
  await expect(closed).toBeDisabled();
  await expect(closed).toHaveAttribute('aria-checked', 'false');
  await expect(screen.getByRole('switch', { name: 'Vorgang' })).toHaveAttribute('aria-checked', 'false');
  const switchBox = (await screen.getByTestId('vorgang-switch').boundingBox())!;
  const closeBox = (await closed.boundingBox())!;
  expect(closeBox.y).toBeGreaterThan(switchBox.y + switchBox.height);
  expect(closeBox.x).toBe(switchBox.x);
  await screen.getByTestId('vorgang-switch').click();
  await expect(screen.getByTestId('vorgang-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(closed).toBeEnabled();
  await expect(screen.getByTestId('vorgang-why')).toHaveCount(0); // nothing keeps it from closing
  // Nothing moved when the state changed.
  expect(await screen.getByTestId('vorgang-switch').boundingBox()).toEqual(switchBox);
  expect(await closed.boundingBox()).toEqual(closeBox);
  await expect(screen.locator('h1 [data-vorgang="open"]')).toHaveText('Teneriffa 2026');
  await screen.getByRole('button', { name: 'Zurück' }).click();
  // A Vorgang above an open one closes only after it (Vincent, 2026-12-08: nothing closed by mistake).
  let holiday = await openHoliday(page);
  await holiday.getByTestId('vorgang-switch').click();
  await expect(holiday.getByTestId('closed-switch')).toBeDisabled();
  // Why, right under it, leading there (Vincent, 2026-12-08: "Abschließen ist ausgegraut. Warum?"); back returns here.
  const why = holiday.getByTestId('vorgang-why');
  await expect(why).toHaveText('Abschließen geht erst, wenn der Vorgang „Teneriffa 2026“ darunter abgeschlossen ist.');
  await why.getByRole('button', { name: '„Teneriffa 2026“' }).click();
  await expect(screen).toBeVisible();
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(holiday).toBeVisible();
  await holiday.getByTestId('vorgang-switch').click();
  await expect(holiday.getByTestId('vorgang-switch')).toHaveAttribute('aria-checked', 'false');
  await holiday.getByRole('button', { name: 'Zurück' }).click();

  screen = await openTrip(page);
  await screen.getByTestId('closed-switch').click();
  await expect(screen).toBeHidden();
  // Not shown separately any more; Urlaub keeps the sum and has no sub-categories left to open.
  await expect(rows.filter({ hasText: 'Teneriffa' })).toHaveCount(0);
  await expect(urlaub.getByTestId('stat-value')).toHaveText(before!);
  await expect(urlaub.getByRole('button', { name: /^(Auf|Zu)klappen: Urlaub$/ })).toHaveCount(0);
  const log = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  expect(log.at(-1)).toMatchObject({ type: 'categoryVorgang', category: TRIP, state: 'closed', v: 5 });

  // "Vorgänge: Alle" puts it back into the tree, marked; its screen opens it again.
  await page.getByTestId('stats-vorgaenge').selectOption('all');
  const trip = rows.filter({ hasText: 'Teneriffa 2026' });
  await expect(trip.locator('[data-vorgang="closed"]')).toHaveText('Teneriffa 2026');
  // The bar above the tree (Vincent, 2026-12-22): every control as high and round as the next, on a wide window in one line.
  const view = page.viewportSize()!;
  if (view.width >= 600) await page.setViewportSize({ width: 1920, height: 1000 });
  const bar = await page.locator('.bar').evaluate((el) =>
    [...el.querySelectorAll('select, button')].map((c) => ({ top: Math.round(c.getBoundingClientRect().top), height: c.getBoundingClientRect().height, radius: getComputedStyle(c).borderRadius })),
  );
  expect(bar).toHaveLength(6);
  expect(new Set(bar.map((c) => `${c.height} ${c.radius}`)).size).toBe(1);
  if (view.width >= 600) expect(new Set(bar.map((c) => c.top)).size).toBe(1);
  await page.setViewportSize(view);
  // "Nur Vorgänge": just the Vorgänge, flat, with their last booking.
  await page.getByTestId('stats-only-vorgaenge').click();
  await expect(rows).toHaveCount(1);
  // A flat list: nothing to open or close.
  await expect(page.getByTestId('expand-all')).toBeDisabled();
  await expect(page.getByTestId('collapse-all')).toBeDisabled();
  await expect(trip.getByTestId('stat-last')).toHaveText(/^Letzte Buchung \d\d\.\d\d\.\d{4}$/);
  await trip.getByRole('button', { name: /Teneriffa 2026/ }).click();
  await expect(screen.getByTestId('closed-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(screen.getByTestId('vorgang-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(screen.getByTestId('vorgang-switch')).toBeDisabled();
  // Switched off, it is open again; the screen stays.
  await screen.getByTestId('closed-switch').click();
  await expect(screen.getByTestId('closed-switch')).toHaveAttribute('aria-checked', 'false');
  await expect(screen.getByTestId('vorgang-switch')).toBeEnabled();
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
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await rows.filter({ hasText: 'Ausgaben' }).first().getByRole('button', { name: /^Aufklappen: Ausgaben$/ }).click();
  await rows.filter({ hasText: 'Wohnen' }).getByRole('button', { name: /Wohnen/ }).click();
  const wohnen = page.getByRole('dialog', { name: 'Wohnen' });
  await wohnen.getByTestId('vorgang-switch').click();
  // A rule leading here doesn't block (Vincent, 2026-12-08): closing asks first, see the test below.
  await expect(wohnen.getByTestId('closed-switch')).toBeEnabled();
  await expect(wohnen.getByTestId('vorgang-why')).toHaveCount(0);
  await wohnen.getByRole('button', { name: 'Zurück' }).click();

  // An open Vorgang in the list: the path above as usual, the Vorgang in its own colour, no symbol (not the grey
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
  // Open and closed differ at a glance by colour only (Vincent, 2026-12-19: no check box), in colours used for nothing
  // else: not the expenses' red, the income's green, the app's blue or the text's.
  await expect(cell.locator('[data-vorgang] svg')).toHaveCount(0);
  await expect(wohnenCell.locator('[data-vorgang] svg')).toHaveCount(0);
  const color = async (c: typeof cell) => c.locator('[data-vorgang]').evaluate((el) => getComputedStyle(el).color);
  const open = await color(wohnenCell);
  const closed = await color(cell);
  expect(closed).not.toBe(open);
  const taken = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const probe = document.createElement('span');
    document.body.append(probe);
    const rgb = (v: string) => ((probe.style.color = css.getPropertyValue(v)), getComputedStyle(probe).color);
    const out = ['--md-error', '--amount-income', '--md-primary', '--md-on-surface', '--md-on-surface-variant', '--md-outline'].map(rgb);
    probe.remove();
    return out;
  });
  for (const c of taken) expect([open, closed]).not.toContain(c);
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
  await expect(pick.getByRole('list', { name: 'Kategorien' }).getByTestId('category-option')).toHaveCount(0);
  await expect(pick.getByTestId('archived-hint')).toHaveText('„Teneriffa 2026“ ist abgeschlossen. „Abgeschlossene“ zeigt es.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  await pick.getByTestId('show-archived').click();
  await pick.getByRole('list', { name: 'Kategorien' }).getByTestId('category-option').filter({ hasText: 'Teneriffa 2026' }).click();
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

test('closing a Vorgang that a rule leads to asks; "Löschen und abschließen" deletes the rule, its transactions stay as manual ones, one step', async ({ page }) => {
  // Vincent, 2026-12-08: "Ich kann abschließen, aber dann … wird [die Regel] gelöscht", choice 2 with a question.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await rows.filter({ hasText: 'Ausgaben' }).first().getByRole('button', { name: /^Aufklappen: Ausgaben$/ }).click();
  await rows.filter({ hasText: 'Wohnen' }).getByRole('button', { name: /Wohnen/ }).click();
  const wohnen = page.getByRole('dialog', { name: 'Wohnen' });
  await wohnen.getByTestId('vorgang-switch').click();
  const before = (await storeFiles(page))['log/handy.jsonl']!;
  await wohnen.getByTestId('closed-switch').click();
  const question = page.getByRole('dialog', { name: '„Wohnen“ abschließen?' });
  await expect(question).toHaveText(/Regel 1 führt hierher\. Abschließen löscht sie; die 4 Umsätze, die sie zuordnen, bleiben, wo sie sind, manuell zugeordnet\./);
  // "Abbrechen" changes nothing, nor does Escape.
  await question.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(question).toBeHidden();
  await expect(wohnen.getByTestId('closed-switch')).toHaveAttribute('aria-checked', 'false');
  expect((await storeFiles(page))['log/handy.jsonl']).toBe(before);
  await wohnen.getByTestId('closed-switch').click();
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(wohnen).toBeVisible();
  expect((await storeFiles(page))['log/handy.jsonl']).toBe(before);

  await wohnen.getByTestId('closed-switch').click();
  // On the PC Ctrl+Enter confirms, like every dialog's primary button (its letter L, "Löschen").
  if (test.info().project.name === 'laptop') {
    await expect(question.getByRole('button', { name: 'Löschen und abschließen' })).toHaveAttribute('aria-keyshortcuts', 'Control+Enter L');
    await page.keyboard.press('Control+Enter');
  } else await question.getByRole('button', { name: 'Löschen und abschließen' }).click();
  await expect(question).toBeHidden();
  await expect(wohnen).toBeHidden();
  await expect(rows.filter({ hasText: 'Wohnen' })).toHaveCount(0);
  const log = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  const step = log.filter((l) => l.action === log.at(-1).action);
  expect(step.filter((l) => l.type === 'categorize')).toHaveLength(4);
  expect(step.filter((l) => l.type === 'categorize').every((l) => l.category === 'Ausgaben › Wohnen')).toBe(true);
  expect(step.find((l) => l.type === 'rule')).toMatchObject({ rule: 'r_a', deleted: true });
  expect(step.at(-1)).toMatchObject({ type: 'categoryVorgang', category: 'Ausgaben › Wohnen', state: 'closed' });
  // The transactions keep their category, now set by hand.
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Umsätze' }).click();
  const wohnenRows = page.getByTestId('tx').filter({ hasText: 'Wohnen' });
  await expect(wohnenRows).toHaveCount(4);
  await expect(wohnenRows.locator('[data-vorgang="closed"]')).toHaveCount(4);
  // One step: Rückgängig brings the rule back and opens the Vorgang again.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(wohnenRows.locator('[data-vorgang="open"]')).toHaveCount(4);
  await nav.getByRole('button', { name: 'Regeln' }).click();
  await expect(page.getByTestId('rule-nr')).toHaveCount(1);
});

test('the rule editor makes a new Vorgang too: "Neuer Vorgang" in "Kategorie wählen", saved with the rule', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  const line = dialog.getByTestId('cond-input');
  await line.fill('Contract');
  await line.press('Enter');
  await dialog.getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill('Ausgaben > Urlaub > Mallorca 2027');
  await picker(page).getByTestId('new-vorgang').click();
  await expect(dialog.getByTestId('category-value').locator('[data-vorgang="open"]')).toHaveText('Mallorca 2027');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('rule').filter({ hasText: 'Mallorca 2027' }).locator('[data-vorgang="open"]')).toHaveText('Mallorca 2027');
  const log = (await storeFiles(page))['log/handy.jsonl']!;
  const lines = log.trim().split('\n').map((l) => JSON.parse(l) as { type: string; category?: string; state?: string; action: string });
  const mark = lines.find((l) => l.type === 'categoryVorgang' && l.category === 'Ausgaben › Urlaub › Mallorca 2027');
  expect(mark?.state).toBe('open');
  // One step with the rule.
  expect(lines.find((l) => l.type === 'rule' && l.category === 'Ausgaben › Urlaub › Mallorca 2027')?.action).toBe(mark?.action);
});

test('the switches work during a selection and end it (Vincent, 2026-12-16: "die TAs sind dann automatisch abgewählt")', async ({ page }) => {
  const screen = await openTrip(page);
  await mark(screen.getByTestId('stat-tx').first().getByRole('button').first());
  await expect(screen.getByText('1 ausgewählt')).toBeVisible();
  const vorgang = screen.getByTestId('vorgang-switch');
  await expect(vorgang).toBeEnabled();
  await vorgang.click();
  await expect(vorgang).toHaveAttribute('aria-checked', 'true');
  await expect(screen.getByText('1 ausgewählt')).toHaveCount(0);
  await mark(screen.getByTestId('stat-tx').first().getByRole('button').first());
  await expect(screen.getByTestId('closed-switch')).toBeEnabled();
});

// Vincent, 2026-12-26: "Sonstige" could not be closed because of an open Vorgang below it that had no bookings.
const line = (seq: number, e: object) => JSON.stringify({ v: 5, id: `handy:${seq}`, device: 'handy', seq, ts: '2026-01-01T10:00:03.000Z', action: `handy:${seq}`, ...e }) + '\n';
for (const [name, below] of [
  ['left over from an older step', ''],
  ['there only through a rule', line(4, { type: 'rule', rule: 'r_b', when: 'verwendungszweck contains "Nirgends"', category: 'Ausgaben › Wohnen › Leer', comment: '', pos: 1 })],
] as const) {
  test(`an open Vorgang without bookings, ${name}, doesn't keep the one above it from closing`, async ({ page }) => {
    const vorgang = line(3, { type: 'categoryVorgang', category: 'Ausgaben › Wohnen › Leer', state: 'open' });
    await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule + vorgang + below }, 'handy');
    await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
    await expect(page.getByTestId('tx')).toHaveCount(5);
    await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
    await choosePeriod(page, 'Alles');
    const rows = page.getByTestId('stat-row');
    await rows.filter({ hasText: 'Ausgaben' }).first().getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
    await rows.filter({ hasText: 'Wohnen' }).getByRole('button', { name: /^Wohnen/ }).click();
    const wohnen = page.getByRole('dialog', { name: 'Wohnen' });
    await wohnen.getByTestId('vorgang-switch').click();
    await expect(wohnen.getByTestId('closed-switch')).toBeEnabled();
    await expect(wohnen.getByTestId('vorgang-why')).toHaveCount(0);
    // The rules leading there are asked about as always, the empty one's too.
    await wohnen.getByTestId('closed-switch').click();
    await page.getByRole('button', { name: 'Löschen und abschließen' }).click();
    await expect(wohnen).toBeHidden();
    await page.getByTestId('stats-vorgaenge').selectOption('all');
    await expect(rows.locator('[data-vorgang="closed"]')).toHaveText('Wohnen');
    const log = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
    expect(log.filter((e) => e.type === 'categoryVorgang' && e.category.endsWith('Leer')).at(-1)).toMatchObject({ state: null });
  });
}
