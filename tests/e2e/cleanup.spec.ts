import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, openWith, picker, storeFiles } from './helpers';

// "Bereinigen" for rules (Vincent, 2026-12-09): one list in sections per check, similar rules under each other with
// what differs reddish, each rule's Umsätze on their own screen, Löschen and Zusammenführen as one step each.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = (seq: number, id: string, when: string, category: string, comment: string, pos: number) =>
  JSON.stringify({ id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, type: 'rule', rule: id, when, category, comment, pos }) + '\n';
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
  await group.nth(6).getByRole('button').first().click();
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
// section, with the columns "Manuell" and "Regel" and what differs between them reddish; Löschen keeps follow-ups.
test('"Manuell wie Regel" lists manual categories a rule gives too, with differences reddish; Löschen is one step', async ({ page }) => {
  const rent = JSON.stringify({ id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_rent', when: 'verwendungszweck contains "Contract"', category: 'Wohnen', comment: 'Vermieter', note: 'Miete', pos: 0 }) + '\n';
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
    if (comment) await dialog.getByLabel('Kommentar').fill(comment);
    if (followUp) await dialog.getByLabel('Nachverfolgen').fill(followUp);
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
  await jan.getByRole('button').click();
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
