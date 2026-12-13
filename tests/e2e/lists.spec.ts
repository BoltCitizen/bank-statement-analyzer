import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, choosePeriod, deviceLine, openWith, syntheticCsv, touchHold } from './helpers';

// "Alle Listen gleich" (Vincent, 2026-12-07): every transaction list is the same table with the same head row and functions.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name });

async function sameTable(list: Locator) {
  // "Regel" (the rule's Name or "Manuell", Vincent 2026-12-07) is shown by default on wide windows; the phone can add it in "Tabelle".
  const wide = list.page().viewportSize()!.width >= 600;
  // "Geprüft" (Vincent, 2026-12-08) comes first everywhere, the phone too.
  const keys = wide ? ['checked', 'date', 'party', 'purpose', 'amount', 'category', 'rule', 'comment'] : ['checked', 'date', 'party', 'purpose', 'amount', 'category', 'comment'];
  const heads = wide ? ['Geprüft', 'Buchungsdatum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Regel', 'Kommentar'] : ['Geprüft', 'Buchungsdatum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Kommentar'];
  await expect(list.getByTestId('check').first()).toBeVisible();
  await expect(list.getByRole('button', { name: 'Tabelle' })).toHaveCount(1);
  await expect(list.getByRole('columnheader')).toHaveText(heads.map((h) => new RegExp(`^${h}`)));
  for (const key of keys) await expect(list.getByTestId(`resize-${key}`)).toHaveCount(1);
  await expect(list.getByRole('button', { name: 'Filter Betrag' })).toHaveCount(1);
}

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
  await group.getByRole('button', { name: 'Filter Betrag' }).click();
  const filter = page.getByRole('dialog', { name: 'Filter · Betrag' });
  await filter.getByLabel('Betrag ab in €').fill('100000');
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(group.getByTestId('filter-chip')).toHaveText('Betrag: ab 100.000,00 €');
  await expect(group.getByTestId('shown-count')).toHaveText('0 von 4');
  await expect(group.getByText('Kein Umsatz passt zu den Filtern.')).toBeVisible();
  await nav(page, 'Umsätze').click();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await expect(page.getByTestId('filter-chip')).toHaveCount(0);

  // Regel-Editor: "Betroffene Umsätze".
  await nav(page, 'Kategorisieren').click();
  await group.getByTestId('filter-chip').getByRole('button', { name: 'Filter entfernen: Betrag' }).click();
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
    const form = page.getByRole('dialog', { name: /Nachverfolgen · 1/ });
    await form.getByLabel('Notiz', { exact: true }).fill(text);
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
  const manual = page.getByRole('dialog', { name: /^Manuell · / });
  await manual.getByLabel('Kommentar', { exact: true }).fill('Vertrag');
  await manual.getByRole('button', { name: 'Speichern' }).click();
  await expect(manual).toBeHidden();
  const note = rows.nth(4).locator('[data-col="comment"]');
  await expect(note).toHaveText('Vertrag');
  await expect(note.getByRole('img', { name: 'Manuell' })).toHaveCount(1);
  await expect(rows.nth(1).locator('[data-col="comment"]').getByRole('img', { name: 'Nachverfolgen' })).toHaveCount(1);
  if (info.project.name === 'laptop') await expect(rows.nth(4).locator('[data-col="rule"]')).toHaveText('Manuell'); // symbol and word

  await page.getByRole('button', { name: 'Filter Kommentar' }).click();
  const filter = page.getByRole('dialog', { name: 'Filter · Kommentar' });
  await expect(filter.getByLabel('Enthält')).not.toBeFocused(); // mostly ticked: no keyboard
  await filter.getByRole('group', { name: 'Quelle' }).getByRole('button', { name: 'Nachverfolgen' }).click();
  const notes = filter.getByRole('list', { name: 'Notizen' }).getByRole('button');
  await expect(notes).toHaveText(['Nuts2', 'V1']); // most used first, with the count
  await notes.filter({ hasText: 'V' }).click();
  await expect(notes.filter({ hasText: 'V' })).toHaveAttribute('aria-pressed', 'true');
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(rows).toHaveCount(1); // only the follow-up "V", not "Vertrag" nor every v
  await expect(page.getByTestId('filter-chip')).toHaveText('Kommentar: Nachverfolgen, V');
  await page.getByTestId('filter-chip').getByRole('button', { name: 'Kommentar: Nachverfolgen, V' }).click();
  await filter.getByRole('list', { name: 'Notizen' }).getByRole('button').filter({ hasText: 'V' }).click();
  await filter.getByRole('list', { name: 'Notizen' }).getByRole('button').filter({ hasText: 'Nuts' }).click();
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(rows).toHaveCount(2);
});

test('PC: a table wider than the window has a scroll bar at the bottom of the window; ←/→ move it too', async ({ page }, info) => {
  // Vincent, 2026-12-08: "nicht nach rechts und links scrollen am Rechner"; the table's own bar sat at the end of the list.
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(300) });
  const bar = page.getByTestId('tx-hbar');
  if (info.project.name === 'phone') {
    await expect(bar).toBeHidden(); // the phone swipes
    return;
  }
  await expect(bar).toHaveCount(0); // fits: no bar
  await page.setViewportSize({ width: 800, height: 600 });
  await expect(bar).toBeVisible();
  const scroller = page.getByTestId('tx-list').locator('.scroll');
  const left = () => scroller.evaluate((el) => el.scrollLeft);
  const bottom = async () => Math.round((await bar.boundingBox())!.y + (await bar.boundingBox())!.height);
  expect(await bottom()).toBe(600); // at the bottom of the window, not after the 300 rows
  await bar.evaluate((el) => (el.scrollLeft = 200));
  await expect.poll(left).toBe(200);
  await page.getByTestId('tx').first().getByRole('button').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(left).toBeGreaterThan(200);
  await expect.poll(() => bar.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200); // the bar follows
  // While selecting, it stays above the selection bar.
  await page.keyboard.press('Space');
  const actions = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(actions).toBeVisible();
  await expect.poll(bottom).toBe(Math.round((await actions.boundingBox())!.y));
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
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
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

test('PC: the header and the tabs stay at the top while the page scrolls (Vincent, 2026-12-08)', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the phone has its bar at the bottom');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(300) });
  await expect(page.getByTestId('tx').first()).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  const at = await nav.boundingBox();
  await page.mouse.wheel(0, 3000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
  expect(await nav.boundingBox()).toEqual(at);
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeInViewport();
  await nav.getByRole('button', { name: 'Regeln' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Regeln');
});

test('"Nach oben": shown after a screen of scrolling, above the bars, never over the last row; jumps to the top', async ({ page }) => {
  // Vincent, 2026-12-10: "in allen TA-Listen einen kleinen Knopf, zurück nach ganz oben, um das Scrollen zu ersparen".
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: syntheticCsv(300) });
  const rows = page.getByTestId('tx');
  await expect(rows.first()).toBeVisible();
  const top = page.getByTestId('tx-top');
  const height = page.viewportSize()!.height;
  const scrollY = () => page.evaluate(() => window.scrollY);
  const box = async (l: Locator) => (await l.boundingBox())!;
  await expect(top).toBeHidden();
  await page.evaluate((h) => window.scrollTo(0, h / 2), height);
  await expect.poll(scrollY).toBeGreaterThan(0);
  await page.waitForTimeout(100);
  await expect(top).toBeHidden(); // half a screen: not yet
  await page.evaluate((h) => window.scrollTo(0, h * 3), height);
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

  // At the bottom right, 16 px above the navigation (phone) or the window's edge, the selection's bar and the PC's
  // sideways scroll bar.
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  const hbar = page.getByTestId('tx-hbar');
  const floor = async (bar: number) => ((await hbar.isVisible()) ? (await box(hbar)).y : bar);
  const bottomOf = async (l: Locator) => Math.round((await box(l)).y + (await box(l)).height); // polled: it scales in
  await expect.poll(() => bottomOf(top)).toBe(Math.round((await floor(page.viewportSize()!.width < 600 ? (await box(nav)).y : height)) - 16));
  expect((await box(top)).x + (await box(top)).width).toBeGreaterThan(page.viewportSize()!.width - 64);
  const row = rows.nth(Math.floor((await rows.count()) / 4));
  await row.scrollIntoViewIfNeeded();
  await row.getByRole('button').first().click();
  const actions = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(actions).toBeVisible();
  await expect(top).toBeVisible();
  await expect.poll(() => bottomOf(top)).toBe(Math.round((await floor((await box(actions)).y)) - 16));
  await page.keyboard.press('Escape');
  await expect(actions).toHaveCount(0);

  // At the end of the list it rests below the last row.
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    expect(await rows.count()).toBe(300);
  }).toPass();
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight)).toBe(true);
  }).toPass();
  await expect.poll(async () => (await box(top)).y).toBeGreaterThanOrEqual(Math.round((await box(rows.last())).y + (await box(rows.last())).height));

  // A tap goes to the top; the keys go on from the first row, and the button hides.
  await top.click();
  await expect.poll(scrollY).toBe(0);
  await expect(top).toBeHidden();
  await expect(rows.first().getByRole('button').first()).toBeFocused();

  // The same in a list on its own screen (Auswertung → a category): it scrolls that screen.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  await page.getByTestId('stat-row').first().getByRole('button').first().click(); // Ohne Kategorie
  await page.getByTestId('stat-row').nth(1).getByRole('button').first().click(); // · Ausgaben
  const screen = page.getByRole('dialog', { name: 'Ausgaben' });
  const content = screen.locator('.content');
  const statTop = screen.getByTestId('stat-tx-top');
  await expect(screen.getByTestId('stat-tx').first()).toBeVisible();
  await expect(statTop).toBeHidden();
  await content.evaluate((el) => el.scrollTo(0, el.clientHeight * 3));
  await expect(statTop).toBeVisible();
  const c = await box(content);
  const statBar = screen.getByTestId('stat-tx-hbar');
  const statFloor = (await statBar.isVisible()) ? (await box(statBar)).y : c.y + c.height;
  await expect.poll(() => bottomOf(statTop)).toBe(Math.round(statFloor - 16));
  // Selecting there, it stays above the selection's bar, which covers the screen's footer.
  const statRows = screen.getByTestId('stat-tx');
  const vis = await statRows.evaluateAll((els) => els.findIndex((e) => e.getBoundingClientRect().top > 200));
  await statRows.nth(vis).getByRole('button').first().click();
  await expect(actions).toBeVisible();
  await expect(statTop).toBeVisible();
  await expect.poll(async () => bottomOf(statTop)).toBeLessThanOrEqual(Math.round((await box(actions)).y - 16));
  await page.keyboard.press('Escape');
  await expect(actions).toHaveCount(0);
  await statTop.click();
  await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(statTop).toBeHidden();
});
