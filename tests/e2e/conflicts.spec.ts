import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, longPress, openWith, picker } from './helpers';

// Transactions already decided by a rule or by hand (Vincent, 2026-12-08): "Reihenfolge" for a new rule, and the
// selection's own lists "Regeln", "Manuell" and "Virtuell" to change or delete what decides them.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
// A rule with a Name, like the "BVE" one of the report: every "Contract" booking goes to one category.
const OLD =
  JSON.stringify({ id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_old', when: 'verwendungszweck contains "Contract"', category: 'Einnahmen · Dividenden · Muster-AG', comment: 'Muster AG', pos: 0 }) + '\n';

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + OLD }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
}

/** Selects the four "Contract" bookings (rows 2 to 5, newest first). */
async function selectContract(page: Page) {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  for (const i of [2, 3, 4]) await rows.nth(i).getByRole('button').click();
  await expect(page.getByTestId('selected-count')).toHaveText('4');
}

test('a new rule from transactions an older rule decides goes before it, so it decides them', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(4);
  await selectContract(page);
  await (await barAction(page, 'Regel erstellen')).click();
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
  await expect(page.getByTestId('tx').filter({ hasText: 'Sonstige' })).toHaveCount(4);
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(0);
  // In Regeln the new one stands first and decides the four; the old one decides none now.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  const rules = page.getByTestId('rule');
  await expect(rules.nth(0).getByLabel('Umsätze', { exact: true })).toHaveText('4');
  await expect(rules.nth(0)).toContainText('Sonstige');
  await expect(rules.nth(1).getByLabel('Umsätze', { exact: true })).toHaveText('0');
  await expect(rules.nth(1)).toContainText('Muster-AG');
  // One step for "Rückgängig".
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('rule')).toHaveCount(1);
});

test('"Am Ende" leaves the older rule deciding', async ({ page }) => {
  await start(page);
  await selectContract(page);
  await (await barAction(page, 'Regel erstellen')).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await editor.getByRole('radio', { name: /Am Ende/ }).check();
  await editor.getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill('Sonstige');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(4);
});

test('"Regeln" lists the rules that decide the selection: a tap opens one, the selected ones are deleted', async ({ page }) => {
  await start(page);
  await selectContract(page);
  await (await barAction(page, 'Regeln')).click();
  const list = page.getByRole('dialog', { name: /^Regeln · / });
  await expect(list.getByRole('heading', { level: 1 })).toHaveText('Regeln · 4 Umsätze'); // the selected ones a rule decides
  const rules = list.getByTestId('rule');
  await expect(rules).toHaveText([/Contract.*Muster AG.*4.*Muster-AG/]);
  // A tap opens the rule; closing the editor comes back to the list (Vincent, 2026-12-08).
  await rules.getByRole('button').first().click();
  const editor = page.getByRole('dialog', { name: /^Regel \d+$/ });
  await expect(editor.getByRole('textbox', { name: 'Name' })).toHaveValue('Muster AG');
  await editor.getByRole('button', { name: 'Schließen' }).click();
  await expect(list).toBeVisible();
  // "Löschen" says what it does before, and asks nothing.
  await expect(list.getByTestId('listing-status')).toHaveText('Regeln auswählen.');
  await list.getByLabel('Alle markieren').check();
  await expect(list.getByTestId('listing-status')).toHaveText('Löschen entfernt 1 Regel; danach 4 ohne Kategorie.');
  await list.getByRole('contentinfo').getByRole('button', { name: 'Löschen' }).click();
  await expect(list.getByText('Keine Regel entscheidet diese Umsätze.')).toBeVisible();
  await expect(list.getByRole('heading', { level: 1 })).toHaveText('Regeln · 0 Umsätze');
  await list.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('4'); // the selection stays
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('tx').filter({ hasText: 'Muster-AG' })).toHaveCount(4);
});

test('"Manuell" lists the selected ones categorized by hand: change with Kategorie, delete with Löschen', async ({ page }) => {
  await start(page);
  const rows = page.getByTestId('tx');
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await longPress(page, rows.nth(1).getByRole('button'));
  await expect(await barAction(page, 'Manuell')).toBeDisabled(); // nothing set by hand yet
  if (await page.getByRole('menu').count()) await page.getByRole('button', { name: 'Menü schließen' }).click();
  await bar.getByRole('button', { name: 'Kategorie' }).click();
  await picker(page).getByLabel('Suche').fill('Haushalt');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(rows.filter({ hasText: 'Haushalt' })).toHaveCount(1);

  await selectContract(page);
  await (await barAction(page, 'Manuell')).click();
  const list = page.getByRole('dialog', { name: /^Manuell · / });
  await expect(list.getByRole('heading', { level: 1 })).toHaveText('Manuell · 1 Umsatz'); // of the four selected
  await expect(list.getByTestId('listing-tx')).toHaveCount(1);
  await list.getByLabel('Alle markieren').check();
  await expect(list.getByTestId('listing-status')).toHaveText('Löschen entfernt 1 manuelle Zuordnung; danach 1 mit Regel.');
  // Kategorie changes the selected ones' category, above the list.
  await list.getByRole('contentinfo').getByRole('button', { name: 'Kategorie' }).click();
  await categoryDialog(page).getByTestId('category-field').click(); // it has one already, so the search doesn't open by itself
  await picker(page).getByLabel('Suche').fill('Garten');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(list.getByTestId('listing-tx')).toContainText('Garten');
  await expect(list.getByTestId('selected-count')).toHaveText('1'); // still selected in the list
  await list.getByRole('contentinfo').getByRole('button', { name: 'Löschen' }).click();
  await expect(list.getByText('Keiner dieser Umsätze ist manuell kategorisiert.')).toBeVisible();
  await page.goBack(); // the back gesture closes the list
  await expect(list).toBeHidden();
  await expect(rows.filter({ hasText: 'Muster-AG' })).toHaveCount(4); // the rule decides again
});

test('"Virtuell" lists the selected ones entered by hand: Ändern for one, Löschen; the bar has no Löschen', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
  const rows = page.getByTestId('tx');
  await longPress(page, rows.filter({ hasText: 'Bargeld Kiosk' }).getByRole('button'));
  await rows.filter({ hasText: 'VISA' }).getByRole('button').click();
  await expect(page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Löschen' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Löschen' })).toHaveCount(0);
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
  await list.getByRole('contentinfo').getByRole('button', { name: 'Löschen' }).click();
  await expect(list.getByText('Keiner dieser Umsätze ist virtuell.')).toBeVisible();
  await list.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await expect(page.getByTestId('selected-count')).toHaveText('1'); // the deleted one left the selection
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
});
