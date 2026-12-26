import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, expectLevel, longPress, mark, openWith, picker, toLevel } from './helpers';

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
  await pick.getByLabel('Suche').fill('#ausgaben › wohnen');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › Wohnen');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(pick).toBeHidden();
  // Choosing only fills the field (Vincent, 2026-12-07: "nur Speichern speichert").
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Wohnen');
  await expect(rows.nth(1)).not.toContainText('Ausgaben › Wohnen');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Ausgaben › Wohnen');

  await longPress(page, rows.nth(2).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  // Levels: a node opens its level, a leaf is chosen at once (Vincent, 2026-12-07: no second tap at the bottom).
  await pick.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Ausgaben ›' }).click();
  await expectLevel(pick, ['Ausgaben']);
  await expect(pick.getByLabel('Suche')).not.toBeFocused(); // a tap on a level puts the keyboard away
  await pick.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Wohnen', exact: true }).click();
  await expect(pick).toBeHidden();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Wohnen');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(2)).toContainText('Ausgaben › Wohnen');

  // A typo finds it too.
  await longPress(page, rows.nth(3).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await pick.getByLabel('Suche').fill('wohnem');
  await pick.getByLabel('Suche').press('Tab');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(3)).toContainText('Ausgaben › Wohnen');

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(3)).not.toContainText('Ausgaben › Wohnen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(2)).not.toContainText('Ausgaben › Wohnen');
  await expect(rows.nth(1)).toContainText('Ausgaben › Wohnen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Ausgaben › Wohnen')).toHaveCount(0);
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
  await expect(rows.nth(1)).toContainText('Ausgaben › Wohnen › Strom');

  await longPress(page, rows.nth(2).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const level = pick.getByRole('group', { name: 'Ebene' });
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await level.getByRole('button', { name: 'Wohnen ›' }).click(); // has a level below: opens it
  await expectLevel(pick, ['Ausgaben', 'Wohnen']);
  // The back arrow and the back gesture go up one level; at the top they close the screen.
  await pick.getByRole('button', { name: 'Zurück' }).click();
  await expectLevel(pick, ['Ausgaben']);
  await page.goBack();
  await expectLevel(pick, []);
  await expect(pick).toBeVisible();
  // A tap on the path (on the PC a column's head) goes to that level.
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await level.getByRole('button', { name: 'Wohnen ›' }).click();
  await toLevel(pick, 'Ausgaben');
  await expectLevel(pick, ['Ausgaben']);
  await toLevel(pick, 'Alle');
  await expectLevel(pick, []);
  // "Neue Kategorie" under the open level.
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await level.getByRole('button', { name: 'Wohnen ›' }).click();
  await pick.getByLabel('Suche').fill('Gas');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › Wohnen › Gas');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Wohnen › Gas');
  // The field opens the screen again; at the top the back arrow closes it without a change.
  await dialog.getByTestId('category-field').click();
  await pick.getByRole('button', { name: 'Zurück' }).click();
  await expect(pick).toBeHidden();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Wohnen › Gas');
});

test('Kommentar and Nachverfolgen go with the category, as one step', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await mark(rows.nth(2).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const dialog = page.getByRole('dialog', { name: /Bearbeiten · 2/ });
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  // Kategorie, Kommentar, Nachverfolgen: the same order as in the rule editor (Vincent, 2026-12-07).
  await expect(dialog.getByRole('region', { name: 'Kategorie' }).locator('[data-testid="category-field"], input')).toHaveCount(3);
  await dialog.getByLabel('Kommentar', { exact: true }).fill('Kaution');
  await dialog.getByLabel('Nachverfolgen', { exact: true }).fill('Beleg suchen');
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
  const field = dialog.getByRole('textbox', { name: 'Kommentar' });
  const manuell = async (...n: number[]) => {
    await longPress(page, rows.nth(n[0]!).getByRole('button'));
    for (const i of n.slice(1)) await mark(rows.nth(i).getByRole('button'));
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
  await pick.getByLabel('Suche').fill('#Wohnen › Miete');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Miete');
  await expect(rows.nth(1)).toContainText('Kaution');
  await expect(rows.nth(2)).toContainText('Nebenkosten');
  // Emptied, the field takes it away.
  await manuell(1);
  await pick.getByRole('button', { name: 'Zurück' }).click(); // to the form below
  await expect(field).toHaveValue('Kaution');
  await field.fill('');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Miete');
  await expect(rows.nth(1)).not.toContainText('Kaution');
  // Löschen keeps the Kommentar since 2026-12-17 (Vincent: it is the transaction's own, for every transaction).
  await manuell(2);
  await pick.getByRole('button', { name: 'Zurück' }).click();
  await dialog.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(rows.nth(2)).not.toContainText('Wohnen');
  await expect(rows.nth(2)).toContainText('Nebenkosten');
  await manuell(2);
  await expect(field).toHaveValue('Nebenkosten');
  await page.keyboard.press('Escape'); // "Kategorie wählen"
  await page.keyboard.press('Escape'); // "Bearbeiten"
  await expect(dialog).toBeHidden();
});

// Vincent, 2026-12-09: "Man guckt sich Transaktionen mit Follow-up an, … weiß dann, wie man sie einkategorisiert. Mit
// einer Regel oder mit einer manuellen Kategorisierung. Dann kann das Follow-up weg."
async function followUpOn(page: Page, note: string, ...n: number[]) {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(n[0]!).getByRole('button'));
  for (const i of n.slice(1)) await mark(rows.nth(i).getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  const form = page.getByRole('dialog', { name: /^Bearbeiten · / });
  await form.getByLabel('Nachverfolgen', { exact: true }).fill(note);
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
}

test('Nachverfolgen in Manuell shows theirs; emptied, it closes theirs; "Verschiedene" keep, get or lose it together', async ({ page }) => {
  const rows = page.getByTestId('tx');
  const flagged = rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) });
  const dialog = categoryDialog(page);
  const pick = picker(page);
  const field = dialog.getByRole('textbox', { name: 'Nachverfolgen' });
  const trash = dialog.getByRole('button', { name: 'Nachverfolgen löschen' });
  const manuell = async (...n: number[]) => {
    await longPress(page, rows.nth(n[0]!).getByRole('button'));
    for (const i of n.slice(1)) await mark(rows.nth(i).getByRole('button'));
    await bar(page).getByRole('button', { name: 'Manuell' }).click();
  };
  const wohnen = async () => {
    await pick.getByLabel('Suche').fill('#Wohnen');
    await pick.getByLabel('Suche').press('Enter');
    await expect(pick).toBeHidden();
  };
  const save = async () => {
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
  };
  await followUpOn(page, 'Beleg suchen', 1, 2);
  await followUpOn(page, 'Quittung', 3);
  await expect(flagged).toHaveCount(3);

  // They share one: it stands in the field; emptied, it goes with the category in one step.
  await manuell(1, 2);
  await wohnen();
  await expect(field).toHaveValue('Beleg suchen');
  // The trash icon empties the whole field (Vincent, 2026-12-10), as deleting its text does.
  await trash.click();
  await expect(field).toHaveValue('');
  await expect(trash).toBeDisabled();
  await save();
  await expect(rows.nth(1)).toContainText('Wohnen');
  await expect(flagged).toHaveCount(1);
  await expect(rows.nth(1)).not.toContainText('Beleg suchen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(flagged).toHaveCount(3);
  await expect(rows.nth(1)).not.toContainText('Wohnen');

  // Theirs differ (one has none): "Verschiedene"; left as it is, each keeps its own.
  await manuell(2, 3, 4);
  await wohnen();
  await expect(field).toHaveValue('');
  await expect(field).toHaveAttribute('placeholder', 'Verschiedene');
  // The trash icon is always there (Vincent, 2026-12-10), greyed out while there is nothing to delete.
  await expect(dialog.getByRole('button', { name: 'Kommentar löschen' })).toBeDisabled(); // theirs are the same: none
  await expect(trash).toBeEnabled();
  await save();
  await expect(rows.nth(2)).toContainText('Wohnen');
  await expect(rows.nth(2)).toContainText('Beleg suchen');
  await expect(rows.nth(3)).toContainText('Quittung');
  await expect(flagged).toHaveCount(3);

  // The trash icon in the field takes them away from all.
  await manuell(2, 3, 4);
  await pick.getByRole('button', { name: 'Zurück' }).click(); // they share Wohnen: nothing to choose
  await expect(field).toHaveAttribute('placeholder', 'Verschiedene');
  await trash.click();
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('placeholder', 'optional');
  await expect(trash).toBeDisabled(); // nothing left to delete
  await save();
  await expect(flagged).toHaveCount(1);
  await expect(rows.nth(2)).toContainText('Wohnen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(flagged).toHaveCount(3);

  // Typed, the text goes to all of them.
  await manuell(2, 3, 4);
  await pick.getByRole('button', { name: 'Zurück' }).click();
  await field.fill('Rückruf');
  await save();
  await expect(flagged).toHaveCount(4);
  for (const i of [2, 3, 4]) await expect(rows.nth(i)).toContainText('Rückruf');
  await expect(rows.nth(1)).toContainText('Beleg suchen');

  // The bar's "Nachverfolgen" says "Verschiedene" too.
  await longPress(page, rows.nth(1).getByRole('button'));
  await mark(rows.nth(2).getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  const form = page.getByRole('dialog', { name: /^Bearbeiten · / });
  await expect(form.getByLabel('Nachverfolgen', { exact: true })).toHaveAttribute('placeholder', 'Verschiedene');
});

test('a new rule from transactions with Nachverfolgen: "Nachverfolgen der Ausgewählten", emptied it goes with the rule', async ({ page }) => {
  const rows = page.getByTestId('tx');
  const flagged = rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) });
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  const selected = editor.getByRole('textbox', { name: 'Nachverfolgen der Ausgewählten' });
  const own = editor.getByRole('textbox', { name: 'Nachverfolgen', exact: true });
  const ruleFrom = async (...n: number[]) => {
    await longPress(page, rows.nth(n[0]!).getByRole('button'));
    for (const i of n.slice(1)) await mark(rows.nth(i).getByRole('button'));
    await (await barAction(page, 'Regel')).click();
    await expect(editor).toBeVisible();
  };
  // Without an open one among them, the field isn't there.
  await ruleFrom(1, 2);
  await expect(selected).toHaveCount(0);
  await editor.getByRole('button', { name: 'Schließen' }).click();

  await followUpOn(page, 'Vertrag prüfen', 1, 2);
  await ruleFrom(1, 2);
  await expect(selected).toHaveValue('Vertrag prüfen');
  await expect(editor.getByTestId('selected-followup-hint')).toHaveText('Nur für die 2 ausgewählten Umsätze');
  // The rule's own one stays empty: it would go to future imports too.
  await expect(own).toHaveValue('');
  await editor.getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await selected.fill('');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  await expect(rows.nth(1)).toContainText('Wohnen');
  await expect(flagged).toHaveCount(0);
  // Rule and the closed Nachverfolgen are one step.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(flagged).toHaveCount(2);
  await expect(rows.nth(1)).not.toContainText('Wohnen');

  // Different ones: "Verschiedene", untouched each keeps its own; the rule's own note is added after it.
  await followUpOn(page, 'Anderes', 2);
  await ruleFrom(1, 2);
  await expect(selected).toHaveValue('');
  await expect(selected).toHaveAttribute('placeholder', 'Verschiedene');
  await expect(editor.getByRole('button', { name: 'Nachverfolgen der Ausgewählten löschen' })).toBeEnabled();
  await editor.getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await own.fill('Mietvertrag');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  await expect(rows.nth(1)).toContainText('Vertrag prüfen · Mietvertrag');
  await expect(rows.nth(2)).toContainText('Anderes · Mietvertrag');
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
  // "Manuell" goes straight to the choice, also with a category set by hand (Vincent, 2026-12-26); the field below shows it.
  await expect(pick).toBeVisible();
  await expect(dialog.getByTestId('category-value')).toHaveText('Karte');
  await pick.getByLabel('Suche').fill('Kaarte');
  // On the top level the near miss is a box above: "Meintest du" below never repeats it (Vincent, 2026-12-10).
  const karte = pick.getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Karte', exact: true });
  await expect(karte).toHaveCount(1);
  await expect(pick.getByTestId('meintest-du')).toHaveCount(0);
  await karte.click();
  // The same category again changes nothing: Speichern stays off.
  await expect(dialog.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await dialog.getByTestId('category-field').click();
  await pick.getByLabel('Suche').fill('Kaarte');
  await pick.getByLabel('Suche').press('Enter'); // Enter takes the near miss, it never creates "Kaarte"
  await expect(dialog.getByTestId('category-value')).toHaveText('Karte');
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: 'Kaarte' })).toHaveCount(0);
  await expect(row).toContainText('Karte');
  await longPress(page, row.getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await pick.getByRole('button', { name: 'Ohne' }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ohne');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(row).not.toContainText('Karte');
});

test('a leaf box chooses by its name and opens by its "›"; after choosing, back returns to "Kategorie wählen" as it was left, once (Vincent, 2026-12-10)', async ({ page }) => {
  const rows = page.getByTestId('tx');
  const dialog = categoryDialog(page);
  const pick = picker(page);
  const search = pick.getByLabel('Suche');
  const level = pick.getByRole('group', { name: 'Ebene' });
  await longPress(page, rows.nth(1).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await search.fill('Ausgaben > Wohnen > Miete');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();

  await longPress(page, rows.nth(2).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await level.getByRole('button', { name: 'Ausgaben ›' }).click(); // only a level: a tap opens it
  await level.getByRole('button', { name: 'Wohnen ›' }).click();
  await level.getByRole('button', { name: 'Miete', exact: true }).click(); // a leaf: its name chooses it
  await expect(pick).toBeHidden();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Wohnen › Miete');
  await dialog.getByLabel('Kommentar', { exact: true }).fill('Juli');
  // Back: "Kategorie wählen" where it was left; its "›" opens the leaf, so a new one goes below it.
  await page.goBack();
  await expectLevel(pick, ['Ausgaben', 'Wohnen']);
  await expect(level.getByRole('button', { name: 'Miete', exact: true }).locator('..')).toHaveClass(/selected/);
  await level.getByRole('button', { name: 'Ebene öffnen: Miete' }).click();
  await search.fill('Nebenkosten');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › Wohnen › Miete › Nebenkosten');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Wohnen › Miete › Nebenkosten');
  await expect(dialog.getByLabel('Kommentar', { exact: true })).toHaveValue('Juli'); // the form keeps what was typed
  // Back again: the picker with its text; left without choosing, the next back closes the dialog.
  await page.goBack();
  await expect(search).toHaveValue('Nebenkosten');
  await toLevel(pick, 'Alle');
  await pick.getByRole('button', { name: 'Zurück' }).click();
  await expect(pick).toBeHidden();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Wohnen › Miete › Nebenkosten');
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(rows.nth(2)).not.toContainText('Nebenkosten');
});

test('"Manuell" and the rule editor never choose a level with sub-categories, unless only Vorgänge lie below it (Vincent, 2026-12-10)', async ({ page }) => {
  const rows = page.getByTestId('tx');
  const dialog = categoryDialog(page);
  const pick = picker(page);
  const search = pick.getByLabel('Suche');
  const level = pick.getByRole('group', { name: 'Ebene' });
  const choose = async (row: number, path: string, button = 'Neue Kategorie') => {
    await longPress(page, rows.nth(row).getByRole('button'));
    await bar(page).getByRole('button', { name: 'Manuell' }).click();
    await search.fill(path);
    await pick.getByRole('button', { name: button }).click();
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
  };
  await choose(1, 'Ausgaben > Wohnen');
  await choose(2, 'Ausgaben > Wohnen > Strom');
  await choose(3, 'Ausgaben > Urlaub');
  await choose(4, 'Ausgaben > Urlaub > Teneriffa', 'Neuer Vorgang');

  await longPress(page, rows.nth(0).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  // "Wohnen" has a sub-category: its box only opens it. "Urlaub" has only a Vorgang below: its name chooses it.
  await expect(level.getByRole('button', { name: 'Wohnen ›' })).toBeVisible();
  await expect(level.getByRole('button', { name: 'Ebene öffnen: Wohnen' })).toHaveCount(0);
  await expect(level.getByRole('button', { name: 'Ebene öffnen: Urlaub' })).toBeVisible();
  // Typed on its own level, it is no "Neue Kategorie" and not repeated in the list; the line under the buttons says why.
  await search.fill('Wohnen');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  await expect(pick.getByTestId('node-why')).toHaveText('„Wohnen“ hat Unterkategorien: › öffnet sie.');
  await expect(pick.getByTestId('category-option').filter({ hasText: /Wohnen$/ })).toHaveCount(0);
  // From the top the search finds it as a level: a tap opens it, so a new Vorgang goes right below it (Vincent, 2026-12-22).
  await search.fill('');
  await toLevel(pick, 'Alle');
  await search.fill('Wohnen');
  const found = pick.getByTestId('category-option');
  await expect(found.first()).toHaveText('Ausgaben › Wohnen');
  await expect(found.filter({ hasText: 'Strom' })).toHaveCount(1);
  await found.first().click();
  await expect(pick).toBeVisible();
  await expectLevel(pick, ['Ausgaben', 'Wohnen']);
  await search.fill('Umzug 2026');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › Wohnen › Umzug 2026');
  await expect(pick.getByRole('button', { name: 'Neuer Vorgang' })).toBeEnabled();
  // Enter opens it too.
  await search.fill('');
  await toLevel(pick, 'Alle');
  await search.fill('Wohnen');
  await search.press('Enter');
  await expectLevel(pick, ['Ausgaben', 'Wohnen']);
  await toLevel(pick, 'Ausgaben');
  await level.getByRole('button', { name: 'Urlaub', exact: true }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Urlaub');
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

test('names keep case and spaces; no numbers: the boxes keep the order, a name may start with a digit (Vincent, 2026-12-11)', async ({ page }) => {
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
  await expect(dialog.getByTestId('category-value')).toHaveText('Freizeit › Sport & Gesundheit');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await choose(2, 'Ausgaben > BVE', 'new');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(1)).toContainText('Freizeit › Sport & Gesundheit');
  await expect(rows.nth(2)).toContainText('Ausgaben › BVE');

  // No numbers (Vincent, 2026-12-11): the boxes keep the order the categories were first saved in. Nothing typed: no
  // list, only the boxes (Vincent, 2026-12-10).
  await longPress(page, rows.nth(3).getByRole('button'));
  await bar(page).getByRole('button', { name: 'Manuell' }).click();
  const list = pick.getByRole('list', { name: 'Kategorien' });
  await expect(list).toHaveCount(0);
  await expect(search).toHaveAttribute('placeholder', 'Suche oder neu, Ebenen mit >');
  await expect(pick.getByRole('group', { name: 'Ebene' }).getByRole('button')).toHaveText([/^Freizeit\s*1\s*›$/, /^Ausgaben\s*1\s*›$/]); // a Knoten shows its number of sub-categories
  // With the first character the list comes, without what the boxes show.
  await search.fill('Aus');
  await expect(list.getByTestId('category-option')).toHaveText(['Ausgaben › BVE']);
  await expect(pick.getByRole('group', { name: 'Ebene' }).getByRole('button')).toHaveText([/^Ausgaben\s*1\s*›$/]);
  // The old hyphenated spelling is the same category, not a new one.
  await search.fill('freizeit > sport-&-gesundheit');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeDisabled();
  // A near miss that is no box stays "Meintest du …?" below.
  await search.fill('Ausgaben > BVR');
  await expect(pick.getByTestId('meintest-du')).toContainText('Ausgaben › BVE');
  // A name may start with a digit: nothing reads it as a number any more.
  await search.fill('Ausgaben > 2026 Urlaub');
  await expect(pick.getByRole('button', { name: 'Neue Kategorie' })).toBeEnabled();
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › 2026 Urlaub');
  await search.fill('Freizeit > Sport');
  await search.press('Enter');
  await expect(dialog.getByTestId('category-value')).toHaveText('Freizeit › Sport & Gesundheit');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(3)).toContainText('Freizeit › Sport & Gesundheit');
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
    await expect(rows.nth(row)).toContainText(`Falsches Konto › ${who}`);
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
  // "›" opens the found one as the level, a leaf too; the path shows it, nothing below repeats it (Vincent, 2026-12-10).
  await found.getByRole('button', { name: 'Ebene öffnen: Nats' }).click();
  await expectLevel(pick, ['Ausgaben', 'Falsches Konto', 'Nats']);
  await expect(search).toHaveValue('');
  await expect(pick.locator('#cs-options')).toHaveCount(0);
  await expect(pick.getByRole('group', { name: 'Ebene' }).getByRole('button')).toHaveCount(0);
  await search.fill('Ikea Dezember');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › Falsches Konto › Nats › Ikea Dezember');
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
  await expectLevel(pick, ['Ausgaben', 'Falsches Konto', 'Nats']);
  await search.fill('Ikea Dezember');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(dialog.getByTestId('category-value')).toHaveText('Ausgaben › Falsches Konto › Nats › Ikea Dezember');
  await expect(dialog.getByTestId('category-value').locator('[data-vorgang]')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.nth(3)).toContainText('Nats › Ikea Dezember');
  await expect(rows.nth(3).locator('[data-vorgang]')).toHaveCount(0);
});

test('Bearbeiten: the empty Kategorie field names the rule by its Name, else its number, never its condition (Vincent, 2026-12-17)', async ({ page }) => {
  const rule = (comment: string) =>
    JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben › Wohnen', comment, pos: 0 }) + '\n';
  for (const [comment, shown] of [
    ['', 'Wohnen · Regel 1'],
    ['Miete', 'Wohnen · Regel „Miete“'],
  ] as const) {
    await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule(comment) }, 'handy');
    await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
    const row = page.getByTestId('tx').filter({ hasText: 'Wohnen' }).first();
    await mark(row.getByRole('button'));
    await (await barAction(page, 'Kommentar')).click();
    await expect(categoryDialog(page).getByTestId('category-value')).toHaveText(shown);
  }
});
