import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { icons } from '../../src/ui/icons';
import { barAction, columnFilter, deviceLine, mark, openWith, storeFiles, openFilters, closeFilters } from './helpers';

/**
 * "Geprüft" (Vincent, 2026-12-08): every transaction can be checked by hand, its own step, never by a rule or with
 * "Manuell". One tap on the row's symbol checks that row only; several at once through the bar; the column filters.
 */
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = (seq: number, id: string, when: string, category: string, pos: number) =>
  JSON.stringify({ v: 4, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, type: 'rule', rule: id, when, category, comment: '', pos }) + '\n';
const RENT = rule(2, 'r_rent', 'verwendungszweck contains "Contract"', 'Wohnen', 0);
// Only a transaction with a category can be checked (Vincent, 2026-12-11): these two rules give all five one.
const RULES = RENT + rule(3, 'r_card', 'verwendungszweck contains "VISA"', 'Ausgaben › Karte', 1);

async function start(page: Page, log = RULES) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + log }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
}
const rows = (page: Page) => page.getByTestId('tx');
const check = (page: Page, i: number) => rows(page).nth(i).getByTestId('check');
const checkLines = async (page: Page) =>
  Object.values(await storeFiles(page))
    .join('')
    .split('\n')
    .filter((l) => l.includes('"type":"check"'))
    .map((l) => JSON.parse(l) as Record<string, unknown>);

test('a tap on the symbol checks just that row and never marks it; again takes it back; one step each', async ({ page }) => {
  await start(page);
  // The header is the plain check symbol, its name for screen readers (Vincent, 2026-12-11).
  await expect(page.getByTestId('th-checked').getByRole('button')).toHaveAccessibleName('Geprüft');
  const before = await rows(page).nth(1).boundingBox();
  await check(page, 1).click();
  await expect(check(page, 1)).toHaveAttribute('aria-checked', 'true');
  await expect(rows(page).nth(1).getByRole('button')).toHaveAttribute('aria-pressed', 'false'); // not marked
  await expect(page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' })).toHaveCount(0);
  expect(await rows(page).nth(1).boundingBox()).toEqual(before); // nothing moves
  // The line names the category it was checked with.
  expect((await checkLines(page)).map(({ tx, checked, category }) => ({ tx: typeof tx, checked, category }))).toEqual([{ tx: 'string', checked: true, category: 'Wohnen' }]);

  await check(page, 1).click();
  await expect(check(page, 1)).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(check(page, 1)).toHaveAttribute('aria-checked', 'true');

  // Quick taps one after another all count (they don't wait for each other).
  for (const i of [0, 2, 3]) await check(page, i).click();
  await expect(rows(page).getByRole('checkbox', { checked: true })).toHaveCount(4);
  await expect.poll(async () => (await checkLines(page)).length).toBe(5); // on, off (taken back by Rückgängig), 3 × on
});

test('the filter "Nein" takes a row checked in it away at once; Rückgängig brings it back', async ({ page }) => {
  // Vincent, 2026-12-11: his choice over keeping it until it is scrolled out or the view is left.
  await start(page);
  await check(page, 0).click();
  const filter = await columnFilter(page, page, 'checked', 'Geprüft');
  await expect(filter.getByRole('button', { name: 'Ohne' })).toHaveCount(0); // never empty
  await filter.getByRole('list', { name: 'Werte' }).getByRole('button', { name: /^Nein/ }).click();
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(await openFilters(page, page)).toHaveText(['Geprüft: Nein']);
  await closeFilters(page);
  const second = await rows(page).nth(1).textContent();
  await check(page, 0).click();
  await expect(rows(page)).toHaveCount(3); // gone at once
  await expect(rows(page).nth(0)).toHaveText(second!);
  await expect(rows(page).getByRole('checkbox', { checked: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows(page)).toHaveCount(4);

  // On the PC G checks the focused row; the focus goes on to the row now in its place.
  if (test.info().project.name !== 'laptop') return;
  const third = await rows(page).nth(1).textContent();
  await rows(page).nth(0).getByRole('button').focus();
  await page.keyboard.press('g');
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0).getByRole('button')).toBeFocused();
  await expect(rows(page).nth(0)).toHaveText(third!);
  await page.keyboard.press('g');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0).getByRole('button')).toBeFocused();
});

test('the bar checks the marked ones, and takes the checks back when all are checked', async ({ page }) => {
  await start(page);
  await mark(rows(page).nth(0).getByRole('button'));
  await mark(rows(page).nth(1).getByRole('button'));
  let bar = await barAction(page, 'Geprüft');
  await expect(bar).toBeEnabled();
  await bar.click();
  await expect(page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' })).toHaveCount(0); // the selection ends
  await expect(check(page, 0)).toHaveAttribute('aria-checked', 'true');
  await expect(check(page, 1)).toHaveAttribute('aria-checked', 'true');
  expect(await checkLines(page)).toHaveLength(2);
  await mark(rows(page).nth(0).getByRole('button'));
  await mark(rows(page).nth(1).getByRole('button'));
  bar = await barAction(page, 'Geprüft');
  await expect(bar).toHaveAttribute('aria-pressed', 'true');
  await bar.click();
  await expect(check(page, 0)).toHaveAttribute('aria-checked', 'false');
  await expect(check(page, 1)).toHaveAttribute('aria-checked', 'false');
});

test('an open follow-up locks it and takes it back; closing it leaves it open', async ({ page }) => {
  await start(page);
  await check(page, 0).click();
  await rows(page).nth(0).getByRole('button').click();
  await (await barAction(page, 'Nachverfolgen')).click();
  const form = page.getByRole('dialog', { name: /Bearbeiten · 1/ });
  await form.getByLabel('Nachverfolgen', { exact: true }).fill('Beleg suchen');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(check(page, 0)).toHaveAttribute('aria-label', 'Geprüft, gesperrt: Nachverfolgen offen');
  await expect(check(page, 0)).toHaveAttribute('aria-checked', 'false');
  await check(page, 0).click({ force: true }); // locked: nothing happens
  expect(await checkLines(page)).toHaveLength(1);
  // The bar is greyed out when every marked one is locked.
  await rows(page).nth(0).getByRole('button').click();
  await expect(await barAction(page, 'Geprüft')).toBeDisabled();
  if (await page.getByRole('menu').count()) await page.keyboard.press('Escape'); // the phone's "Mehr"

  await (await barAction(page, 'Nachverfolgen')).click();
  await form.getByRole('button', { name: 'Nachverfolgen löschen' }).click();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(check(page, 0)).toHaveAttribute('aria-label', 'Geprüft');
  await expect(check(page, 0)).toHaveAttribute('aria-checked', 'false'); // to be checked again
});

test('once its category changes it is gone, also when the category comes back; Rückgängig brings it back', async ({ page }) => {
  // Vincent, 2026-12-12: "wenn durch irgendwas der geprüft status weggeht, bleibt er weg" (before, it rested).
  await start(page);
  await check(page, 4).click(); // "Wohnen", from the rule
  const manual = async () => {
    await rows(page).nth(4).getByRole('button').click();
    await (await barAction(page, 'Manuell')).click();
    return page.getByRole('dialog', { name: /^Bearbeiten · / });
  };
  let dialog = await manual();
  const picker = page.getByRole('dialog', { name: 'Kategorie wählen' });
  await picker.getByLabel('Suche').fill('Urlaub');
  await picker.getByRole('button', { name: 'Neue Kategorie' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(check(page, 4)).toHaveAttribute('aria-label', 'Geprüft');
  await expect(check(page, 4)).toHaveAttribute('aria-checked', 'false');
  expect((await checkLines(page)).at(-1)).toMatchObject({ checked: false }); // written with that step

  await rows(page).nth(4).getByRole('button').click();
  await (await barAction(page, 'Details')).click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(details.getByTestId('tx-category')).toContainText('Urlaub');
  await expect(details.getByTestId('checked')).toHaveCount(0); // no "ruht" any more
  await details.getByRole('button', { name: 'Schließen' }).click();
  await page.keyboard.press('Escape'); // ends the selection

  // Löschen gives the rule's "Wohnen" back, the category it was checked with: the check stays gone.
  dialog = await manual();
  await picker.getByRole('button', { name: 'Zurück' }).click();
  await dialog.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(rows(page).nth(4)).toContainText('Wohnen');
  await expect(check(page, 4)).toHaveAttribute('aria-checked', 'false');

  // "Rückgängig" goes back step by step: Löschen (still "Urlaub", no check), then "Urlaub" (Wohnen, checked again).
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows(page).nth(4)).toContainText('Urlaub');
  await expect(check(page, 4)).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows(page).nth(4)).toContainText('Wohnen');
  await expect(check(page, 4)).toHaveAttribute('aria-checked', 'true');
});

test('a row without a category can\'t be checked: greyed out, the bar and G leave it out', async ({ page }) => {
  // Vincent, 2026-12-11: "Unkategorisierte dürfen nicht validiert werden können". The card payment (first) has none.
  await start(page, RENT);
  await expect(check(page, 0)).toHaveAttribute('aria-label', 'Geprüft, gesperrt: ohne Kategorie');
  await expect(check(page, 0)).toHaveAttribute('aria-disabled', 'true');
  // It shows the category symbol, not a circle like one not checked yet (Vincent, 2026-12-22).
  await expect(check(page, 0).locator('path')).toHaveAttribute('d', icons.category);
  await expect(check(page, 1).locator('path')).toHaveAttribute('d', icons.checkOff);
  await check(page, 0).click({ force: true }); // nothing happens
  await expect(check(page, 0)).toHaveAttribute('aria-checked', 'false');
  // The bar is greyed out when none of the marked ones has a category …
  await rows(page).nth(0).getByRole('button').click();
  await expect(await barAction(page, 'Geprüft')).toBeDisabled();
  if (await page.getByRole('menu').count()) await page.keyboard.press('Escape'); // the phone's "Mehr"
  // … and with one that has, checks only that one.
  await rows(page).nth(1).getByRole('button').click();
  await (await barAction(page, 'Geprüft')).click();
  await expect(check(page, 1)).toHaveAttribute('aria-checked', 'true');
  await expect(check(page, 0)).toHaveAttribute('aria-checked', 'false');
  expect(await checkLines(page)).toHaveLength(1);
  if (test.info().project.name !== 'laptop') return;
  await rows(page).nth(0).getByRole('button').focus();
  await page.keyboard.press('g');
  await expect(check(page, 0)).toHaveAttribute('aria-checked', 'false');
  expect(await checkLines(page)).toHaveLength(1);
});

test('G checks the focused row on the PC', async ({ page }) => {
  test.skip(test.info().project.name === 'phone', 'keys are for the PC');
  await start(page);
  await rows(page).nth(2).getByRole('button').focus();
  await page.keyboard.press('g');
  await expect(check(page, 2)).toHaveAttribute('aria-checked', 'true');
  await expect(rows(page).nth(2).getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  // With a selection, G is the bar's "Geprüft".
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('g');
  await expect(check(page, 2)).toHaveAttribute('aria-checked', 'true');
  await expect(check(page, 3)).toHaveAttribute('aria-checked', 'true');
});
