import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, choosePeriod, deviceLine, openWith, syntheticCsv } from './helpers';

// "Alle Listen gleich" (Vincent, 2026-12-07): every transaction list is the same table with the same head row and functions.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name });

async function sameTable(list: Locator) {
  // "Regel" (the rule's Name or "manuell", Vincent 2026-12-07) is shown by default on wide windows; the phone can add it in "Tabelle".
  const wide = list.page().viewportSize()!.width >= 600;
  const keys = wide ? ['date', 'party', 'purpose', 'amount', 'category', 'rule', 'comment'] : ['date', 'party', 'purpose', 'amount', 'category', 'comment'];
  const heads = wide ? ['Buchungsdatum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Regel', 'Kommentar'] : ['Buchungsdatum', 'Name', 'Verwendungszweck', 'Betrag', 'Kategorie', 'Kommentar'];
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

  // Erstattungen: the form's list.
  await nav(page, 'Erstattungen').click();
  await page.getByRole('button', { name: 'Neuer Fall' }).click();
  const form = page.getByRole('dialog', { name: 'Neuer Fall' });
  await form.getByLabel('Ausgabe hinzufügen').fill('firma');
  await form.getByLabel('Ausgabe hinzufügen').press('Enter');
  await sameTable(form.getByTestId('exp-tx-list'));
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
  const tap = (l: Locator) => (phone ? l.tap() : l.click());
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
  // PC: a double click opens the details; its two clicks mark and unmark, so the selection is as before.
  await rows.nth(3).getByRole('button').click();
  await row.dblclick();
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Schließen' }).click();
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect(rows.nth(3).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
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
