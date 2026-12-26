import { expect, test } from '@playwright/test';
import { deviceLine, longPress, openWith } from './helpers';

/*
 * "Nie gruppieren" and "Nie vorschlagen" as pages of their own under Einstellungen (Vincent, 2026-12-11): opened from a
 * row at the end of "Gruppieren nach" and "Neue Regel", built like Regeln (search, a row per Kriterium with its trash,
 * a tap marks, "Löschen" in the bar), the list narrow on wide windows.
 */
let seq = 1;
const line = (o: Record<string, unknown>) => {
  seq++;
  return JSON.stringify({ id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `handy:${seq}`, v: 4, ...o }) + '\n';
};
const LOG =
  deviceLine('handy', 'Handy') +
  [
    ['Verwendungszweck', 'visa'],
    ['Zahlungspflichtige*r', 'usher'],
    ['Verwendungszweck', 'lastschrift'],
    ['IBAN', 'DE987'],
  ]
    .map(([column, value]) => line({ type: 'groupIgnore', column, value }))
    .join('') +
  line({ type: 'exclusion', field: 'verwendungszweck', value: 'beitrag' }) +
  line({ type: 'exclusion', field: 'iban', value: 'de111' });

// The phone's long press; on the PC Ctrl+Shift+click (helpers.ts).
const hold = longPress;

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
});

test('Einstellungen opens each list from the box it belongs to, with its count; back returns to the same place', async ({ page }) => {
  const group = page.getByRole('region', { name: 'Gruppieren nach' }).getByTestId('neverGroup-link');
  const suggest = page.getByRole('region', { name: 'Neue Regel' }).getByTestId('neverSuggest-link');
  await expect(group).toHaveText(/^Nie gruppieren\s*4$/);
  await expect(suggest).toHaveText(/^Nie vorschlagen\s*2$/);
  // The old chip lists are gone from Einstellungen.
  await expect(page.getByRole('region', { name: 'Nie gruppieren' })).toHaveCount(0);

  await suggest.scrollIntoViewIfNeeded();
  // The phone scrolls the window, the PC main.
  const scrolled = () => page.evaluate(() => scrollY + (document.querySelector('main')?.scrollTop ?? 0));
  const y = await scrolled();
  await suggest.click();
  await expect(page.getByRole('heading', { name: 'Nie vorschlagen' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Ansichten' })).toHaveCount(0);
  await expect(page.getByTestId('never')).toHaveText(['IBAN ist "de111"', 'Verwendungszweck enthält "beitrag"']);
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  expect(await scrolled()).toBe(y);
  await expect(suggest).toBeFocused();
  // The back gesture too, and from Einstellungen on to Umsätze.
  await group.click();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
});

test('"Nie gruppieren": search, a tap marks, a long press marks a range, "Löschen" deletes them in one step; nothing moves', async ({ page }) => {
  await page.getByTestId('neverGroup-link').click();
  const rows = page.getByTestId('never');
  // In the order of "Gruppieren nach", then by text.
  await expect(rows).toHaveText(['Zahlungspflichtige*r enthält "usher"', 'Verwendungszweck enthält "lastschrift"', 'Verwendungszweck enthält "visa"', 'IBAN ist "DE987"']);

  const search = page.getByRole('searchbox');
  await search.fill('visa');
  await expect(rows).toHaveText(['Verwendungszweck enthält "visa"']);
  await expect(page.getByTestId('never-shown')).toHaveText('1 von 4');
  await search.fill('');

  const top = async () => (await rows.nth(3).boundingBox())!.y;
  const before = await top();
  await rows.nth(1).getByRole('button').first().click();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await hold(page, rows.nth(2).getByRole('button').first());
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await expect(rows.nth(1).getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.nth(2).getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  expect(await top()).toBe(before);
  // The row's trash stays usable while marking (on the PC a click marks; 2026-12-13) and acts on its own row only.
  await expect(rows.nth(0).getByRole('button', { name: /^Löschen:/ })).toBeEnabled();
  if (test.info().project.name !== 'phone') {
    // PC, like a file explorer (Vincent, 2026-12-13): a click selects only that row, Shift+click the range.
    await rows.nth(3).getByRole('button').first().click();
    await expect(page.getByTestId('selected-count')).toHaveText('1');
    await rows.nth(1).getByRole('button').first().click({ modifiers: ['Shift'] });
    await expect(page.getByTestId('selected-count')).toHaveText('3');
    await rows.nth(3).getByRole('button').first().click({ modifiers: ['ControlOrMeta'] });
    await expect(page.getByTestId('selected-count')).toHaveText('2');
    // ↑ selects only the row above, as in every list.
    await rows.nth(2).getByRole('button').first().focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('selected-count')).toHaveText('1');
    await expect(rows.nth(1).getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Shift+ArrowDown');
  }

  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(rows).toHaveText(['Zahlungspflichtige*r enthält "usher"', 'IBAN ist "DE987"']);
  await expect(page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveCount(4);

  // Escape (the back gesture) ends the selection before it leaves the page.
  await rows.nth(0).getByRole('button').first().click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Nie gruppieren' })).toBeVisible();
});

test('on wide windows the list stays narrow, so the trash stands next to its Kriterium', async ({ page }) => {
  test.skip(test.info().project.name !== 'laptop', 'the phone is narrower than the list');
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.getByTestId('neverGroup-link').click();
  const row = page.getByTestId('never').first();
  const box = (await row.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(40 * 16);
  const trash = (await row.getByRole('button', { name: /^Löschen:/ }).boundingBox())!;
  expect(trash.x + trash.width).toBeLessThanOrEqual(box.x + box.width);
});

test('PC: only the rows scroll; the search and the head row "Kriterium" stay, as in Regeln (Vincent, 2026-12-11)', async ({ page }) => {
  test.skip(test.info().project.name !== 'laptop', 'the phone scrolls the page');
  const many = Array.from({ length: 40 }, (_, i) => line({ type: 'groupIgnore', column: 'Verwendungszweck', value: `wort${String(i).padStart(2, '0')}` })).join('');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + many }, 'handy');
  // Opening the app again in this window stays on Einstellungen, where beforeEach left it (Vincent, 2026-12-26).
  await page.getByTestId('neverGroup-link').click();
  const list = page.getByRole('region', { name: 'Nie gruppieren' });
  const box = list.locator('.table');
  const head = list.locator('.row.head');
  await expect(page.getByTestId('never')).toHaveCount(40);
  expect(await box.evaluate((el) => el.scrollHeight > el.clientHeight + 100)).toBe(true);
  const at = await head.boundingBox();
  await page.getByTestId('never').nth(2).hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => box.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  expect(await page.evaluate(() => [window.scrollY, document.querySelector('main')!.scrollTop])).toEqual([0, 0]);
  expect(await head.boundingBox()).toEqual(at);
  await expect(page.getByRole('searchbox')).toBeInViewport();
  // The box ends inside the window; with a selection, above its bar, so the last row stays reachable.
  const end = async () => ((await list.boundingBox())!.y + (await list.boundingBox())!.height);
  expect(await end()).toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.getByTestId('never').nth(3).getByRole('button').first().click();
  const bar = (await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).boundingBox())!;
  await expect.poll(end).toBeLessThanOrEqual(bar.y + 1);
});
