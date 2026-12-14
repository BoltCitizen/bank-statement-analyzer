import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, deviceLine, longPress, mark, openRule, openWith, picker, storeFiles } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name });

test('Kategorisieren shows the largest group; "Manuell kategorisieren" sets one category for all of it, then the next group comes', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await expect(page.getByTestId('open-count')).toHaveText('5');
  await expect(page.getByTestId('group-label')).toHaveText(/usher/);
  await expect(page.getByTestId('group-tx')).toHaveCount(4);
  // Like the Python app: first pick the transactions (all preselected), then the category.
  await page.getByRole('checkbox', { name: 'Alle markieren' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('4');
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Manuell' }).click();
  const dialog = page.getByRole('dialog', { name: /Manuell · 4 Umsätze/ });
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('open-count')).toHaveText('1');
  await expect(page.getByTestId('group-tx')).toHaveCount(1);
  await expect(page.getByTestId('group-label')).not.toHaveText(/usher/);
  // One step for all four.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('open-count')).toHaveText('5');
});

test('"Neue Regel" opens the editor with everything the group shares; preview, category, comment, save; the next group comes', async ({ page }, info) => {
  await nav(page, 'Kategorisieren').click();
  await expect(page.getByTestId('group-label')).toHaveText(/usher/);
  await expect(page.getByRole('region', { name: 'Regel' })).toHaveCount(0); // no rule preview on the start screen
  // "Alle markieren" on the list selects the whole group; "Regel" in the bar opens the editor.
  await expect(page.getByTestId('group-label')).toHaveText(/ enthält "usher"/i); // texts in quotes (Vincent, 2026-12-07)
  await page.getByRole('checkbox', { name: 'Alle markieren' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('4');
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Regel' }).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  // The rule starts with everything the group's transactions share, like the Python app.
  await expect(editor.getByTestId('cond-chip')).toHaveCount(6); // no Umsatztyp unless Einstellungen ask for it
  await expect(editor.getByTestId('cond-chip').first()).toHaveText(/usher/i);
  // The Name is the other party, never the account holder: "usher" pays all of them (expenses), "Landlord" gets them (Vincent, 2026-12-07).
  await expect(editor.getByRole('textbox', { name: 'Name' })).toHaveValue(/^landlord$/i);
  await expect(editor.getByTestId('matches')).toHaveText('4');
  await expect(editor.getByTestId('matches-note')).toHaveText('4 davon ohne Kategorie.');
  if (info.project.name === 'phone') {
    await expect(editor.getByTestId('rule-tx')).toHaveCount(0); // collapsed by default on the phone
    await editor.getByRole('button', { name: /Betroffene Umsätze/ }).click();
  } else {
    // Wide windows: fields left, the list right and always open, like Kategorisieren (Vincent, 2026-12-07).
    await expect(editor.getByRole('button', { name: /Betroffene Umsätze/ })).toHaveCount(0);
    const fields = await editor.getByRole('region', { name: 'Bedingung' }).or(editor.locator('section.cond')).first().boundingBox();
    const list = await editor.getByRole('region', { name: 'Betroffene Umsätze' }).boundingBox();
    expect(list!.x).toBeGreaterThan(fields!.x + fields!.width);
    await expect(editor.getByTestId('split')).toBeVisible();
  }
  await expect(editor.getByTestId('rule-tx')).toHaveCount(4);
  // The list selects like every list (Vincent, 2026-12-08): a tap marks, "Details" opens the Umsatz details above the
  // editor; back returns to the editor, the mark stays.
  const first = editor.getByTestId('rule-tx').first().getByRole('button');
  await expect(editor.getByRole('button', { name: 'Details' })).toBeDisabled();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await editor.getByRole('button', { name: 'Details' }).click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(details).toBeVisible();
  await page.goBack();
  await expect(details).toBeHidden();
  await expect(editor).toBeVisible();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await first.click();
  await expect(editor.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  // The category is chosen on its own screen; the search field has the keyboard, a level tap puts it away.
  await editor.getByTestId('category-field').click();
  const pick = picker(page);
  await expect(pick.getByLabel('Suche')).toBeFocused();
  await pick.getByLabel('Suche').fill('Miete');
  await pick.getByLabel('Suche').press('Enter');
  await expect(pick).toBeHidden();
  await expect(editor.getByTestId('category-value')).toHaveText('Miete');
  await editor.getByRole('textbox', { name: 'Name' }).fill('Wohnung');
  await editor.getByRole('textbox', { name: 'Nachverfolgen' }).fill('Mietvertrag prüfen');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByTestId('open-count')).toHaveText('1');
  await expect(page.getByTestId('group-label')).not.toHaveText(/usher/);
  await nav(page, 'Umsätze').click();
  await expect(page.getByTestId('tx').filter({ hasText: 'Mietvertrag prüfen' })).toHaveCount(4);
  await nav(page, 'Regeln').click();
  await expect(page.getByTestId('rule')).toHaveText([/usher.*MREF-1010101.*Miete.*4/i]);
  await openRule(page.getByTestId('rule').getByRole('button').first());
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Name' })).toHaveValue('Wohnung');
  // A saved rule's Name goes back to the saved one.
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Anders');
  await page.getByRole('dialog').getByRole('button', { name: 'Name zurücksetzen' }).click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Name' })).toHaveValue('Wohnung');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Name zurücksetzen' })).toBeDisabled();
  // The rule keeps its Nachverfolgen for the transactions it categorizes later (Vincent, 2026-12-07, "Variante 2").
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Nachverfolgen' })).toHaveValue('Mietvertrag prüfen');
  await expect(page.getByRole('dialog').getByTestId('followup-hint')).toHaveText('Für jeden Umsatz, den die Regel neu kategorisiert, auch künftige');
  await page.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
  // Rule and Nachverfolgen for its 4 transactions are one step.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(0);
  await nav(page, 'Umsätze').click();
  await expect(page.getByTestId('tx').filter({ hasText: 'Mietvertrag prüfen' })).toHaveCount(0);
});

test('a rule from chosen transactions starts with everything they share', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await longPress(page, page.getByTestId('group-tx').first().getByRole('button'));
  await mark(page.getByTestId('group-tx').nth(1).getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Regel' }).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(editor.getByTestId('cond-chip')).toHaveCount(6); // no Umsatztyp unless Einstellungen ask for it
  await expect(editor.getByTestId('cond-chip').first()).toHaveText(/usher/i);
  await expect(editor.getByTestId('cond-chip').filter({ hasText: 'Umsatztyp' })).toHaveCount(0);
  // "Zurücksetzen" brings the suggested condition back after a change (Vincent, 2026-12-08).
  const reset = editor.getByRole('button', { name: 'Bedingung zurücksetzen' });
  await expect(reset).toBeDisabled();
  await editor.getByTestId('cond-input').press('Backspace');
  await expect(editor.getByTestId('cond-chip')).toHaveCount(5);
  await reset.click();
  await expect(editor.getByTestId('cond-chip')).toHaveCount(6);
  await expect(editor.getByTestId('cond-chip').last()).not.toHaveText('');
  await expect(reset).toBeDisabled();
  // The Name has its own "Zurücksetzen" (Vincent, 2026-12-08): back to the suggestion, which it then follows again.
  const name = editor.getByRole('textbox', { name: 'Name' });
  const resetName = editor.getByRole('button', { name: 'Name zurücksetzen' });
  const suggested = await name.inputValue();
  expect(suggested).not.toBe('');
  await expect(resetName).toBeDisabled();
  await name.fill('Eigener Name');
  await expect(resetName).toBeEnabled();
  await resetName.click();
  await expect(name).toHaveValue(suggested);
  await expect(resetName).toBeDisabled();
  await editor.getByRole('button', { name: 'Schließen' }).click();

  // Einstellungen → "Umsatztyp vorschlagen" (off by default) adds it to the proposal.
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const sw = page.getByRole('switch', { name: 'Umsatztyp vorschlagen' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Zurück' }).click(); // back to Kategorisieren
  await longPress(page, page.getByTestId('group-tx').first().getByRole('button'));
  await mark(page.getByTestId('group-tx').nth(1).getByRole('button'));
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Regel' }).click();
  await expect(editor.getByTestId('cond-chip')).toHaveCount(7);
  await expect(editor.getByTestId('cond-chip').filter({ hasText: 'Umsatztyp' })).toHaveCount(1);
});

test('"Überspringen" hides a group for the session, "Nie gruppieren" for good (listed in Einstellungen)', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await page.getByRole('button', { name: 'Überspringen', exact: true }).click();
  await expect(page.getByTestId('open-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Zurückholen' }).click();
  await expect(page.getByTestId('open-count')).toHaveText('5');

  await page.getByRole('button', { name: 'Nie gruppieren', exact: true }).click();
  await expect(page.getByTestId('group-label')).toHaveText(/landlord/);
  await expect(page.getByTestId('open-count')).toHaveText('5');
  // Listed on its own page under Einstellungen (Vincent, 2026-12-11), opened from the end of "Gruppieren nach".
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const link = page.getByTestId('neverGroup-link');
  await expect(link).toHaveText(/Nie gruppieren\s*1/);
  await link.click();
  await expect(page.getByRole('heading', { name: 'Nie gruppieren' })).toBeVisible();
  await expect(page.getByTestId('never')).toHaveText([/usher/]);
  await page.getByRole('button', { name: /Löschen:.*usher/ }).click();
  await expect(page.getByTestId('never')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(link).toHaveText(/Nie gruppieren\s*0/);
  await expect(link).toBeDisabled();
});

test('"Modus" picks the group: income, expenses, absolute total or most transactions', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await page.getByRole('combobox', { name: 'Modus' }).selectOption({ label: 'Größte Einnahmen' });
  // No income at all: no group, the rest is shown as it is.
  await expect(page.getByTestId('group-label')).toHaveText('Ohne gemeinsames Merkmal');
  await expect(page.getByTestId('group-tx')).toHaveCount(5);
  await page.getByRole('combobox', { name: 'Modus' }).selectOption({ label: 'Meiste Umsätze' });
  await expect(page.getByTestId('group-tx')).toHaveCount(4);
  // The Gruppe box folds like Info: criterion and buttons stay, Modus and figures go.
  await page.getByRole('button', { name: 'Gruppe einklappen' }).click();
  await expect(page.getByRole('combobox', { name: 'Modus' })).toHaveCount(0);
  await expect(page.getByTestId('group-figures')).toHaveCount(0);
  await expect(page.getByTestId('group-label')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Überspringen', exact: true })).toBeVisible();
  await expect(page.getByTestId('group')).toContainText('4 Umsätze');
  await expect.poll(async () => (await storeFiles(page))['log/handy.jsonl']).toContain('"groupClosed":true');
  await page.getByRole('button', { name: 'Gruppe ausklappen' }).click();
  await expect(page.getByRole('combobox', { name: 'Modus' })).toBeVisible();
});

test('long press picks some transactions of the group for a category', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await longPress(page, page.getByTestId('group-tx').first().getByRole('button'));
  await mark(page.getByTestId('group-tx').nth(1).getByRole('button'));
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Manuell' }).click();
  const dialog = page.getByRole('dialog', { name: /Manuell · 2 Umsätze/ });
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('open-count')).toHaveText('3');
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
});

test('Umsätze: long press selects any transactions for one category', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await mark(rows.nth(2).getByRole('button'));
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(await barAction(page, 'Virtuell')).toBeDisabled(); // statement bookings only
  if (await page.getByRole('menu').count()) await page.getByRole('button', { name: 'Menü schließen' }).click();
  await bar.getByRole('button', { name: 'Manuell' }).click();
  const dialog = page.getByRole('dialog', { name: /Manuell · 2 Umsätze/ });
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await expect(dialog.getByRole('button', { name: 'Löschen', exact: true })).toBeDisabled(); // nothing set by hand yet
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Wohnen')).toHaveCount(2);
  // "Löschen" in "Manuell" takes the manual category away again (Vincent, 2026-12-08); a rule or none applies.
  await longPress(page, rows.nth(1).getByRole('button'));
  await bar.getByRole('button', { name: 'Manuell' }).click();
  await expect(picker(page)).toHaveCount(0); // it has one already, so the search doesn't open by itself
  const one = page.getByRole('dialog', { name: /Manuell · 1 Umsatz/ });
  await expect(one.getByTestId('bulk-chosen')).toHaveText('Löschen: 1 manuell, danach 1 ohne Kategorie.');
  await one.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Wohnen')).toHaveCount(1);
  await expect(page.getByTestId('selected-count')).toHaveCount(0); // like "Speichern", it ends the selection
});

test('laptop: the border between the left column and the table can be dragged and is remembered', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'wide layout only');
  await page.setViewportSize({ width: 1440, height: 900 });
  await nav(page, 'Kategorisieren').click();
  const table = page.getByRole('region', { name: 'Umsätze der Gruppe' });
  const before = (await table.boundingBox())!.x;
  const handle = page.getByTestId('split');
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 206, box.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await table.boundingBox())!.x).toBeGreaterThan(before + 150);
  // Stored with the table layout (written after a short pause), so it comes back next time.
  await expect.poll(async () => (await storeFiles(page))['log/handy.jsonl']).toMatch(/"split":\d+/);
});

test('"Gruppieren nach" in Einstellungen limits the columns groups come from', async ({ page }) => {
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const box = page.getByRole('region', { name: 'Gruppieren nach' });
  for (const c of ['Zahlungspflichtige*r', 'Zahlungsempfänger*in', 'Verwendungszweck', 'Gläubiger-ID', 'Mandatsreferenz', 'Kundenreferenz']) {
    await box.getByRole('button', { name: c, exact: true }).click();
    await expect(box.getByRole('button', { name: c, exact: true })).toHaveAttribute('aria-pressed', 'false');
  }
  // The last one stays on.
  await expect(box.getByRole('button', { name: 'IBAN', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await nav(page, 'Kategorisieren').click();
  await expect(page.getByTestId('group-label')).toHaveText(/DE987/);
});

test('the Info box folds to its head line and stays folded', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await expect(page.getByTestId('open-figures')).toBeVisible();
  await page.getByRole('button', { name: 'Info einklappen' }).click();
  await expect(page.getByTestId('open-figures')).toHaveCount(0);
  const info = page.getByRole('region', { name: 'Info' });
  await expect(info).toContainText('5 ohne Kategorie');
  await expect.poll(async () => (await storeFiles(page))['log/handy.jsonl']).toContain('"infoClosed":true');
  await page.getByRole('button', { name: 'Info ausklappen' }).click();
  await expect(page.getByTestId('open-figures')).toBeVisible();
});

test('a tap marks, "Details" shows the one marked; the "Alle markieren" box selects all or none', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  const rows = page.getByTestId('group-tx');
  await rows.first().getByRole('button').click(); // a tap marks (Vincent, 2026-12-08); "Details" in the bar shows it
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await (await barAction(page, 'Details')).click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  // One plain list: field name left, value right, nothing else (Vincent, 2026-12-07); empty fields are left out.
  const fields = details.getByTestId('tx-fields');
  await expect(details.locator('.content > section > *')).toHaveCount(1);
  for (const f of ['Datum', 'Wertstellung', 'Betrag', 'Name', 'Zahlungsempfänger*in', 'Verwendungszweck', 'Umsatztyp', 'Status', 'IBAN', 'Mandatsreferenz', 'Kategorie'])
    await expect(fields.locator('dt', { hasText: f }).first()).toBeVisible();
  await expect(fields.locator('dd')).toHaveCount(await fields.locator('dt').count());
  await expect(fields.locator('dt').first()).toHaveText('Datum');
  await expect(details.getByTestId('tx-category')).toHaveText('ohne');
  await expect(fields.locator('dt', { hasText: 'Kommentar' })).toHaveCount(0); // empty: left out
  await expect(fields.locator('dt', { hasText: 'Virtuell' })).toHaveCount(0); // a statement booking: left out
  await expect(fields.locator('dt', { hasText: 'Herkunft' })).toHaveCount(0);
  await expect(details.getByLabel('Suche')).toHaveCount(0); // no category from the details (Vincent, 2026-12-07)
  await details.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('1'); // "Details" keeps the selection
  await expect(rows.first().getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  // No bar on top: the count stands next to the box at the head of the list (Vincent, 2026-12-07).
  await expect(page.getByTestId('group-tx-list').getByText('1 ausgewählt')).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Auswahl', exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Alle markieren' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('4');
  const count = page.getByTestId('selected-count');
  await page.getByRole('checkbox', { name: 'Keine markieren' }).click();
  await expect(count).toHaveCount(0); // unchecked: the selection ends (Material; Vincent, 2026-12-07)
  await expect(page.getByTestId('group-tx-list').getByText('Alle', { exact: true })).toBeVisible();
  // Taking the last one out ends it too; a long press marks like a tap.
  await longPress(page, rows.first().getByRole('button'));
  await expect(page.getByRole('dialog')).toHaveCount(0); // no dialog from a long press
  await expect(count).toHaveText('1');
  await mark(rows.first().getByRole('button'));
  await expect(count).toHaveCount(0);
  // The back gesture and Escape end it.
  await longPress(page, rows.first().getByRole('button'));
  await expect(count).toHaveText('1');
  await page.goBack();
  await expect(count).toHaveCount(0);
  await longPress(page, rows.first().getByRole('button'));
  await expect(count).toHaveText('1');
  await page.keyboard.press('Escape');
  await expect(count).toHaveCount(0);
  await expect(page.getByTestId('group-label')).toBeVisible(); // still in Kategorisieren
});
