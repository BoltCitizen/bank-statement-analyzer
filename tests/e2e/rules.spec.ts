import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, longPress, mark, openRule, openWith, picker, ruleFilter, sortRules } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = (seq: number, id: string, when: string, category: string, pos: number) =>
  JSON.stringify({ v: 4, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, type: 'rule', rule: id, when, category, comment: '', pos }) + '\n';

async function start(page: Page, log = '') {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + log }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await expect(page.getByRole('heading', { name: 'Regeln', level: 1 })).toBeVisible();
}

const sortable = () =>
  rule(2, 'r_none', 'verwendungszweck contains "Nirgends"', 'Wohnen', 0) + rule(3, 'r_rent', 'verwendungszweck contains "Contract"', 'Auto', 1) + rule(4, 'r_visa', 'verwendungszweck contains "VISA"', 'Karte', 2);

test('every head sorts the rules, only the view; "Reihenfolge" ends it', async ({ page }) => {
  await start(page, sortable());
  const counts = page.getByTestId('rule-count');
  const numbers = page.getByTestId('rule-nr');
  await expect(counts).toHaveText(['0', '4', '1']);
  if (page.viewportSize()!.width >= 600) {
    // The PC: a click each (Vincent, 2026-12-29): most, fewest, the rules' order; nothing moves.
    const head = page.getByTestId('rth-count').getByRole('button');
    const { x, y } = (await head.boundingBox())!;
    await head.click();
    await expect(counts).toHaveText(['4', '1', '0']);
    await expect(numbers).toHaveText(['2', '3', '1']); // the rules keep their numbers: the order they apply in
    expect(await head.boundingBox()).toMatchObject({ x, y });
    await expect(page.getByRole('columnheader', { name: 'Umsätze' })).toHaveAttribute('aria-sort', 'descending');
    await head.click();
    await expect(counts).toHaveText(['0', '1', '4']);
    await head.click();
    await expect(numbers).toHaveText(['1', '2', '3']);
    await page.getByTestId('rth-category').getByRole('button').click();
    await expect(numbers).toHaveText(['2', '3', '1']);
    await page.getByTestId('rth-nr').getByRole('button').click();
    await page.getByTestId('rth-nr').getByRole('button').click();
    await expect(numbers).toHaveText(['3', '2', '1']);
  } else {
    await sortRules(page, page, 'count', 'Umsätze', 'Absteigend');
    await expect(numbers).toHaveText(['2', '3', '1']);
    await sortRules(page, page, 'count', 'Umsätze', 'Reihenfolge der Regeln');
    await expect(numbers).toHaveText(['1', '2', '3']);
    await sortRules(page, page, 'nr', 'Nr.', 'Absteigend');
    await expect(numbers).toHaveText(['3', '2', '1']);
  }
  await page.getByTestId('sort-toggle').click();
  await expect(numbers).toHaveText(['1', '2', '3']);
  await expect(page.getByTestId('rth-count').getByRole('button')).toBeDisabled();
  // Sorting in "Tabelle" ends the mode, as it shows the rules' own order.
  await page.getByRole('button', { name: 'Tabelle' }).click();
  const table = page.getByRole('dialog', { name: 'Tabelle' });
  await expect(table.getByText('Reihenfolge der Regeln.')).toBeVisible();
  await table.getByLabel('Sortieren nach').selectOption({ label: 'Umsätze' });
  await table.getByLabel('Danach sortieren nach').selectOption({ label: 'Name' });
  await expect(table.getByTestId('sort-level')).toHaveCount(2);
  await table.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('sort-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(numbers).toHaveText(['2', '3', '1']);
  await page.getByRole('button', { name: 'Tabelle' }).click();
  await table.getByRole('button', { name: 'Spalten, Sortierung und Filter zurücksetzen' }).click();
  await table.getByRole('button', { name: 'Schließen' }).click();
  await expect(numbers).toHaveText(['1', '2', '3']);
});

test('every column of the rules filters like a transaction list; what a filter hides leaves the selection', async ({ page }) => {
  await start(page, sortable());
  const wide = page.viewportSize()!.width >= 600;
  const numbers = page.getByTestId('rule-nr');
  const category = await ruleFilter(page, page, 'category', 'Kategorie');
  await expect(category.getByRole('list', { name: 'Werte' }).getByRole('button')).toHaveText([/Auto\s*1/, /Karte\s*1/, /Wohnen\s*1/]);
  await category.getByRole('list', { name: 'Werte' }).getByRole('button', { name: /Auto/ }).click();
  await category.getByRole('list', { name: 'Werte' }).getByRole('button', { name: /Wohnen/ }).click();
  await category.getByRole('button', { name: 'Schließen' }).click();
  await expect(numbers).toHaveText(['1', '2']);
  await expect(page.getByTestId('rules-shown')).toHaveText('2 von 3');
  await page.getByRole('checkbox', { name: 'Alle markieren' }).check();
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  const count = await ruleFilter(page, page, 'count', 'Umsätze');
  await count.getByLabel('Bis').fill('x');
  await expect(count.getByText('Keine ganze Zahl')).toBeVisible();
  await count.getByLabel('Bis').fill('0');
  await count.getByRole('button', { name: 'Schließen' }).click();
  await expect(numbers).toHaveText(['1']);
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  if (wide) {
    await expect(page.getByTestId('filter-chip')).toHaveText(['Kategorie: Auto, Wohnen', 'Umsätze: bis 0']);
    await page.getByRole('button', { name: 'Filter entfernen: Umsätze' }).click();
    await page.getByRole('button', { name: 'Filter entfernen: Kategorie' }).click();
  } else {
    await page.getByTestId('filters-button').click();
    const active = page.getByRole('dialog', { name: 'Aktive Filter' });
    await expect(active.getByTestId('active-filter')).toHaveText(['Kategorie: Auto, Wohnen', 'Umsätze: bis 0']);
    await active.getByRole('button', { name: 'Alle löschen' }).click();
  }
  await expect(numbers).toHaveText(['1', '2', '3']);
  if (!wide) return;
  // The PC: a right-click on a cell filters by its value, as in the transactions.
  await page.getByTestId('rule').nth(1).locator('[data-col="category"]').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Filtern nach „Auto“/ }).click();
  await page.getByRole('dialog', { name: 'Filter · Kategorie' }).getByRole('button', { name: 'Schließen' }).click();
  await expect(numbers).toHaveText(['2']);
});

test('builds a rule in the chip line and it categorizes', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  // A full screen on every window size, the laptop too (Vincent, 2026-12-07).
  expect((await dialog.boundingBox())!.width).toBe(page.viewportSize()!.width);
  const save = dialog.getByRole('button', { name: 'Speichern' });
  await expect(save).toBeDisabled();
  const line = dialog.getByTestId('cond-input');
  await line.fill('Contract');
  await expect(dialog.getByRole('option').first()).toHaveText('Verwendungszweck enthält "Contract"');
  await line.press('Enter');
  await line.fill('und');
  await line.press('Enter');
  await line.fill('btrg');
  await line.press('Tab');
  // The new chip opens for its value; until then it is open (grey) and saving is blocked.
  await expect(dialog.getByTestId('rule-problem')).toHaveText('Betrag: Wert fehlt.');
  await dialog.getByRole('radio', { name: '<', exact: true }).click();
  await dialog.getByLabel('Betrag in €').fill('0');
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await expect(dialog.getByTestId('cond-chip')).toHaveText(['Verwendungszweck enthält "Contract"', 'Betrag < 0']);
  await expect(dialog.getByTestId('matches')).toHaveText('4');
  await expect(dialog.getByTestId('rule-problem')).toHaveText('Kategorie wählen.');
  await dialog.getByTestId('category-field').click();
  const pick = picker(page);
  await pick.getByLabel('Suche').fill('wohnen');
  await pick.getByRole('button', { name: 'Neue Kategorie' }).click();
  // Choosing only fills the field; only "Speichern" saves (Vincent, 2026-12-07).
  await expect(pick).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('category-value')).toHaveText('Wohnen');
  await expect(dialog.getByTestId('rule-problem')).toHaveText('');
  await save.click();
  await expect(dialog).toBeHidden();
  const row = page.getByTestId('rule');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Verwendungszweck enthält "Contract" UND Betrag < 0');
  await expect(row).toContainText('4');
  await expect(row).toContainText('Wohnen');

  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(page.getByTestId('tx').filter({ hasText: 'Wohnen' })).toHaveCount(4);
});

test('mixing UND and ODER is marked red and blocks saving', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  const line = dialog.getByTestId('cond-input');
  for (const t of ['Contract', 'und', 'VISA', 'oder', 'Miete']) {
    await line.fill(t);
    await line.press('Enter');
  }
  await expect(dialog.getByTestId('rule-problem')).toHaveText('UND und ODER auf einer Ebene: Klammern setzen.');
  await expect(dialog.getByTestId('word').nth(1)).toHaveClass(/bad/);
  // Backspace deletes the token before the cursor.
  await line.press('Backspace');
  await line.press('Backspace');
  await expect(dialog.getByTestId('cond-chip')).toHaveCount(2);
  await expect(dialog.getByTestId('rule-problem')).not.toHaveText(/Klammern/);
  // The back gesture closes the editor without saving.
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Noch keine Regeln.')).toBeVisible();
});

test('long press selects rules to delete; Rückgängig brings them back', async ({ page }) => {
  await start(page, rule(2, 'r_a', 'verwendungszweck contains "Contract"', 'Wohnen', 0) + rule(3, 'r_b', 'betrag < 0', 'Sonstiges', 1));
  const rows = page.getByTestId('rule');
  await expect(rows).toHaveText([/Contract.*Wohnen.*4/, /Betrag < 0.*Sonstiges.*1/]);
  const second = rows.nth(1).getByRole('button').first();
  await second.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await expect(page.getByRole('dialog')).toHaveCount(0); // a long press does not open the rule
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Contract');
});

const three = () =>
  rule(2, 'r_a', 'verwendungszweck contains "Contract"', 'Wohnen', 0) + rule(3, 'r_b', 'betrag < 0', 'Sonstiges', 1) + rule(4, 'r_c', 'verwendungszweck contains "VISA"', 'Karte', 2);

/** Drags a rule's grip with the mouse onto the middle of another row (pointer events, like a finger). */
async function drag(page: Page, from: number, to: number, below = false) {
  const rows = page.getByTestId('rule');
  const grip = (await rows.nth(from).getByRole('button', { name: /^Verschieben/ }).boundingBox())!;
  const target = (await rows.nth(to).boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, target.y + target.height * (below ? 0.9 : 0.1), { steps: 8 });
  await page.mouse.up();
}

test('every rule has its number; in "Reihenfolge" the grip drags it to another place, one step for Rückgängig', async ({ page }) => {
  await start(page, three());
  const rows = page.getByTestId('rule');
  await expect(page.getByTestId('rule-nr')).toHaveText(['1', '2', '3']);
  // Without the mode no grip; with it the grip stands left of the number (Vincent, 2026-12-08: same in every list).
  await expect(page.locator('[data-grip]')).toHaveCount(0);
  const sort = page.getByRole('button', { name: 'Reihenfolge', exact: true });
  await sort.click();
  await expect(sort).toHaveAttribute('aria-pressed', 'true');
  const g = (await rows.first().getByRole('button', { name: /^Verschieben/ }).boundingBox())!;
  const nr = (await page.getByTestId('rule-nr').first().boundingBox())!;
  expect(g.x + g.width).toBeLessThanOrEqual(nr.x);
  // The first match decides: moved before "Contract", "Betrag < 0" decides all five.
  await drag(page, 1, 0);
  await expect(rows).toHaveText([/Betrag < 0.*Sonstiges.*5/, /Contract.*Wohnen.*0/, /VISA.*Karte.*0/]);
  await expect(page.getByTestId('rule-nr')).toHaveText(['1', '2', '3']);
  // Down past the last one: to the end.
  await drag(page, 0, 2, true);
  await expect(rows).toHaveText([/Contract.*Wohnen.*4/, /VISA.*Karte.*1/, /Betrag < 0.*Sonstiges.*0/]);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveText([/Betrag < 0/, /Contract/, /VISA/]);
  // A drag that ends where it started changes nothing.
  await drag(page, 1, 1);
  await expect(rows).toHaveText([/Betrag < 0/, /Contract/, /VISA/]);
  // The opened rule shows its number.
  await openRule(rows.nth(2).locator('button.rule'));
  await expect(page.getByRole('heading', { name: 'Regel 3', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Schließen' }).first().click();
  // The back gesture ends the mode, like a selection. On the PC the double click left the rule selected (Vincent,
  // 2026-12-13): that ends first.
  await expect(sort).toHaveAttribute('aria-pressed', 'true');
  if (test.info().project.name !== 'phone') {
    await expect(page.getByTestId('selected-count')).toHaveText('1');
    await page.goBack();
    await expect(page.getByTestId('selected-count')).toHaveCount(0);
    await expect(sort).toHaveAttribute('aria-pressed', 'true');
  }
  await page.goBack();
  await expect(sort).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-grip]')).toHaveCount(0);
});

test('the grip moves with ↑/↓ and keeps the focus; a selected block moves together', async ({ page }) => {
  await start(page, three());
  const rows = page.getByTestId('rule');
  await page.getByRole('button', { name: 'Reihenfolge', exact: true }).click();
  const grip = rows.nth(2).getByRole('button', { name: /^Verschieben/ });
  await grip.focus();
  await page.keyboard.press('ArrowUp');
  await expect(rows).toHaveText([/Contract/, /VISA/, /Betrag < 0/]);
  await expect(rows.nth(1).getByRole('button', { name: /^Verschieben/ })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(rows).toHaveText([/VISA/, /Contract/, /Betrag < 0/]);
  await page.keyboard.press('ArrowUp'); // already first
  await expect(rows).toHaveText([/VISA/, /Contract/, /Betrag < 0/]);
  // Two selected ones go as one block.
  await longPress(page, rows.nth(0).locator('button.rule'));
  await mark(rows.nth(1).locator('button.rule'));
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await rows.nth(1).getByRole('button', { name: /^Verschieben/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows).toHaveText([/Betrag < 0/, /VISA/, /Contract/]);
  await expect(page.getByTestId('selected-count')).toHaveText('2');
});

test('the search finds rules by text or number; "Ohne Name" and "Namen vorschlagen"', async ({ page }) => {
  await start(page, three());
  const rows = page.getByTestId('rule');
  const search = page.getByLabel('Suche');
  await search.fill('wohnen');
  await expect(rows).toHaveText([/Contract/]);
  await expect(page.getByTestId('rules-shown')).toHaveText('1 von 3');
  await search.fill('3');
  await expect(rows).toHaveText([/VISA/]);
  await expect(page.getByTestId('rule-nr')).toHaveText(['3']);
  await search.fill('nichts davon');
  await expect(rows).toHaveCount(0);
  await expect(page.getByText('Keine Regel passt.')).toBeVisible();
  await search.fill('');
  await expect(rows).toHaveCount(3);
  // None has a Name yet: select them all and let the app name them, in one step.
  await page.getByRole('button', { name: 'Ohne Name' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('checkbox', { name: 'Alle markieren' }).check();
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Namen vorschlagen' }).click();
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  // "Contract" and "VISA": the other party all their transactions share; "Betrag < 0" (two parties) has none.
  await expect(rows).toHaveText([/Betrag < 0/]);
  await page.getByRole('button', { name: 'Ohne Name' }).click();
  await expect(rows.nth(0)).toContainText('Landlord');
  await expect(rows.nth(2)).toContainText('Firma/Ausland');
  await search.fill('landlord');
  await expect(rows).toHaveText([/Contract/]);
  await search.fill('');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.nth(0)).not.toContainText('Landlord');
});

test('the editor suggests a Name for a saved rule; empty, the condition shows grey', async ({ page }) => {
  await start(page, three());
  await openRule(page.getByTestId('rule').first().getByRole('button').first());
  const dialog = page.getByRole('dialog', { name: 'Regel 1' });
  const name = dialog.getByTestId('rule-name');
  await expect(name).toHaveValue('');
  await expect(name).toHaveAttribute('placeholder', 'Verwendungszweck enthält "Contract"');
  await dialog.getByRole('button', { name: 'Namen vorschlagen' }).click();
  await expect(name).toHaveValue('Landlord');
  await expect(dialog.getByRole('button', { name: 'Namen vorschlagen' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Name zurücksetzen' }).click();
  await expect(name).toHaveValue('');
  await dialog.getByRole('button', { name: 'Namen vorschlagen' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('rule').first()).toContainText('Landlord');
  // On the PC the double click left the rule selected (Vincent, 2026-12-13); Escape ends it.
  if (test.info().project.name !== 'phone') await page.keyboard.press('Escape');
  // A new rule has no "Vorschlagen": its Name follows the suggestion already.
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  await expect(page.getByRole('dialog', { name: 'Neue Regel' }).getByRole('button', { name: 'Namen vorschlagen' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Neue Regel' }).getByTestId('rule-name')).toHaveAttribute('placeholder', 'optional');
});

test('a tap opens a stored rule with its chips', async ({ page }) => {
  await start(page, rule(2, 'r_a', 'verwendungszweck contains ("Contract" OR "Miete") AND NOT betrag > 0', 'Wohnen', 0));
  await openRule(page.getByTestId('rule').getByRole('button').first());
  const dialog = page.getByRole('dialog', { name: 'Regel' });
  await expect(dialog.getByTestId('cond-chip')).toHaveText(['Verwendungszweck enthält "Contract" oder "Miete"', 'Betrag > 0']);
  await expect(dialog.getByTestId('word')).toHaveText(['UND', 'NICHT']);
  await expect(dialog.getByTestId('category-value')).toHaveText('Wohnen');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeEnabled(); // the import is still undoable; saving unchanged added no step
});

test('a rule is deleted only through the selection: no trash icon in its row (Vincent, 2026-12-29)', async ({ page }) => {
  await start(page, rule(2, 'r_a', 'verwendungszweck contains "Contract"', 'Wohnen', 0) + rule(3, 'r_b', 'betrag > 0', 'Einkommen', 1));
  const rows = page.getByTestId('rule');
  await expect(rows).toHaveCount(2);
  // The rule itself and its count button, nothing else.
  await expect(rows.first().getByRole('button')).toHaveCount(2);
  await longPress(page, rows.first().locator('button.rule'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Betrag > 0');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows).toHaveCount(2);
});

test('phone keyboards: deleting in the empty line removes the chip before the cursor', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  const line = dialog.getByTestId('cond-input');
  for (const t of ['Contract', 'und', 'VISA']) {
    await line.fill(t);
    await line.press('Enter');
  }
  await expect(dialog.getByTestId('cond-chip')).toHaveCount(2);
  // Gboard sends no Backspace keydown for an empty field: only the input event with the sentinel gone.
  await line.evaluate((el: HTMLInputElement) => {
    el.value = '';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  });
  await expect(dialog.getByTestId('cond-chip')).toHaveCount(1);
  await expect(dialog.getByTestId('word')).toHaveCount(1);
  await expect(line).toBeFocused(); // the same field stays, so the keyboard stays open
  // Typed text is kept clean of the sentinel.
  await line.fill('Miete');
  await expect(dialog.getByRole('option').first()).toContainText('Miete');
});

test('the cursor goes where the finger lands: left half of a chip = before it, free space = nearest gap', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  const line = dialog.getByTestId('cond-input');
  await line.fill('Contract');
  await line.press('Enter');
  const chip = dialog.getByTestId('cond-chip').first();
  const box = (await chip.boundingBox())!;
  await chip.click({ position: { x: 4, y: box.height / 2 } });
  const edit = page.getByRole('dialog', { name: 'Bedingung ändern' }); // its own screen above the editor
  await expect(edit).toBeVisible();
  // One text field; another only on "Oder anderer Text" (Vincent, 2026-12-07: no empty "oder" field).
  await expect(edit.getByRole('textbox')).toHaveCount(1);
  await expect(edit.getByRole('textbox', { name: 'Text' })).not.toHaveValue('');
  await edit.getByRole('button', { name: 'Oder anderer Text' }).click();
  await expect(edit.getByRole('textbox', { name: 'oder' })).toBeFocused();
  await expect(edit.getByRole('button', { name: 'Oder anderer Text' })).toBeDisabled(); // not two empty ones
  await page.goBack(); // back closes only the chip screen
  await expect(edit).toBeHidden();
  await expect(dialog).toBeVisible();
  await line.fill('nicht'); // the cursor stayed before the chip
  await line.press('Enter');
  const texts = await dialog.locator('[data-idx]').evaluateAll((els) => els.sort((a, b) => Number((a as HTMLElement).style.order) - Number((b as HTMLElement).style.order)).map((e) => e.textContent?.trim()));
  expect(texts[0]).toBe('NICHT');
  // Free space right of the last row: the cursor goes to the end.
  const lineBox = (await dialog.locator('.line').boundingBox())!;
  await dialog.locator('.line').click({ position: { x: lineBox.width - 4, y: lineBox.height - 12 } }); // the line's own padding, right of the field
  await expect(line).toBeFocused();
  await line.fill('und');
  await line.press('Enter');
  await expect(dialog.getByTestId('word').last()).toHaveText('UND');
});

test('a new rule suggests its Name from the party it looks for, until the Name is edited', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Neue Regel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Regel' });
  const name = dialog.getByRole('textbox', { name: 'Name' });
  await expect(name).toHaveValue('');
  const line = dialog.getByTestId('cond-input');
  await line.fill('Søstrene Grene');
  await dialog.getByRole('option', { name: 'Partei enthält "Søstrene Grene"' }).click();
  await expect(name).toHaveValue('Søstrene Grene');
  await name.fill('Deko');
  await line.fill('und');
  await line.press('Enter');
  await line.fill('Bar');
  await dialog.getByRole('option', { name: 'Verwendungszweck enthält "Bar"' }).click();
  await expect(dialog.getByTestId('cond-chip')).toHaveCount(2);
  await expect(name).toHaveValue('Deko'); // edited by hand: kept
});

test('rules: after a long press selects, a long press on another rule marks the range between (Vincent, 2026-12-10)', async ({ page }, info) => {
  await start(
    page,
    rule(2, 'r_a', 'verwendungszweck contains "Contract"', 'Wohnen', 0) +
      rule(3, 'r_b', 'betrag < 0', 'Sonstiges', 1) +
      rule(4, 'r_c', 'verwendungszweck contains "VISA"', 'Karte', 2) +
      rule(5, 'r_d', 'betrag > 0', 'Einkommen', 3),
  );
  const rows = page.getByTestId('rule');
  await expect(rows).toHaveCount(4);
  const cell = (i: number) => rows.nth(i).locator('button.rule');
  const marked = () => rows.evaluateAll((els) => els.flatMap((e, i) => (e.querySelector('button.rule')?.getAttribute('aria-pressed') === 'true' ? [i] : [])));
  await longPress(page, cell(0));
  await expect.poll(marked).toEqual([0]);
  await longPress(page, cell(2));
  await expect.poll(marked).toEqual([0, 1, 2]);
  await expect(page.getByRole('dialog', { name: /^Regel/ })).toHaveCount(0);
  if (info.project.name === 'phone') return;
  // PC (Vincent, 2026-12-13: "Ganz wie die Umsatzlisten"): a click selects only that rule, Shift+click the range from
  // it, Ctrl+click one more; nothing opens.
  await cell(1).click();
  await expect.poll(marked).toEqual([1]);
  await cell(3).click({ modifiers: ['Shift'] });
  await expect.poll(marked).toEqual([1, 2, 3]);
  await cell(0).click({ modifiers: ['ControlOrMeta'] });
  await expect.poll(marked).toEqual([0, 1, 2, 3]);
  await expect(page.getByRole('dialog', { name: /^Regel/ })).toHaveCount(0);
  // The count stays usable while rules are selected.
  await expect(rows.nth(0).getByTestId('rule-count')).toBeEnabled();
  // A double click opens the one rule its first click selected.
  await cell(2).dblclick();
  const editor = page.getByRole('dialog', { name: 'Regel 3' });
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Schließen' }).click();
  await expect.poll(marked).toEqual([2]);
  // The keys as in every list: ↓ selects only the next rule, Shift the range, Enter opens the focused one.
  await cell(0).focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(marked).toEqual([1]);
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(marked).toEqual([1, 2]);
  await page.keyboard.press('Enter');
  await expect(editor).toBeVisible();
});
