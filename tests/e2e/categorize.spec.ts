import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, openWith, picker } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });

test('"Neue Kategorie" creates what is typed, then it is offered for the next one; undo goes back step by step', async ({ page }) => {
  const rows = page.getByTestId('tx');
  // A long press selects; "Kategorie" in the bar opens the dialog, and "Kategorie wählen" opens on top at once.
  await longPress(page, rows.nth(1).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const dialog = categoryDialog(page);
  const pick = picker(page);
  await expect(pick.getByLabel('Suche')).toBeFocused(); // keyboard up when the screen opens
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  await pick.getByLabel('Suche').fill('#ausgaben · wohnen');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben · Wohnen');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(pick).toBeHidden();
  // Choosing only fills the field (Vincent, 2026-12-07: "nur Speichern speichert").
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben · Wohnen');
  await expect(rows.nth(1)).not.toContainText('Ausgaben · Wohnen');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Ausgaben · Wohnen');

  await longPress(page, rows.nth(2).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  // Levels: a node opens its level, a leaf is chosen at once (Vincent, 2026-12-07: no second tap at the bottom).
  await pick.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Ausgaben ›' }).click();
  await expect(pick.getByTestId('category-path')).toHaveText(/Alle\s*›\s*Ausgaben/);
  await expect(pick.getByLabel('Suche')).not.toBeFocused(); // a tap on a level puts the keyboard away
  await pick.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: '1.1 Wohnen', exact: true }).click();
  await expect(pick).toBeHidden();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben · Wohnen');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(2)).toContainText('Ausgaben · Wohnen');

  // A typo finds it too.
  await longPress(page, rows.nth(3).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await pick.getByLabel('Suche').fill('wohnem');
  await pick.getByLabel('Suche').press('Tab');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(3)).toContainText('Ausgaben · Wohnen');

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(3)).not.toContainText('Ausgaben · Wohnen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(2)).not.toContainText('Ausgaben · Wohnen');
  await expect(rows.nth(1)).toContainText('Ausgaben · Wohnen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Ausgaben · Wohnen')).toHaveCount(0);
});

test('the path and the back arrow go up one level; "Neue Kategorie" creates under the open level', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const dialog = categoryDialog(page);
  const pick = picker(page);
  await pick.getByLabel('Suche').fill('Ausgaben > Wohnen > Strom');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(1)).toContainText('Ausgaben · Wohnen · Strom');

  await longPress(page, rows.nth(2).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const level = pick.getByRole('group', { name: 'Ebene' });
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await level.getByRole('button', { name: 'Wohnen ›' }).click(); // has a level below: opens it
  const path = pick.getByTestId('category-path');
  await expect(path).toHaveText(/Alle\s*›\s*Ausgaben\s*›\s*Wohnen/);
  // The back arrow and the back gesture go up one level; at the top they close the screen.
  await pick.getByRole('button', { name: 'Zurück' }).click();
  await expect(path).toHaveText(/Alle\s*›\s*Ausgaben$/);
  await page.goBack();
  await expect(path).toBeHidden();
  await expect(pick).toBeVisible();
  // A tap on the path goes to that level.
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await level.getByRole('button', { name: 'Wohnen ›' }).click();
  await path.getByRole('button', { name: 'Ausgaben' }).click();
  await expect(path).toHaveText(/Alle\s*›\s*Ausgaben$/);
  await path.getByRole('button', { name: 'Alle' }).click();
  await expect(path).toBeHidden();
  // "Neue Kategorie" under the open level.
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await level.getByRole('button', { name: 'Wohnen ›' }).click();
  await pick.getByLabel('Suche').fill('Gas');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben · Wohnen · Gas');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben · Wohnen · Gas');
  // The field opens the screen again; at the top the back arrow closes it without a change.
  await dialog.getByTestId('category-field').click();
  await pick.getByRole('button', { name: 'Zurück' }).click();
  await expect(pick).toBeHidden();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben · Wohnen · Gas');
});

test('Kommentar and Nachverfolgen go with the category, as one step', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await rows.nth(2).getByRole('button').click();
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const dialog = page.getByRole('dialog', { name: /Manuell · 2/ });
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  // Kategorie, Kommentar, Nachverfolgen: the same order as in the rule editor (Vincent, 2026-12-07).
  await expect(dialog.getByRole('region', { name: 'Kategorie' }).locator('[data-testid="category-field"], input')).toHaveCount(3);
  await dialog.getByLabel('Kommentar').fill('Kaution');
  await dialog.getByLabel('Nachverfolgen').fill('Beleg suchen');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Wohnen');
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(2);
  await rows.nth(1).getByRole('button').click();
  await (await barAction(page, 'Details')).click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(details.getByTestId('tx-category')).toHaveText('Wohnen (manuell)');
  await expect(details.locator('dt:text-is("Kommentar") + dd')).toHaveText('Kaution');
  await expect(details.getByTestId('followup')).toHaveText('Beleg suchen');
  await details.getByRole('button', { name: 'Schließen' }).click();
  await rows.nth(1).getByRole('button').click(); // unmarked: the selection ends
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(0);
  await expect(page.getByText('Wohnen')).toHaveCount(0);
});

test('a manual Kommentar can be emptied, "Verschiedene" keep their own, and Löschen takes it along (Vincent, 2026-12-09)', async ({ page }) => {
  const rows = page.getByTestId('tx');
  const dialog = categoryDialog(page);
  const pick = picker(page);
  const field = dialog.getByLabel('Kommentar');
  const manuell = async (...n: number[]) => {
    await longPress(page, rows.nth(n[0]!).getByRole('button'));
    for (const i of n.slice(1)) await rows.nth(i).getByRole('button').click();
    await bar(page).getByRole('button', { name: 'Manuell' }).click();
  };
  const wohnen = async (comment: string) => {
    await pick.getByLabel('Suche').fill('#Wohnen');
    await pick.getByLabel('Suche').press('Enter');
    await field.fill(comment);
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
  };
  await manuell(1);
  await wohnen('Kaution');
  await manuell(2);
  await wohnen('Nebenkosten');
  await expect(rows.nth(1)).toContainText('Kaution');
  await expect(rows.nth(2)).toContainText('Nebenkosten');
  // Theirs differ: the field says so and, left as it is, each keeps its own.
  await manuell(1, 2);
  await expect(field).toHaveValue('');
  await expect(field).toHaveAttribute('placeholder', 'Verschiedene');
  await dialog.getByTestId('category-field').click();
  await pick.getByLabel('Suche').fill('#Wohnen · Miete');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Miete');
  await expect(rows.nth(1)).toContainText('Kaution');
  await expect(rows.nth(2)).toContainText('Nebenkosten');
  // Emptied, the field takes it away.
  await manuell(1);
  await expect(field).toHaveValue('Kaution');
  await field.fill('');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Miete');
  await expect(rows.nth(1)).not.toContainText('Kaution');
  // Löschen takes the Kommentar with the category: set again by hand, the old one doesn't come back.
  await manuell(2);
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(2)).not.toContainText('Nebenkosten');
  await manuell(2);
  await expect(field).toHaveValue('');
  await expect(field).toHaveAttribute('placeholder', 'optional');
  await wohnen('');
  await expect(rows.nth(2)).toContainText('Wohnen');
  await expect(rows.nth(2)).not.toContainText('Nebenkosten');
  // "Rückgängig" goes back step by step: the category set again, then Löschen, which brings the Kommentar back.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(2)).toContainText('Nebenkosten');
});

test('a typo never creates a category: "Meintest du …?" comes first; "Ohne" clears', async ({ page }) => {
  const row = page.getByTestId('tx').first();
  const dialog = categoryDialog(page);
  const pick = picker(page);
  await longPress(page, row.getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await pick.getByLabel('Suche').fill('Karte');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeEnabled();
  await pick.getByLabel('Suche').press('Enter'); // nothing similar exists: Enter creates
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(row).toContainText('Karte');
  await longPress(page, row.getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await expect(pick).toHaveCount(0); // they share a category already: the field shows it, no screen on top
  await expect(dialog.getByTestId('category-value')).toHaveText('Karte');
  await dialog.getByTestId('category-field').click();
  await pick.getByLabel('Suche').fill('Kaarte');
  await expect(pick.getByTestId('meintest-du')).toContainText('Karte');
  await pick.getByTestId('meintest-du').getByRole('button', { name: 'Karte' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('Karte');
  await longPress(page, row.getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await dialog.getByTestId('category-field').click();
  await pick.getByLabel('Suche').fill('Kaarte');
  await pick.getByLabel('Suche').press('Enter'); // Enter takes the near miss, it never creates "Kaarte"
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: 'Kaarte' })).toHaveCount(0);
  await expect(row).toContainText('Karte');
  await longPress(page, row.getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await dialog.getByTestId('category-field').click();
  await pick.getByRole('button', { name: 'Ohne' }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ohne');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(row).not.toContainText('Karte');
});

test('the back gesture closes the picker, then the dialog, without a change', async ({ page }) => {
  await longPress(page, page.getByTestId('tx').first().getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Manuell' }).click();
  await expect(picker(page)).toBeVisible();
  await page.goBack();
  await expect(picker(page)).toBeHidden();
  await expect(categoryDialog(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeEnabled(); // the import is still the last step
});

test('names keep case and spaces; a number chooses a category; new ones get the next free number (Vincent, 2026-12-08)', async ({ page }) => {
  const rows = page.getByTestId('tx');
  const dialog = categoryDialog(page);
  const pick = picker(page);
  const search = pick.getByLabel('Suche');
  const choose = async (row: number, typed: string, how: 'new' | 'Enter') => {
    await longPress(page, rows.nth(row).getByRole('button'));
    await bar(page).getByRole('button', { name: 'Manuell' }).click();
    await search.fill(typed);
    if (how === 'new') await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
    else await search.press('Enter');
    await expect(pick).toBeHidden();
  };
  await choose(1, 'freizeit > Sport & Gesundheit', 'new');
  await expect(dialog.getByTestId('category-value')).toHaveText('Freizeit · Sport & Gesundheit');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await choose(2, 'Ausgaben > BVE', 'new');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(1)).toContainText('Freizeit · Sport & Gesundheit');
  await expect(rows.nth(2)).toContainText('Ausgaben · BVE');

  // Every category shows its number, fixed when it was first saved: the next free one on its level; "1.1" and Enter
  // choose it. Nothing typed: the list in the order of the numbers.
  await longPress(page, rows.nth(3).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const list = pick.getByRole('list', { name: 'Kategorien' });
  await expect(list.getByTestId('category-option')).toHaveText(['1.1 Freizeit · Sport & Gesundheit', '2.1 Ausgaben · BVE']);
  // The old hyphenated spelling is the same category, not a new one.
  await search.fill('freizeit > sport-&-gesundheit');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  await search.fill('7');
  await expect(list).toHaveText('Keine Kategorie hat die Nummer 7.');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  // A number and a name: a new category below it.
  await search.fill('2 Kultur');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben · Kultur');
  await search.fill('1.1');
  await expect(list.getByTestId('category-option')).toHaveText(['1.1 Freizeit · Sport & Gesundheit']);
  await search.press('Enter');
  await expect(dialog.getByTestId('category-value')).toHaveText('Freizeit · Sport & Gesundheit');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(3)).toContainText('Freizeit · Sport & Gesundheit');
});

test('"›" opens a found category as the level, so a new one or a Vorgang goes below it (Vincent, 2026-12-09)', async ({ page }) => {
  const rows = page.getByTestId('tx');
  const dialog = categoryDialog(page);
  const pick = picker(page);
  const search = pick.getByLabel('Suche');
  for (const [row, who] of [
    [1, 'Vincent'],
    [2, 'Nats'],
  ] as const) {
    await longPress(page, rows.nth(row).getByRole('button'));
    await bar(page).getByRole('button', { name: 'Manuell' }).click();
    await search.fill(`Ausgaben > Falsches Konto > ${who}`);
    await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(rows.nth(row)).toContainText(`Falsches Konto · ${who}`);
  }
  await longPress(page, rows.nth(3).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await search.fill('falsch');
  const found = pick.locator('#cs-options li').filter({ hasText: 'Nats' });
  await expect(found).toHaveCount(1);
  // Typed on the top level, "Neue Kategorie" makes "Falsch" there; a Vorgang can't be on the top level, and the line under the buttons says how to get below one.
  await expect(pick.getByTestId('new-category')).toHaveText('Falsch');
  await expect(pick.getByTestId('new-vorgang')).toBeDisabled();
  await expect(pick.getByTestId('new-vorgang-why')).toHaveText('Vorgang nur unter einer Oberkategorie: › öffnet sie.');
  // "›" opens the found one as the level, a leaf too; it heads its list and can still be chosen.
  await found.getByRole('button', { name: 'Ebene öffnen: Nats' }).click();
  await expect(pick.getByTestId('category-path')).toHaveText(/Alle\s*›\s*Ausgaben\s*›\s*Falsches Konto\s*›\s*Nats/);
  await expect(search).toHaveValue('');
  await expect(pick.locator('#cs-options li').first()).toContainText('Ausgaben · Falsches Konto · Nats');
  await search.fill('Ikea Dezember');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben · Falsches Konto · Nats · Ikea Dezember');
  await expect(pick.getByTestId('new-vorgang-why')).toHaveCount(0);
  await pick.getByTestId('new-vorgang').click();
  // The field shows it as the open Vorgang it will be; "Speichern" saves both as one step.
  await expect(dialog.getByTestId('category-value').locator('[data-vorgang="open"]')).toHaveText('Ikea Dezember');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(3).locator('[data-vorgang="open"]')).toHaveText('Ikea Dezember');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Ikea Dezember')).toHaveCount(0);
  // Chosen again with "Neue Kategorie" it is a plain sub-category; the PC's → opens the row marked with ↓.
  await longPress(page, rows.nth(3).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await search.fill('nats');
  await search.press('ArrowDown');
  await search.press('ArrowRight');
  await expect(pick.getByTestId('category-path')).toHaveText(/Nats$/);
  await search.fill('Ikea Dezember');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben · Falsches Konto · Nats · Ikea Dezember');
  await expect(dialog.getByTestId('category-value').locator('[data-vorgang]')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(3)).toContainText('Nats · Ikea Dezember');
  await expect(rows.nth(3).locator('[data-vorgang]')).toHaveCount(0);
});
