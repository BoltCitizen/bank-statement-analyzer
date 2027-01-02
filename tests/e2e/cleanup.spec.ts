import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, mark, openRule, openWith, ruleFilter, sortRules, picker, storeFiles } from './helpers';

// "Bereinigen" for rules (Vincent, 2026-12-09): one list in sections per check, similar rules under each other with
// what differs marked, each rule's Umsätze on their own screen, Löschen and Zusammenführen as one step each.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = (seq: number, id: string, when: string, category: string, comment: string, pos: number) =>
  JSON.stringify({ v: 4, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, type: 'rule', rule: id, when, category, comment, pos }) + '\n';
// Synthetic: the fixture's rent is paid from DE987; a second rule for a made-up new IBAN matches nothing yet.
const RULES =
  rule(2, 'r_old', 'verwendungszweck contains "Contract" AND iban is "DE987"', 'Wohnen', 'Miete alt', 0) +
  rule(3, 'r_new', 'verwendungszweck contains "Contract" AND iban is "DE555"', 'Wohnen', 'Miete neu', 1) +
  rule(4, 'r_visa', 'verwendungszweck contains "VISA"', 'Karte', 'Karte', 2) +
  rule(5, 'r_shop', 'zahlungsempfaenger contains "Firma"', 'Karte', 'Firma', 3);

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + RULES }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await page.getByRole('button', { name: 'Bereinigen' }).click();
  return page.getByRole('dialog', { name: 'Bereinigen' });
}

test('Bereinigen lists the checks in sections; a rule\'s Umsätze open on their own screen; Löschen says first what it does', async ({ page }) => {
  const screen = await start(page);
  const sections = screen.getByTestId('cleanup-section');
  await expect(sections).toHaveText(['Trifft nichts · 1', 'Entscheidet nichts · 1', 'Überflüssig · 1', 'Fast gleich · 1']);
  const rows = screen.getByTestId('cleanup-rule');
  // Trifft nichts: the new IBAN; Entscheidet nichts: "Firma", VISA takes its one match; Überflüssig: VISA, "Firma" would
  // give the same category; Fast gleich: the two rent rules, the found one first, its IBAN differs.
  await expect(rows).toHaveText([/Miete neu/, /Firma.*Karte/, /VISA.*Karte/, /VISA/, /Firma/, /Miete alt/, /Miete neu/]);
  // Only the first rule of these findings is the found one: a line over the others says so (Vincent, 2026-12-29).
  await expect(screen.locator('[data-testid="cleanup-by"], [data-testid="cleanup-rule"]')).toHaveText([/Miete neu/, /Firma/, 'Entschieden von', /VISA/, /VISA/, 'Abgedeckt von', /Firma/, /Miete alt/, /Miete neu/]);
  // Another Name isn't marked there: it looked like a warning on the rule that stays.
  await expect(rows.nth(4).locator('[data-col="name"]')).not.toHaveClass(/diff/);
  // "Umsätze" sorts within each section; the rules of a finding stay together, the found one first (Vincent, 2026-12-29).
  await sortRules(page, screen, 'count', 'Umsätze', 'Absteigend');
  await expect(rows).toHaveText([/Miete neu/, /Firma.*Karte/, /VISA.*Karte/, /VISA/, /Firma/, /Miete alt/, /Miete neu/]);
  // A finding stays whole when one of its rules passes the filter; sections with nothing left go.
  const count = await ruleFilter(page, screen, 'count', 'Umsätze');
  await count.getByLabel('Ab').fill('4');
  await count.getByRole('button', { name: 'Schließen' }).click();
  await expect(sections).toHaveText(['Fast gleich · 1']);
  await expect(rows).toHaveText([/Miete alt/, /Miete neu/]);
  const reset = await ruleFilter(page, screen, 'count', 'Umsätze');
  await reset.getByRole('radio', { name: 'Reihenfolge der Regeln' }).click();
  await reset.getByRole('button', { name: 'Filter entfernen' }).click();
  const nearly = rows.nth(6);
  await expect(nearly.locator('[data-col="name"]')).toHaveClass(/diff/);
  await expect(nearly.locator('[data-col="category"]')).not.toHaveClass(/diff/);
  await expect(nearly.locator('[data-col="when"] .diff')).toHaveText('IBAN ist "DE555"');
  // Every row ends with its Umsätze: the button opens them, the back arrow returns.
  await expect(rows.nth(5).getByTestId('rule-count')).toHaveText('4');
  await rows.nth(5).getByTestId('rule-count').click();
  const txs = page.getByRole('dialog', { name: /^Regel 1 · / });
  await expect(txs.getByRole('heading', { level: 1 })).toHaveText('Regel 1 · 4 Umsätze');
  await expect(txs.getByTestId('ruletx')).toHaveCount(4);
  await txs.getByRole('button', { name: 'Zurück' }).click();
  await expect(txs).toBeHidden();
  await expect(screen).toBeVisible();

  const status = screen.getByTestId('cleanup-status');
  await expect(status).toHaveText('Regeln auswählen.');
  await longPress(page, rows.nth(0).getByRole('button').first());
  await expect(status).toHaveText('Löschen entfernt 1 Regel.');
  await screen.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(sections).toHaveText(['Entscheidet nichts · 1', 'Überflüssig · 1']);
  // Deleting the one that decides: its transaction goes to the other rule, same category.
  await longPress(page, rows.nth(1).getByRole('button').first());
  await expect(status).toHaveText('Löschen entfernt 1 Regel; danach 1 mit anderer Regel, gleiche Kategorie.');
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(3);
});

test('Zusammenführen offers both ways with what each does; saving keeps one rule and deletes the other, one step', async ({ page }) => {
  const screen = await start(page);
  const group = screen.getByTestId('cleanup-rule');
  await longPress(page, group.nth(5).getByRole('button').first());
  await mark(group.nth(6).getByRole('button').first());
  await screen.getByRole('button', { name: 'Zusammenführen' }).click();
  const editor = page.getByRole('dialog', { name: 'Regeln 1, 2 zusammenführen' });
  await expect(editor).toBeVisible();
  const ways = editor.getByTestId('merge-way');
  await expect(ways).toHaveText([/Ohne IBAN.*4 Umsätze, keine Kategorie ändert sich/, /IBAN: alle Werte.*4 Umsätze, keine Kategorie ändert sich/]);
  await expect(ways.nth(0).getByRole('radio')).toBeChecked();
  await expect(editor.getByTestId('cond-chip')).toHaveText(['Verwendungszweck enthält "Contract"']);
  await expect(editor.getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
  // The other way: its condition, so "Betroffene Umsätze" shows its transactions.
  await ways.nth(1).getByRole('radio').check();
  await expect(editor.getByTestId('cond-chip')).toContainText(['Verwendungszweck enthält "Contract"', /DE987/]);
  await expect(editor.getByTestId('matches')).toHaveText('4');
  await expect(editor.getByTestId('rule-problem')).toHaveText('Speichern ersetzt 2 Regeln durch eine; sie entscheidet 4 Umsätze, keine Kategorie ändert sich.');
  await ways.nth(0).getByRole('radio').check();
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  await expect(screen.getByTestId('cleanup-section')).toHaveText(['Entscheidet nichts · 1', 'Überflüssig · 1']);
  const lines = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  const last = lines.filter((l) => l.action === lines.at(-1).action);
  expect(last).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ rule: 'r_old', when: 'verwendungszweck contains "Contract"' }),
      expect.objectContaining({ rule: 'r_new', deleted: true }),
    ]),
  );
  expect(last).toHaveLength(2);
});

test('I opens Bereinigen from Regeln, Escape closes it; U and L act on the selection there', async ({ page }) => {
  test.skip(test.info().project.name !== 'laptop', 'keyboard');
  const screen = await start(page);
  await page.keyboard.press('Escape');
  await expect(screen).toBeHidden();
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('i');
  await expect(screen).toBeVisible();
  await expect(screen.getByRole('button', { name: 'Zusammenführen' })).toHaveAttribute('aria-keyshortcuts', 'U');
  await expect(screen.getByRole('button', { name: 'Löschen', exact: true })).toHaveAttribute('aria-keyshortcuts', 'L');
});

// "Manuell wie Regel" (Vincent, 2026-12-09): manual categorizations a rule already gives the same category, the last
// section, with the columns "Manuell" and "Regel" and what differs between them marked; Löschen keeps follow-ups.
test('"Manuell wie Regel" lists manual categories a rule gives too, with differences marked; Löschen is one step', async ({ page }) => {
  const rent = JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_rent', when: 'verwendungszweck contains "Contract"', category: 'Wohnen', comment: 'Vermieter', note: 'Miete', pos: 0 }) + '\n';
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rent }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(5);
  // By hand: January as the rule (same Kommentar), February with its own Kommentar and Nachverfolgen, March elsewhere.
  const manual = async (month: string, category: string, comment = '', followUp = '') => {
    await rows.filter({ hasText: `${month} 26` }).getByRole('button').click();
    await (await barAction(page, 'Manuell')).click();
    await picker(page).getByLabel('Suche').fill(category);
    const create = picker(page).getByRole('button', { name: 'Neue Kategorie' });
    if (await create.isEnabled()) await create.click();
    else await picker(page).getByLabel('Suche').press('Enter');
    const dialog = categoryDialog(page);
    if (comment) await dialog.getByLabel('Kommentar', { exact: true }).fill(comment);
    if (followUp) await dialog.getByLabel('Nachverfolgen', { exact: true }).fill(followUp);
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
  };
  await manual('Jan', 'Wohnen', 'Miete');
  await manual('Feb', 'Wohnen', 'Nebenkosten', 'Beleg');
  await manual('Mar', 'Haushalt');
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await page.getByRole('button', { name: 'Bereinigen' }).click();
  const screen = page.getByRole('dialog', { name: 'Bereinigen' });

  await expect(screen.getByTestId('cleanup-section')).toHaveText(['Manuell wie Regel · 2']);
  const txs = screen.getByTestId('cleanup-tx');
  await expect(txs).toHaveCount(2);
  // Its own columns after Kategorie, in the place of "Regel" and "Kommentar", which would repeat them.
  await expect(screen.getByTestId('th-manualSide')).toHaveText('Manuell');
  await expect(screen.getByTestId('th-ruleSide')).toHaveText('Regel');
  await expect(screen.getByTestId('th-rule')).toHaveCount(0);
  await expect(screen.getByTestId('th-comment')).toHaveCount(0);
  const feb = txs.filter({ hasText: 'Feb 26' });
  await expect(feb.locator('[data-col="manualSide"] .nline')).toHaveText(['Nebenkosten', 'Beleg']);
  await expect(feb.locator('[data-col="ruleSide"] .nline')).toHaveText(['1 · Vermieter', 'Miete', 'kein Nachverfolgen']);
  await expect(feb.locator('[data-col="manualSide"] .nline.diff')).toHaveCount(2);
  await expect(feb.locator('[data-col="ruleSide"] .nline.diff')).toHaveText(['Miete', 'kein Nachverfolgen']);
  const jan = txs.filter({ hasText: 'Jan 26' });
  await expect(jan.locator('[data-col="manualSide"] .nline')).toHaveText(['Miete']);
  await expect(jan.locator('.nline.diff')).toHaveCount(0);

  // Marked by a tap, like in every list; the footer says first what Löschen does.
  const status = screen.getByTestId('cleanup-status');
  await expect(status).toHaveText('Umsätze auswählen.');
  await expect(screen.getByRole('button', { name: 'Regel', exact: true })).toBeDisabled();
  await feb.getByRole('button').click();
  await expect(status).toHaveText('Löschen: 1 manuell, danach 1 mit Regel, gleiche Kategorie; 1 mit anderem Kommentar.');
  await expect(screen.getByRole('button', { name: 'Details' })).toBeEnabled();
  await expect(screen.getByRole('button', { name: 'Details' })).toHaveAttribute('aria-keyshortcuts', 'D');
  await expect(screen.getByRole('button', { name: 'Regel', exact: true })).toHaveAttribute('aria-keyshortcuts', 'R');
  // "Regel" opens the covering rule's editor, which returns here.
  await screen.getByRole('button', { name: 'Regel', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Regel 1' });
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Schließen' }).click();
  await expect(editor).toBeHidden();
  await mark(jan.getByRole('button'));
  await expect(status).toHaveText('Löschen: 2 manuell, danach 2 mit Regel, gleiche Kategorie; 1 mit anderem Kommentar.');
  await screen.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(screen.getByTestId('cleanup-empty')).toHaveText('Nichts zu bereinigen.');
  const lines = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  const last = lines.filter((l) => l.action === lines.at(-1).action);
  expect(last).toHaveLength(2);
  expect(last.every((l) => l.type === 'categorize' && l.category === null)).toBe(true);
  // One step for "Rückgängig"; the follow-up of February stayed all along (Vincent: "lässt Nachverfolgen wie es war").
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(rows.filter({ hasText: 'Feb 26' })).toContainText('Beleg');
  await expect(rows.filter({ hasText: 'Feb 26' })).toContainText('Miete');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.filter({ hasText: 'Feb 26' })).toContainText('Nebenkosten');
});

// "Regel möglich" (Vincent, 2026-12-10, his choice: in Bereinigen): rules proposed from manual categorizations that no
// rule decides, before "Manuell wie Regel"; a tap opens the editor filled in, Übernehmen and Nie vorschlagen each one step.
test('"Regel möglich" proposes rules from manual categories: Umsätze, editor, Übernehmen, Nie vorschlagen', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(5);
  for (const month of ['Jan', 'Feb']) {
    await rows.filter({ hasText: `${month} 26` }).getByRole('button').click();
    await (await barAction(page, 'Manuell')).click();
    await picker(page).getByLabel('Suche').fill('Wohnen');
    const create = picker(page).getByRole('button', { name: 'Neue Kategorie' });
    if (await create.isEnabled()) await create.click();
    else await picker(page).getByLabel('Suche').press('Enter');
    await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
    await expect(categoryDialog(page)).toBeHidden();
  }
  // Einstellungen: from how many transactions a rule is proposed, 10 unless set (Vincent, 2027-01-02); two are too few.
  const screen = page.getByRole('dialog', { name: 'Bereinigen' });
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await page.getByRole('button', { name: 'Bereinigen' }).click();
  await expect(screen.getByTestId('cleanup-empty')).toBeVisible();
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  const min = page.getByLabel('„Regel möglich“ ab');
  await expect(min).toHaveValue('');
  await expect(min).toHaveAttribute('placeholder', '10');
  const never = page.getByTestId('neverSuggest-link');
  const top = (await never.boundingBox())!.y - (await min.boundingBox())!.y;
  await min.fill('0');
  await min.press('Enter');
  await expect(page.getByText('Keine ganze Zahl ab 1, wird nicht angewendet.')).toBeVisible();
  expect((await never.boundingBox())!.y - (await min.boundingBox())!.y).toBe(top);
  await min.fill('3');
  await min.press('Enter');
  await page.getByRole('button', { name: 'Rückgängig' }).click(); // one step
  await expect(min).toHaveValue('');
  // Left with the back gesture, without leaving the field first.
  await min.fill('2');
  await page.goBack();
  await expect(min).toHaveCount(0);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(min).toHaveValue('2');
  await page.goBack();
  // No rule yet: Bereinigen opens for the manual categorizations.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await page.getByRole('button', { name: 'Bereinigen' }).click();
  await expect(screen.getByTestId('cleanup-section')).toHaveText(['Regel möglich · 1']);
  const proposal = screen.getByTestId('cleanup-rule');
  // The most stable field the two share; no number, as it is no rule yet.
  await expect(proposal.locator('[data-col="when"]')).toHaveText('Mandatsreferenz ist "MREF-1010101"');
  await expect(proposal.locator('[data-col="category"]')).toHaveText('Wohnen');
  await expect(proposal.getByTestId('rule-nr')).toHaveText('');
  // Its count: what the condition matches, on their own screen. They open on "Nur diese Regel" (Vincent, 2026-12-11):
  // at the end, where "Übernehmen" puts it, it decides the two without category; off, the manual ones show too.
  await expect(proposal.getByTestId('rule-count')).toHaveText('4');
  await proposal.getByTestId('rule-count').click();
  const txs = page.getByRole('dialog', { name: /^Neue Regel · / });
  await expect(txs.getByRole('heading', { level: 1 })).toHaveText('Neue Regel · 2 Umsätze');
  await expect(txs.getByTestId('ruletx-status')).toHaveText('Die Regel trifft 4 Umsätze; 2 davon ohne Kategorie.');
  await txs.getByTestId('scope-chip').click();
  await expect(txs.getByRole('heading', { level: 1 })).toHaveText('Neue Regel · 4 Umsätze');
  await expect(txs.getByTestId('ruletx-status')).toHaveText('2 davon ohne Kategorie.');
  await txs.getByRole('button', { name: 'Zurück' }).click();
  await expect(txs).toBeHidden();
  // A tap: the editor, filled in; it returns here.
  await openRule(proposal.getByRole('button').first());
  const editor = page.getByRole('dialog', { name: 'Neue Regel', exact: true });
  await expect(editor.getByTestId('cond-chip')).toHaveText(['Mandatsreferenz ist "MREF-1010101"']);
  await expect(editor.getByTestId('matches')).toHaveText('2');
  await editor.getByRole('button', { name: 'Schließen' }).click();
  await expect(editor).toBeHidden();

  // Marked, the footer says what Übernehmen does; it makes the rule, and its manual ones move to "Manuell wie Regel".
  const status = screen.getByTestId('cleanup-status');
  if (test.info().project.name !== 'phone') {
    // On the PC the double click left the proposal selected (Vincent, 2026-12-13); Ctrl+click takes it out.
    await expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeEnabled();
    await mark(proposal.getByRole('button').first());
  }
  await expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
  await longPress(page, proposal.getByRole('button').first());
  await expect(status).toHaveText('Übernehmen: 1 neue Regel am Ende. 2 manuell kategorisierte stehen danach unter „Manuell wie Regel“, 2 ohne Kategorie bekommen eine.');
  await expect(screen.getByRole('button', { name: 'Löschen', exact: true })).toBeDisabled();
  await expect(screen.getByRole('button', { name: 'Übernehmen' })).toHaveAttribute('aria-keyshortcuts', 'Control+Enter');
  // On the PC Ctrl+Enter presses it, also with the focus on the marked row (Vincent, 2026-12-21: no letter of its own).
  if (test.info().project.name === 'laptop') await page.keyboard.press('Control+Enter');
  else await screen.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(screen.getByTestId('cleanup-section')).toHaveText(['Manuell wie Regel · 2']);
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(1);
  await expect(page.getByTestId('rule').locator('[data-col="when"]')).toHaveText('Mandatsreferenz ist "MREF-1010101"');
  // One step for "Rückgängig".
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(0);

  // "Nie vorschlagen": the next field comes instead; Einstellungen lists the fragment and deletes it.
  await page.getByRole('button', { name: 'Bereinigen' }).click();
  await longPress(page, proposal.getByRole('button').first());
  await screen.getByRole('button', { name: 'Nie vorschlagen' }).click();
  await expect(proposal.locator('[data-col="when"]')).toHaveText('Gläubiger-ID ist "DE876"');
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByTestId('neverSuggest-link').click();
  await expect(page.getByTestId('never')).toHaveText(['Mandatsreferenz ist "mref-1010101"']);
  await page.getByTestId('never').getByRole('button').click();
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByTestId('never')).toHaveCount(0);
});

test('a rule leading to a category with sub-categories is marked in Regeln and Bereinigen; only Vorgänge below: not (Vincent, 2026-12-10)', async ({ page }) => {
  // "Karte › Bar" makes "Karte" a level with a sub-category: no rule may choose it now, the ones leading there stay, marked.
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + RULES + rule(6, 'r_bar', 'verwendungszweck contains "Bargeld"', 'Karte › Bar', 'Bar', 4) }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  const marked = (where: Locator) => where.getByTestId('rule-node');
  const regeln = page.locator('main');
  await expect(marked(regeln)).toHaveCount(2); // "VISA" and "Firma" lead to "Karte"
  await expect(regeln.getByText('hat Unterkategorien')).toHaveCount(2);
  await expect(regeln.getByTestId('rule-node-mark')).toHaveCount(2); // also beside the number, seen without scrolling
  await expect(regeln.getByRole('button', { name: /Miete alt/ }).getByTestId('rule-node')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bereinigen' }).click();
  const screen = page.getByRole('dialog', { name: 'Bereinigen' });
  await expect(marked(screen).first()).toBeVisible();
  await expect(screen.getByTestId('cleanup-rule').filter({ hasText: 'VISA' }).first().getByTestId('rule-node')).toHaveText(/Karte/);
});
