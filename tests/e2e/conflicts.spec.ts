import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, mark, openRule, openWith, picker } from './helpers';

/** "Regel" in the bar: the list of the rules deciding the selected ones, then "Neue Regel" in it. */
async function newRuleFromList(page: Page) {
  await (await barAction(page, 'Regel')).click();
  const list = page.getByRole('dialog', { name: /^Regel · / });
  await list.getByRole('button', { name: 'Neue Regel' }).click();
  return list;
}

// Transactions already decided by a rule or by hand (Vincent, 2026-12-08): "Regel" lists the rules deciding them under
// "Neue Regel" ("Reihenfolge" puts a new one before them), "Manuell" sets or deletes the category set by hand,
// "Virtuell" lists the ones entered by hand.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
// A rule with a Name, like the "BVE" one of the report: every "Contract" booking goes to one category.
const OLD =
  JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_old', when: 'verwendungszweck contains "Contract"', category: 'Einnahmen › Dividenden › Muster-AG', comment: 'Muster AG', pos: 0 }) + '\n';

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + OLD }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
}

/** Selects the four "Contract" bookings (rows 2 to 5, newest first). */
async function selectContract(page: Page) {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  for (const i of [2, 3, 4]) await mark(rows.nth(i).getByRole('button'));
  await expect(page.getByTestId('selected-count')).toHaveText('4');
}

test('a new rule from transactions an older rule decides goes before it, so it decides them', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(4);
  await selectContract(page);
  const list = await newRuleFromList(page);
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  // Before the old rule it decides all four; at the end none (the old rule comes first). Before is preselected.
  const order = editor.getByRole('radiogroup', { name: 'Reihenfolge' });
  await expect(order.getByRole('radio', { name: /Vor Regel 1 „Muster AG“/ })).toBeChecked();
  await expect(editor.getByTestId('place-effect')).toHaveText(['4 Umsätze', '0 Umsätze']);
  await editor.getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill('Sonstige');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  // Back in the list, only the new rule decides them now; the selection is still there behind it.
  await expect(list.getByTestId('rule')).toHaveText([/Sonstige/]);
  await list.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('4');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tx').filter({ hasText: 'Sonstige' })).toHaveCount(4);
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(0);
  // In Regeln the new one stands first and decides the four; the old one decides none now.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  const rules = page.getByTestId('rule');
  await expect(rules.nth(0).getByTestId('rule-count')).toHaveText('4');
  await expect(rules.nth(0)).toContainText('Sonstige');
  await expect(rules.nth(1).getByTestId('rule-count')).toHaveText('0');
  await expect(rules.nth(1)).toContainText('Muster-AG');
  // One step for "Rückgängig".
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(1);
});

test('"Am Ende" leaves the older rule deciding', async ({ page }) => {
  await start(page);
  await selectContract(page);
  const list = await newRuleFromList(page);
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await editor.getByRole('radio', { name: /Am Ende/ }).check();
  await editor.getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill('Sonstige');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(list.getByTestId('rule')).toHaveText([/Muster-AG/]); // the old one still decides them
  await list.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(4);
});

test('"Regel" lists the rules that decide the selection: a tap opens one, the selected ones are deleted', async ({ page }) => {
  await start(page);
  await selectContract(page);
  await (await barAction(page, 'Regel')).click();
  const list = page.getByRole('dialog', { name: /^Regel · / });
  await expect(list.getByRole('heading', { level: 1 })).toHaveText('Regel · 4 Umsätze');
  const rules = list.getByTestId('rule');
  await expect(rules).toHaveText([/Muster AG.*Contract.*Muster-AG.*4/]);
  // A tap opens the rule; closing the editor comes back to the list (Vincent, 2026-12-08).
  await openRule(rules.getByRole('button').first());
  const editor = page.getByRole('dialog', { name: /^Regel \d+$/ });
  await expect(editor.getByRole('textbox', { name: 'Name' })).toHaveValue('Muster AG');
  await expect(editor.getByTestId('rule-problem')).toHaveText('Löschen: danach 4 ohne Kategorie.');
  await editor.getByRole('button', { name: 'Schließen' }).click();
  await expect(list).toBeVisible();
  // "Löschen" says what it does before, and asks nothing. On the PC the double click left the rule selected (Vincent,
  // 2026-12-13).
  if (test.info().project.name === 'phone') {
    await expect(list.getByTestId('listing-status')).toHaveText('Regeln auswählen.');
    await list.getByLabel('Alle markieren').check();
  }
  await expect(list.getByTestId('listing-status')).toHaveText('Löschen entfernt 1 Regel; danach 4 ohne Kategorie.');
  await list.getByRole('contentinfo').getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(list.getByText('Keine Regel entscheidet diese Umsätze.')).toBeVisible();
  await list.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('4'); // the selection stays
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(4);
  // The editor deletes its rule too and comes back to the list.
  await (await barAction(page, 'Regel')).click();
  await openRule(rules.getByRole('button').first());
  await editor.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(list.getByText('Keine Regel entscheidet diese Umsätze.')).toBeVisible();
});

// Vincent, 2026-12-11: transactions an older rule decides, with different parties, got a new rule without a Name,
// while that rule's "Vorschlagen" had one. The new rule gets the same suggestion (from its condition).
test('a new rule from transactions with different parties gets a Name like "Vorschlagen" gives', async ({ page }) => {
  const csv = Buffer.from(
    '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2024 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
      '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n' +
      '"01.01.26";"01.01.26";"Gebucht";"Kim Muster";"Haus GmbH";"Miete Januar Wohnung 1";"Ausgang";"DE00 0001";"-900";"";"";""\n' +
      '"01.02.26";"01.02.26";"Gebucht";"Kim Muster";"Wohnen AG";"Miete Februar Wohnung 1";"Ausgang";"DE00 0002";"-900";"";"";""\n',
  );
  const rule = JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_rent', when: 'verwendungszweck contains "Miete"', category: 'Wohnen', pos: 0 }) + '\n';
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: csv });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(2);
  await longPress(page, rows.nth(0).getByRole('button'));
  await mark(rows.nth(1).getByRole('button'));
  const list = await newRuleFromList(page);
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(editor.getByTestId('cond-chip').filter({ hasText: 'Miete' })).toHaveCount(1);
  await expect(editor.getByTestId('rule-name')).toHaveValue('Miete');
  // The old rule's editor proposes the same.
  await editor.getByRole('button', { name: 'Schließen' }).click();
  await openRule(list.getByTestId('rule').getByRole('button').first());
  const old = page.getByRole('dialog', { name: /^Regel \d+$/ });
  await expect(old.getByTestId('rule-name')).toHaveValue('');
  await old.getByRole('button', { name: 'Namen vorschlagen' }).click();
  await expect(old.getByTestId('rule-name')).toHaveValue('Miete');
});

test('"Regel" opens the editor at once when no rule decides the selected ones', async ({ page }) => {
  await start(page);
  await longPress(page, page.getByTestId('tx').first().getByRole('button'));
  await (await barAction(page, 'Regel')).click();
  await expect(page.getByRole('dialog', { name: 'Neue Regel' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: /^Regel · / })).toHaveCount(0);
});

test('"Manuell" sets the category by hand and deletes it, with what follows in the footer', async ({ page }) => {
  await start(page);
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  // Nothing set by hand yet: the search opens at once and "Löschen" is greyed out.
  await picker(page).getByLabel('Suche').fill('Haushalt');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await expect(categoryDialog(page).getByRole('button', { name: 'Löschen', exact: true })).toBeDisabled();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.filter({ hasText: 'Haushalt' })).toHaveCount(1);

  await selectContract(page);
  await (await barAction(page, 'Manuell')).click();
  const dialog = categoryDialog(page);
  await expect(dialog.getByRole('heading', { level: 1 })).toHaveText('Manuell · 4 Umsätze');
  await picker(page).getByRole('button', { name: 'Zurück' }).click(); // they don't share one, so the search opened
  await expect(dialog.getByTestId('bulk-chosen')).toHaveText('Löschen: 1 manuell, danach 1 mit Regel.');
  await dialog.getByRole('contentinfo').getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Muster-AG' })).toHaveCount(4); // the rule decides again
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.filter({ hasText: 'Haushalt' })).toHaveCount(1);
});

test('"Virtuell" lists the selected ones entered by hand: Ändern for one, Löschen; the bar has no Löschen', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByLabel('Datum').fill('01.06.2026'); // empty at first (Vincent, 2026-12-11)
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
  const rows = page.getByTestId('tx');
  await longPress(page, rows.filter({ hasText: 'Bargeld Kiosk' }).getByRole('button'));
  await mark(rows.filter({ hasText: 'VISA' }).getByRole('button'));
  await expect(page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Löschen', exact: true })).toHaveCount(0);
  await (await barAction(page, 'Virtuell')).click();
  const list = page.getByRole('dialog', { name: /^Virtuell · / });
  await expect(list.getByRole('heading', { level: 1 })).toHaveText('Virtuell · 1 Umsatz'); // of the two selected
  await expect(list.getByTestId('listing-tx')).toHaveCount(1);
  await expect(list.getByRole('contentinfo').getByRole('button', { name: 'Ändern' })).toBeDisabled();
  await list.getByLabel('Alle markieren').check();
  await list.getByRole('contentinfo').getByRole('button', { name: 'Ändern' }).click();
  const edit = page.getByRole('dialog', { name: 'Virtuellen Umsatz ändern' });
  await expect(edit.getByLabel('Verwendungszweck')).toHaveValue('Bargeld Kiosk');
  await edit.getByRole('button', { name: 'Schließen' }).click();
  await expect(list.getByTestId('listing-status')).toHaveText('Löschen entfernt 1 virtuellen Umsatz.');
  await list.getByRole('contentinfo').getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(list.getByText('Keiner dieser Umsätze ist virtuell.')).toBeVisible();
  await list.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await expect(page.getByTestId('selected-count')).toHaveText('1'); // the deleted one left the selection
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
});
