import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, choosePeriod, columnFilter, deviceLine, openWith, syntheticCsv, touchHold, openFilters, closeFilters, filterMarks } from './helpers';

// "Alle Listen gleich" (Vincent, 2026-12-07): every transaction list is the same table with the same head row and functions.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name });

async function sameTable(list: Locator) {
  // "Regel" (the rule's Name or "Manuell", Vincent 2026-12-07) is shown by default on wide windows; the phone can add it in "Tabelle".
  const wide = list.page().viewportSize()!.width >= 600;
  // "Geprüft" (Vincent, 2026-12-08) comes first everywhere, the phone too.
  const keys = wide ? ['checked', 'date', 'party', 'purpose', 'amount', 'category', 'rule', 'comment'] : ['checked', 'date', 'party', 'purpose', 'amount', 'category', 'comment'];
  const heads = wide ? ['Geprüft', 'Datum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Regel', 'Kommentar'] : ['Geprüft', 'Datum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Kommentar'];
  await expect(list.getByTestId('check').first()).toBeVisible();
  await expect(list.getByRole('button', { name: 'Tabelle' })).toHaveCount(1);
  await expect(list.getByRole('columnheader')).toHaveText(heads.map((h) => new RegExp(`^${h}`)));
  for (const key of keys) await expect(list.getByTestId(`resize-${key}`)).toHaveCount(1);
  // No funnel in the headers (Vincent, 2026-12-11): the header itself opens sorting and filter.
  await expect(list.getByRole('button', { name: /^Filter / })).toHaveCount(0);
  // On the PC a click sorts and Alt+↓ (or a double click) opens the column's screen (Vincent, 2026-12-16), a tap on the phone.
  const amount = list.getByTestId('th-amount').getByRole('button', { name: 'Betrag' });
  if (wide) await expect(amount).toHaveAttribute('aria-keyshortcuts', 'Alt+ArrowDown');
  else await expect(amount).toHaveAttribute('aria-haspopup', 'dialog');
}

/** Scrolls to the end of the list "Umsätze": its own box on the PC (Vincent, 2026-12-11), the page on the phone. */
const toEnd = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-testid="tx-list"] .scroll')!;
    box.scrollTo(0, box.scrollHeight);
    window.scrollTo(0, document.documentElement.scrollHeight);
  });

test('every list has the same table; each list filters its own rows', async ({ page }, info) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await sameTable(page.getByTestId('tx-list'));

  // Kategorisieren: a filter here leaves Umsätze alone.
  await nav(page, 'Kategorisieren').click();
  const group = page.getByTestId('group-tx-list');
  await sameTable(group);
  await expect(group.getByRole('checkbox', { name: 'Alle markieren' })).toHaveCount(1);
  const filter = await columnFilter(page, group, 'amount', 'Betrag');
  await filter.getByLabel('Betrag ab in €').fill('100000');
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(await openFilters(page, group)).toHaveText('Betrag: ab 100.000,00 €');
  await closeFilters(page);
  await expect(group.getByTestId('shown-count')).toHaveText('0 von 4');
  await expect(group.getByText('Kein Umsatz passt zu den Filtern.')).toBeVisible();
  await nav(page, 'Umsätze').click();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await expect(filterMarks(page)).toHaveCount(0);

  // Regel-Editor: "Betroffene Umsätze".
  await nav(page, 'Kategorisieren').click();
  await (await openFilters(page, group)).getByRole('button', { name: 'Filter entfernen: Betrag' }).click();
  await closeFilters(page);
  await page.getByRole('checkbox', { name: 'Alle markieren' }).click();
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Regel' }).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  if (info.project.name === 'phone') await editor.getByRole('button', { name: /Betroffene Umsätze/ }).click(); // open beside the fields on wide windows
  await sameTable(editor.getByTestId('rule-tx-list'));
  // "Tabelle" opens above the editor, back closes only it.
  await editor.getByTestId('rule-tx-list').getByRole('button', { name: 'Tabelle' }).click();
  await expect(page.getByRole('dialog', { name: 'Tabelle' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Tabelle' })).toBeHidden();
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Schließen' }).click();

  // Auswertung.
  await nav(page, 'Auswertung').click();
  await choosePeriod(page, 'Alles');
  await page.getByTestId('stat-row').first().getByRole('button').first().click(); // Ohne Kategorie
  await page.getByTestId('stat-row').nth(1).getByRole('button').first().click(); // · Ausgaben, its bookings on their own screen
  await sameTable(page.getByRole('dialog', { name: 'Ausgaben' }).getByTestId('stat-tx-list'));
  await page.getByRole('dialog', { name: 'Ausgaben' }).getByRole('button', { name: 'Zurück' }).click();
});

test('widening a column keeps the other columns; the table grows and scrolls sideways', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'drags the column edge with the mouse');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  const list = page.getByTestId('tx-list');
  const width = async (key: string) => (await list.getByTestId(`th-${key}`).boundingBox())!.width;
  const scroll = list.locator('.scroll');
  const overflow = () => scroll.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  const others = { date: await width('date'), purpose: await width('purpose'), comment: await width('comment') };

  const drag = async (dx: number) => {
    const h = (await list.getByTestId('resize-party').boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 + dx, h.y + h.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  const partyBefore = await width('party');
  await drag(300);
  await expect.poll(() => width('party')).toBeGreaterThan(partyBefore + 250);
  for (const [key, w] of Object.entries(others)) expect(Math.abs((await width(key)) - w)).toBeLessThan(2);
  await expect.poll(overflow).toBeGreaterThan(200);

  // Narrower again: the others still keep theirs, the table fills the window without scrolling.
  await drag(-300);
  await expect.poll(() => width('party')).toBeLessThan(partyBefore + 50);
  for (const [key, w] of Object.entries(others)) expect(Math.abs((await width(key)) - w)).toBeLessThan(2);
  await expect.poll(overflow).toBeLessThanOrEqual(0);

  // Kategorisieren has the same widths: the layout is shared.
  const party = await width('party');
  await nav(page, 'Kategorisieren').click();
  const group = page.getByTestId('group-tx-list');
  await expect(group.getByTestId('th-party')).toBeVisible();
  expect(Math.abs((await group.getByTestId('th-party').boundingBox())!.width - party)).toBeLessThan(2);
});

test('a tap marks and unmarks; "Details" shows the one marked and keeps it; on the PC a double click opens it too', async ({ page }, info) => {
  // Vincent, 2026-12-08 (chosen over Material's "a tap opens"): in this app one marks almost always.
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(5);
  const phone = info.project.name === 'phone';
  // On the PC a click with Ctrl marks and unmarks one row like the phone's tap (Vincent, 2026-12-13).
  const tap = (l: Locator) => (phone ? l.tap() : l.click({ modifiers: ['ControlOrMeta'] }));
  const row = rows.nth(1).getByRole('button');
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });

  await tap(row);
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(details).toBeHidden();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await (await barAction(page, 'Details')).click();
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Schließen' }).click();
  await expect(row).toHaveAttribute('aria-pressed', 'true'); // the selection stays
  await tap(row);
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect(bar).toHaveCount(0);

  if (phone) {
    // No double tap on the phone: two taps mark and unmark, nothing opens.
    await row.tap();
    await row.tap();
    await expect(row).toHaveAttribute('aria-pressed', 'false');
    await expect(details).toBeHidden();
    return;
  }
  // PC, like a file explorer (Vincent, 2026-12-13): a click selects only that row, also out of a selection.
  await tap(rows.nth(3).getByRole('button'));
  await tap(rows.nth(4).getByRole('button'));
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await row.click();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await row.click(); // the only selected one stays
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  // A double click opens the details of the one row its first click selected (Vincent, 2026-12-13).
  await tap(rows.nth(3).getByRole('button'));
  await rows.nth(4).getByRole('button').dblclick();
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Schließen' }).click();
  await expect(rows.nth(4).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  // A long press of the mouse is a plain click (a mouse has no long press): only that row, no range.
  await tap(rows.nth(3).getByRole('button'));
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await rows.nth(4).getByRole('button').hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
});

test('tap the first row, long-press the last: everything between is marked (Vincent, 2026-12-10)', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the finger: the PC selects like a file explorer (next test)');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(40) });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(40);
  const row = (i: number) => rows.nth(i).getByRole('button');
  const tap = (i: number) => row(i).tap();
  const hold = (i: number) => touchHold(page, row(i));
  const marked = () => rows.evaluateAll((els) => els.flatMap((e, i) => (e.querySelector('button.tx')?.getAttribute('aria-pressed') === 'true' ? [i] : [])));
  const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
  const end = () => page.keyboard.press('Escape'); // ends the selection, like the back gesture

  // Without a selection a long press marks only the pressed row.
  await hold(5);
  await expect.poll(marked).toEqual([5]);
  await end();
  await expect.poll(marked).toEqual([]);

  // Tap the first, long-press the last: both and everything between; nothing opens.
  await tap(2);
  await hold(7);
  await expect.poll(marked).toEqual(span(2, 7));
  await expect(page.getByTestId('selected-count')).toHaveText('6');
  await expect(page.getByRole('dialog', { name: 'Umsatz' })).toBeHidden();
  // A long press only ever marks: on a marked row (the range from the last one, 7, is marked already) nothing changes.
  await hold(4);
  await expect.poll(marked).toEqual(span(2, 7));
  // Upwards, from the row tapped last; what is marked elsewhere stays.
  await tap(14);
  await hold(11);
  await expect.poll(marked).toEqual([...span(2, 7), ...span(11, 14)]);
  // A row taken out by a tap is the anchor too.
  await tap(13);
  await expect.poll(marked).toEqual([...span(2, 7), 11, 12, 14]);
  await hold(16);
  await expect.poll(marked).toEqual([...span(2, 7), ...span(11, 16)]);

  // The anchor goes with the selection: after it ends, a long press marks only the pressed row again.
  await end();
  await hold(9);
  await expect.poll(marked).toEqual([9]);
});

test('PC: a click selects only that row, Ctrl+click one more, Shift+click the range from the anchor (Vincent, 2026-12-13)', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'the mouse');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(40) });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(40);
  const row = (i: number) => rows.nth(i).getByRole('button');
  const marked = () => rows.evaluateAll((els) => els.flatMap((e, i) => (e.querySelector('button.tx')?.getAttribute('aria-pressed') === 'true' ? [i] : [])));
  const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
  const ctrl = { modifiers: ['ControlOrMeta' as const] };
  const shift = { modifiers: ['Shift' as const] };

  // "Wenn ich auf eine TA klicke, und dann auf eine andere, sollen nicht beide ausgewählt sein, sondern nur die zweite."
  await row(2).click();
  await row(5).click();
  await expect.poll(marked).toEqual([5]);
  // Shift: from the anchor (5) to the clicked row, nothing else; a second Shift+click moves the same range's end.
  await row(9).click(shift);
  await expect.poll(marked).toEqual(span(5, 9));
  await row(3).click(shift);
  await expect.poll(marked).toEqual(span(3, 5));
  // Ctrl takes one in or out and becomes the anchor.
  await row(12).click(ctrl);
  await expect.poll(marked).toEqual([...span(3, 5), 12]);
  await row(4).click(ctrl);
  await expect.poll(marked).toEqual([3, 5, 12]);
  // Ctrl+Shift adds the range from the anchor (4, taken out) and keeps the rest.
  await row(1).click({ modifiers: ['ControlOrMeta', 'Shift'] });
  await expect.poll(marked).toEqual([...span(1, 5), 12]);
  // Shift alone replaces it all with the range.
  await row(6).click(shift);
  await expect.poll(marked).toEqual(span(4, 6));
  // Nothing opens, nothing moves on.
  await expect(page.getByRole('dialog', { name: 'Umsatz' })).toBeHidden();
  // The anchor goes with the selection: after it ends, Shift+click selects only the clicked row.
  await page.keyboard.press('Escape');
  await expect.poll(marked).toEqual([]);
  await row(8).click(shift);
  await expect.poll(marked).toEqual([8]);
  // Ctrl+click on the last one ends the selection.
  await row(8).click(ctrl);
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
});

test('Kommentar: a symbol per source; its filter narrows by source and ticked notes; "Regel" shows "Manuell"', async ({ page }, info) => {
  // Vincent, 2026-12-08: only the follow-ups noted "Nuts"; a short note like "V" must not hit everything with a v.
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(5);
  const follow = async (i: number, text: string) => {
    await rows.nth(i).getByRole('button').click();
    await (await barAction(page, 'Nachverfolgen')).click();
    const form = page.getByRole('dialog', { name: /Bearbeiten · 1/ });
    await form.getByLabel('Nachverfolgen', { exact: true }).fill(text);
    await form.getByRole('button', { name: 'Speichern' }).click();
    await expect(form).toBeHidden();
  };
  await follow(1, 'Nuts');
  await follow(2, 'V');
  await follow(3, 'Nuts');
  // A manual category with a Kommentar that holds a v.
  await rows.nth(4).getByRole('button').click();
  await (await barAction(page, 'Manuell')).click();
  await page.getByRole('dialog', { name: 'Kategorie wählen' }).getByLabel('Suche').fill('#Wohnen');
  await page.getByRole('dialog', { name: 'Kategorie wählen' }).getByLabel('Suche').press('Enter');
  const manual = page.getByRole('dialog', { name: /^Bearbeiten · / });
  await manual.getByLabel('Kommentar', { exact: true }).fill('Vertrag');
  await manual.getByRole('button', { name: 'Speichern' }).click();
  await expect(manual).toBeHidden();
  const note = rows.nth(4).locator('[data-col="comment"]');
  await expect(note).toHaveText('Vertrag');
  await expect(note.getByRole('img', { name: 'Kommentar' })).toHaveCount(1); // the transaction's own (Vincent, 2026-12-17)
  await expect(rows.nth(1).locator('[data-col="comment"]').getByRole('img', { name: 'Nachverfolgen' })).toHaveCount(1);
  if (info.project.name === 'laptop') await expect(rows.nth(4).locator('[data-col="rule"]')).toHaveText('Manuell'); // symbol and word

  const filter = await columnFilter(page, page, 'comment', 'Kommentar');
  await expect(filter.getByLabel('Enthält')).not.toBeFocused(); // mostly ticked: no keyboard
  await filter.getByRole('group', { name: 'Quelle' }).getByRole('button', { name: 'Nachverfolgen' }).click();
  const notes = filter.getByRole('list', { name: 'Notizen' }).getByRole('button');
  await expect(notes).toHaveText(['Nuts2', 'V1']); // most used first, with the count
  // Each note shows its source's symbol, as in the column (Vincent, 2026-12-18).
  await expect(notes.first().getByRole('img', { name: 'Nachverfolgen' })).toHaveCount(1);
  await notes.filter({ hasText: 'V' }).click();
  await expect(notes.filter({ hasText: 'V' })).toHaveAttribute('aria-pressed', 'true');
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(rows).toHaveCount(1); // only the follow-up "V", not "Vertrag" nor every v
  await expect(await openFilters(page, page)).toHaveText('Kommentar: Nachverfolgen, V');
  // The chip opens the filter alone (on the phone too, without the sorting).
  await (await openFilters(page, page)).getByRole('button', { name: 'Kommentar: Nachverfolgen, V' }).click();
  const again = page.getByRole('dialog', { name: 'Filter · Kommentar' });
  await again.getByRole('list', { name: 'Notizen' }).getByRole('button').filter({ hasText: 'V' }).click();
  await again.getByRole('list', { name: 'Notizen' }).getByRole('button').filter({ hasText: 'Nuts' }).click();
  await again.getByRole('button', { name: 'Schließen' }).click();
  await expect(rows).toHaveCount(2);
  // A source tapped twice is "ohne" (Vincent, 2026-12-17): only rows without a follow-up, whatever else they hold.
  await (await openFilters(page, page)).getByRole('button', { name: 'Kommentar: Nachverfolgen, Nuts' }).click();
  const without = page.getByRole('dialog', { name: 'Filter · Kommentar' });
  await without.getByRole('list', { name: 'Notizen' }).getByRole('button').filter({ hasText: 'Nuts' }).click();
  const fu = without.getByRole('group', { name: 'Quelle' }).getByRole('button', { name: 'Nachverfolgen' });
  await fu.click();
  await expect(without.getByRole('group', { name: 'Quelle' }).getByRole('button', { name: 'ohne Nachverfolgen' })).toHaveAttribute('data-state', 'without');
  await without.getByRole('button', { name: 'Schließen' }).click();
  await expect(await openFilters(page, page)).toHaveText('Kommentar: ohne Nachverfolgen');
  await closeFilters(page);
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({ hasText: 'Vertrag' })).toHaveCount(1); // its own comment doesn't matter
  for (const r of await rows.all()) await expect(r.locator('[data-col="comment"]').getByRole('img', { name: 'Nachverfolgen' })).toHaveCount(0);
});

test('Name and every text column list their values with a count to tick; choices show counts; lists hold only what the other filters leave (Vincent, 2026-12-18)', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(5);
  const filter = await columnFilter(page, page, 'party', 'Name');
  const values = filter.getByRole('list', { name: 'Werte' }).getByRole('button');
  await expect(values).toHaveText([/^landlord4$/i, 'Firma/Ausland1']); // case ignored, most used first
  await filter.getByLabel('Enthält').fill('ausl');
  await expect(values).toHaveText(['Firma/Ausland1']);
  await filter.getByLabel('Enthält').fill('');
  await values.filter({ hasText: 'Firma' }).click();
  await expect(values.filter({ hasText: 'Firma' })).toHaveAttribute('aria-pressed', 'true');
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(rows).toHaveCount(1);
  await expect(await openFilters(page, page)).toHaveText('Name: Firma/Ausland');
  await closeFilters(page);
  // A choice column counts its values too.
  const checked = await columnFilter(page, page, 'checked', 'Geprüft');
  // Only what the other filters leave, like Excel (Vincent, 2026-12-18): the Name filter keeps one row.
  await expect(checked.getByRole('list', { name: 'Werte' }).getByRole('button')).toHaveText(['Nein1']);
  await checked.getByRole('button', { name: 'Schließen' }).click();
  // Its own filter doesn't narrow its list: the other name can still be ticked.
  const again = await columnFilter(page, page, 'party', 'Name');
  await expect(again.getByRole('list', { name: 'Werte' }).getByRole('button')).toHaveText([/^landlord4$/i, 'Firma/Ausland1']);
  await again.getByRole('button', { name: 'Schließen' }).click();
});

test('PC: a table wider than its box scrolls sideways in that box, its bar at the box\'s bottom; ←/→ move it too', async ({ page }, info) => {
  // Vincent, 2026-12-08: "nicht nach rechts und links scrollen am Rechner". Since 2026-12-11 only the rows scroll on the PC,
  // in the list's own box, so its own scroll bars are at the box's edges and no bar of the window is needed.
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(300) });
  await expect(page.getByTestId('tx').first()).toBeVisible();
  if (info.project.name === 'phone') return void (await expect(page.getByTestId('tx-hbar')).toBeHidden()); // the phone swipes
  await expect(page.getByTestId('tx-hbar')).toHaveCount(0);
  await page.setViewportSize({ width: 800, height: 600 });
  const scroller = page.getByTestId('tx-list').locator('.scroll');
  await expect.poll(() => scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
  const bottom = async () => {
    const b = (await scroller.boundingBox())!;
    return Math.round(b.y + b.height);
  };
  expect(await bottom()).toBeLessThanOrEqual(600 - 16); // the box ends inside the window, not after the 300 rows
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800); // the window doesn't scroll sideways
  const left = () => scroller.evaluate((el) => el.scrollLeft);
  await page.getByTestId('tx').first().getByRole('button').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(left).toBeGreaterThan(0);
  // While selecting, the box ends above the selection's bar.
  await page.keyboard.press('Space');
  const actions = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(actions).toBeVisible();
  await expect.poll(bottom).toBeLessThanOrEqual(Math.round((await actions.boundingBox())!.y));
});

test('"An Bildschirm anpassen" in Tabelle fits the shown columns into the window, or says it can\'t', async ({ page }, info) => {
  // Vincent, 2026-12-08: the widths so that the shown columns just fit the screen, sensibly shared.
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  const phone = info.project.name === 'phone';
  if (!phone) await page.setViewportSize({ width: 1100, height: 600 }); // too narrow for the default widths, wide enough to fit (with "Geprüft")
  const scroller = page.getByTestId('tx-list').locator('.scroll');
  const over = () => scroller.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await over()).toBeGreaterThan(0);
  await page.getByTestId('tx-list').getByRole('button', { name: 'Tabelle' }).click();
  const table = page.getByRole('dialog', { name: 'Tabelle' });
  await table.getByRole('button', { name: 'An Bildschirm anpassen' }).click();
  if (phone) {
    // Six columns are too many for a phone: it says so, and the table still scrolls sideways.
    await expect(table.getByRole('status')).toHaveText('Passt nicht ganz: Die Tabelle scrollt seitlich.');
    return;
  }
  await expect(table.getByRole('status')).toHaveCount(0);
  await table.getByRole('button', { name: 'Schließen' }).click();
  await expect.poll(over).toBe(0);
  const free = await scroller.evaluate((el) => el.clientWidth - el.querySelector('.thead')!.scrollWidth);
  expect(free).toBeLessThan(16); // filled up to less than a rem
  await expect(page.getByTestId('tx-hbar')).toHaveCount(0);
});

test('nothing moves when a selection starts or ends (Vincent, 2026-12-07)', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  for (const [view, testid] of [['Umsätze', 'tx'], ['Kategorisieren', 'group-tx']] as const) {
    await nav(page, view).click();
    const row = page.getByTestId(testid).first();
    await expect(row).toBeVisible();
    const at = async () => {
      const b = (await row.boundingBox())!;
      return [Math.round(b.x), Math.round(b.y + (await page.evaluate(() => scrollY)))];
    };
    const before = await at();
    await page.getByTestId(`${testid}-list`).getByRole('checkbox', { name: 'Alle markieren' }).click();
    await expect(page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' })).toBeVisible();
    expect(await at()).toEqual(before);
    await page.getByTestId(`${testid}-list`).getByRole('checkbox', { name: 'Keine markieren' }).click();
    await expect(page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' })).toHaveCount(0);
    expect(await at()).toEqual(before);
  }
});

test('a long list builds its rows in steps; scrolling, End and A still reach all of them', async ({ page }, info) => {
  // Vincent, 2026-12-08: 5300 transactions took 10 to 15 s to show, because every row was built at once.
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(600) });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(200);
  // Scrolling towards the end builds the next rows before the end is reached.
  await expect(async () => {
    await toEnd(page);
    expect(await rows.count()).toBe(600);
  }).toPass();
  await expect(rows.last()).toContainText('01.01.2016'); // newest first: the oldest is last
  if (info.project.name !== 'laptop') return;

  // A fresh list starts with the first step again; End builds up to the last row and goes there, A takes all of them.
  await nav(page, 'Kategorisieren').click();
  await nav(page, 'Umsätze').click();
  await expect(rows).toHaveCount(200);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await expect(rows.last().getByRole('button')).toBeFocused();
  await expect(rows).toHaveCount(600);
  await page.keyboard.press('a');
  await expect(page.getByTestId('selected-count')).toHaveText('600');
});

test('PC: only the rows scroll; the header with its tabs, the import row and the column heads stay (Vincent, 2026-12-11)', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the phone scrolls the page, its tabs are the bar at the bottom');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(300) });
  await expect(page.getByTestId('tx').first()).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  const title = page.getByRole('heading', { level: 1 });
  const importBtn = page.getByRole('button', { name: 'CSV importieren' });
  const result = page.getByRole('status').filter({ hasText: 'DKB.csv' });
  const heads = page.getByTestId('tx-list').locator('.thead');
  const box = async (l: Locator) => (await l.boundingBox())!;
  // The tabs stand in the header's row, right of the title; the import result right of the buttons, on their line.
  const t = await box(title);
  const n = await box(nav);
  expect(n.x).toBeGreaterThan(t.x + t.width);
  expect(Math.abs(n.y + n.height / 2 - (t.y + t.height / 2))).toBeLessThan(4);
  const i = await box(importBtn);
  const r = await box(result);
  expect(r.x).toBeGreaterThan(i.x + i.width);
  expect(Math.abs(r.y + r.height / 2 - (i.y + i.height / 2))).toBeLessThan(4);

  const at = [await box(nav), await box(importBtn), await box(heads)];
  await page.getByTestId('tx').nth(3).hover();
  await page.mouse.wheel(0, 3000);
  const list = page.getByTestId('tx-list').locator('.scroll');
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(1000);
  expect(await page.evaluate(() => [window.scrollY, document.querySelector('main')!.scrollTop])).toEqual([0, 0]);
  expect([await box(nav), await box(importBtn), await box(heads)]).toEqual(at);
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeInViewport();

  // Where the names don't fit beside the title, the tabs show their symbols only (their names stay their labels).
  await page.setViewportSize({ width: 800, height: 720 });
  const rules = nav.getByRole('button', { name: 'Regeln' });
  await expect.poll(async () => (await box(rules)).width).toBeLessThan(56);
  await rules.click();
  await expect(title).toHaveText('Regeln');
});

test('PC: every list fills its view and only its rows scroll, under heads that stay: Kategorisieren, Regeln, Auswertung', async ({ page }, info) => {
  // Vincent, 2026-12-11: "Es sollen nur die TAs scrollen, alles bis Header bleibt immer sichtbar", for all lists, the rule
  // table and the Auswertung tree too.
  test.skip(info.project.name !== 'laptop', 'the phone scrolls the page');
  const cats = ['Lebensmittel › Bäcker', 'Lebensmittel › Markt', 'Wohnen › Strom', 'Freizeit › Kino', 'Freizeit › Bücher', 'Gesundheit › Apotheke', 'Auto › Tanken'];
  let log = deviceLine('handy', 'Handy');
  for (let i = 10; i < 30; i++) {
    const seq = i;
    log += JSON.stringify({ v: 4, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${seq}.000Z`, action: `handy:${seq}`, type: 'rule', rule: `r${i}`, when: `verwendungszweck contains "Einkauf ${i}"`, category: cats[i % 7], comment: '', pos: i - 10 }) + '\n';
  }
  await openWith(page, { 'log/handy.jsonl': log }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(600) });
  await expect(page.getByTestId('tx').first()).toBeVisible();
  const check = async (box: Locator, head: Locator, row: Locator) => {
    await expect(row).toBeVisible();
    expect(await box.evaluate((el) => el.scrollHeight > el.clientHeight + 100)).toBe(true);
    const at = await head.boundingBox();
    await row.hover();
    await page.mouse.wheel(0, 600);
    await expect.poll(() => box.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    expect(await page.evaluate(() => [window.scrollY, document.querySelector('main')!.scrollTop])).toEqual([0, 0]);
    expect(await head.boundingBox()).toEqual(at);
    // The box ends inside the window.
    expect((await box.boundingBox())!.y + (await box.boundingBox())!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  };
  await nav(page, 'Kategorisieren').click();
  const group = page.getByTestId('group-tx-list');
  await check(group.locator('.scroll'), group.locator('.thead'), page.getByTestId('group-tx').nth(2));
  await nav(page, 'Regeln').click();
  const rules = page.getByRole('region', { name: 'Regeln' });
  await check(rules.locator('.scroll'), rules.locator('.row.head'), page.getByTestId('rule').nth(2));
  await nav(page, 'Auswertung').click();
  await choosePeriod(page, 'Alles');
  await page.getByTestId('expand-all').click();
  const tree = page.getByRole('region', { name: 'Kategorien' });
  await check(tree.locator('.tree'), tree.locator('.head'), page.getByTestId('stat-row').nth(2));
  // "Exportieren" stays below the tree.
  await expect(tree.getByRole('button', { name: 'CSV' })).toBeInViewport();
});

test('"Nach oben": shown after a screen of scrolling, above the bars, never over the last row; jumps to the top', async ({ page }, info) => {
  // Vincent, 2026-12-10: "in allen TA-Listen einen kleinen Knopf, zurück nach ganz oben, um das Scrollen zu ersparen".
  // On the PC only the rows scroll, in the list's own box (Vincent, 2026-12-11); the phone scrolls the page or the screen.
  const pc = info.project.name === 'laptop';
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(300) });
  const rows = page.getByTestId('tx');
  await expect(rows.first()).toBeVisible();
  const top = page.getByTestId('tx-top');
  const box = async (l: Locator) => (await l.boundingBox())!;
  const bottomOf = async (l: Locator) => Math.round((await box(l)).y + (await box(l)).height); // polled: it scales in
  // What scrolls the rows: the list's box (PC) or the window (phone).
  const own = page.getByTestId('tx-list').locator('.scroll');
  const scrollTo = (y: number) => (pc ? own.evaluate((el, y) => el.scrollTo(0, y), y) : page.evaluate((y) => window.scrollTo(0, y), y));
  const scrollY = () => (pc ? own.evaluate((el) => el.scrollTop) : page.evaluate(() => window.scrollY));
  const atEnd = () => (pc ? own.evaluate((el) => Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight) : page.evaluate(() => Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight));
  const height = pc ? await own.evaluate((el) => el.clientHeight) : page.viewportSize()!.height;
  // Where the visible rows end: the box's bottom inside its scroll bar (PC), the navigation at the bottom (phone).
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  const floor = async () => (pc ? own.evaluate((el) => el.getBoundingClientRect().top + el.clientHeight) : (await box(nav)).y);
  await expect(top).toBeHidden();
  await scrollTo(height / 2);
  await expect.poll(scrollY).toBeGreaterThan(0);
  await page.waitForTimeout(100);
  await expect(top).toBeHidden(); // half a screen: not yet
  await scrollTo(height * 3);
  await expect(top).toBeVisible();
  // It lies over the list: nothing moves when it comes or goes.
  const layout = () => page.evaluate(() => [document.documentElement.scrollHeight, ...[...document.querySelectorAll('[data-testid="tx"]')].slice(0, 120).map((el) => el.getBoundingClientRect().y)]);
  let shown: number[] = [];
  await expect(async () => {
    // Rows near the screen take their own heights only after a frame or two (content-visibility): wait until settled.
    const a = await layout();
    await page.waitForTimeout(150);
    shown = await layout();
    expect(shown).toEqual(a);
  }).toPass();
  await top.evaluate((el) => el.classList.remove('on'));
  await expect(top).toBeHidden();
  expect(await layout()).toEqual(shown);
  await top.evaluate((el) => el.classList.add('on'));
  await expect(top).toBeVisible();

  // At the bottom right, 16 px above where the rows end, and above the selection's bar.
  await expect.poll(() => bottomOf(top)).toBe(Math.round((await floor()) - 16));
  expect((await box(top)).x + (await box(top)).width).toBeGreaterThan(page.viewportSize()!.width - 64);
  const row = rows.nth(Math.floor((await rows.count()) / 4));
  await row.scrollIntoViewIfNeeded();
  await row.getByRole('button').first().click();
  const actions = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(actions).toBeVisible();
  await expect(top).toBeVisible();
  if (pc) {
    // The list's box ends above the bar, so its last rows stay reachable; the button stays in its corner.
    await expect.poll(floor).toBeLessThanOrEqual(Math.round((await box(actions)).y));
    await expect.poll(() => bottomOf(top)).toBe(Math.round((await floor()) - 16));
  } else {
    await expect.poll(() => bottomOf(top)).toBe(Math.round((await box(actions)).y - 16));
  }
  await page.keyboard.press('Escape');
  await expect(actions).toHaveCount(0);

  // At the end of the list it rests below the last row.
  await expect(async () => {
    await toEnd(page);
    expect(await rows.count()).toBe(300);
  }).toPass();
  await expect(async () => {
    await toEnd(page);
    await page.waitForTimeout(100);
    expect(await atEnd()).toBe(true);
  }).toPass();
  await expect.poll(async () => (await box(top)).y).toBeGreaterThanOrEqual(Math.round((await box(rows.last())).y + (await box(rows.last())).height));

  // A tap goes to the top; the keys go on from the first row, and the button hides.
  await top.click();
  await expect.poll(scrollY).toBe(0);
  await expect(top).toBeHidden();
  await expect(rows.first().getByRole('button').first()).toBeFocused();

  // The same in a list on its own screen (Auswertung → a category): it scrolls that screen (phone) or the list's box (PC).
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  await page.getByTestId('stat-row').first().getByRole('button').first().click(); // Ohne Kategorie
  await page.getByTestId('stat-row').nth(1).getByRole('button').first().click(); // · Ausgaben
  const screen = page.getByRole('dialog', { name: 'Ausgaben' });
  const content = pc ? screen.getByTestId('stat-tx-list').locator('.scroll') : screen.locator('.content');
  const statTop = screen.getByTestId('stat-tx-top');
  await expect(screen.getByTestId('stat-tx').first()).toBeVisible();
  await expect(statTop).toBeHidden();
  await content.evaluate((el) => el.scrollTo(0, el.clientHeight * 3));
  await expect(statTop).toBeVisible();
  const statFloor = await content.evaluate((el) => el.getBoundingClientRect().top + el.clientHeight);
  await expect.poll(() => bottomOf(statTop)).toBe(Math.round(statFloor - 16));
  // Selecting there, it stays above the selection's bar, which covers the screen's footer.
  const statRows = screen.getByTestId('stat-tx');
  const vis = await statRows.evaluateAll((els) => els.findIndex((e) => e.getBoundingClientRect().top > 200));
  await statRows.nth(vis).getByRole('button').first().click();
  await expect(actions).toBeVisible();
  await expect(statTop).toBeVisible();
  // (PC: in a low window the screen scrolls too, the list keeping its smallest height; at its end the list is above the bar.)
  if (pc) await screen.locator('.content').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect.poll(async () => bottomOf(statTop)).toBeLessThanOrEqual(Math.round((await box(actions)).y - 16));
  await page.keyboard.press('Escape');
  await expect(actions).toHaveCount(0);
  await statTop.click();
  await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(statTop).toBeHidden();
});

test('phone: the head row and the column heads stay under the header while the rows scroll, also sideways (Vincent, 2026-12-14)', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the PC scrolls the rows in their own box (test above)');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(80) });
  await expect(page.getByTestId('tx').first()).toBeVisible();
  const header = (await page.locator('header').first().boundingBox())!;
  const list = page.getByTestId('tx-list');
  const head = list.locator('.thead');
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
  const tools = (await list.locator('.tools').boundingBox())!;
  const h = (await head.boundingBox())!;
  expect(Math.abs(tools.y - (header.y + header.height))).toBeLessThan(1);
  expect(Math.abs(h.y - (tools.y + tools.height))).toBeLessThan(1);
  await expect(page.getByTestId('th-date')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Tabelle' })).toBeInViewport();
  // The heads stand above the rows, not behind them.
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.thead') !== null, [h.x + 40, h.y + h.height / 2]);
  expect(top).toBe(true);
  // Swiping the rows sideways takes the heads along, in the same frame (Vincent, 2026-12-16): each head stays over its cells.
  await list.locator('.scroll').evaluate((el) => (el.scrollLeft = 150));
  const apart = () =>
    list.evaluate((root) => {
      const row = root.querySelector('.scroll li.row .tx')!;
      return Math.max(...[...root.querySelectorAll<HTMLElement>('.headclip .th')].map((th) => {
        const td = row.querySelector(`.td[data-col="${th.dataset.col}"]`) ?? row.querySelector(`[data-col="${th.dataset.col}"]`);
        return td ? Math.abs(th.getBoundingClientRect().x - td.getBoundingClientRect().x) : 0;
      }));
    });
  await expect.poll(apart).toBeLessThan(1);
  expect(await page.getByTestId('th-date').boundingBox().then((b) => b!.x)).toBeLessThan(0);
});
