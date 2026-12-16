import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, columnFilter, deviceLine, longPress, mark, openWith, picker, openFilters, closeFilters } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
}

test('follow-up from the selection; the details only show it; the filter shows open ones until it is closed', async ({ page }) => {
  await start(page);
  const row = page.getByTestId('tx').filter({ hasText: 'Firma/Ausland' });
  await longPress(page, row.getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  const form = page.getByRole('dialog', { name: /Nachverfolgen · 1/ });
  await expect(form.getByLabel('Notiz', { exact: true })).toBeFocused(); // ready to type (Vincent, 2026-12-08)
  await form.getByLabel('Notiz', { exact: true }).fill('Beleg suchen');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx').filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toContainText('Beleg suchen');

  // "Details" shows them, read only (Vincent, 2026-12-07: every action from the selection; 2026-12-08: a tap marks).
  await row.getByRole('button').click();
  await (await barAction(page, 'Details')).click();
  const layer = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(layer.getByTestId('followup')).toContainText('Beleg suchen');
  await expect(layer.getByRole('button')).toHaveText(['']); // only "Schließen"
  await expect(layer.getByRole('textbox')).toHaveCount(0);
  await layer.getByRole('button', { name: 'Schließen' }).click();
  await row.getByRole('button').click(); // unmarked again, the selection ends

  // No chip "Nachverfolgen" (Vincent, 2026-12-16): the column Kommentar filters by its source.
  await expect(page.getByRole('button', { name: /Nachverfolgen ·/ })).toHaveCount(0);
  const filter = await columnFilter(page, page, 'comment', 'Kommentar');
  await filter.getByRole('group', { name: 'Quelle' }).getByRole('button', { name: 'Nachverfolgen' }).click();
  await filter.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(1);
  await longPress(page, page.getByTestId('tx').getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  // No "Erledigt" (Vincent, 2026-12-11: "der Mülleimer tut das gleiche"): the trash icon empties the Notiz, Speichern closes it.
  await expect(form.getByRole('button', { name: 'Erledigt' })).toHaveCount(0);
  await expect(form.getByLabel('Notiz', { exact: true })).toHaveValue('Beleg suchen');
  await form.getByRole('button', { name: 'Notiz löschen' }).click();
  await expect(form.getByLabel('Notiz', { exact: true })).toHaveValue('');
  await expect(form.getByRole('contentinfo')).not.toContainText('Notiz fehlt.');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByTestId('tx')).toHaveCount(0); // closed, it no longer has a follow-up
  await (await openFilters(page, page)).getByRole('button', { name: 'Filter entfernen: Kommentar' }).click();
  await closeFilters(page);
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

test('a transaction entered by hand is marked "Virtuell", without ≈, and takes a category', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await expect(form.getByLabel('Erwartet')).toHaveCount(0);
  await form.getByLabel('Betrag in €').fill('28,29');
  // The calendar of a field without bookings to keep to offers "Heute" (Vincent, 2026-12-08); a day is taken at once.
  await form.getByRole('button', { name: 'Kalender öffnen' }).click();
  const cal = page.getByRole('dialog', { name: 'Datum wählen' });
  await expect(cal.getByRole('button', { name: 'Heute' })).toBeEnabled();
  await expect(cal.getByRole('button', { name: /verfügbarer Tag/ })).toHaveCount(0);
  await cal.getByRole('combobox', { name: 'Jahr' }).selectOption('2026');
  await cal.getByRole('combobox', { name: 'Monat' }).selectOption({ label: 'Mai' });
  await cal.getByRole('button', { name: 'Mittwoch, 27. Mai 2026' }).click();
  await expect(cal).toBeHidden();
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Datum')).toHaveValue('27.05.2026');
  await form.getByLabel('An').fill('Online-Shop');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  const v = page.getByTestId('tx').filter({ hasText: 'Online-Shop' });
  await expect(v).toContainText('−28,29 €');
  await expect(v).not.toContainText('≈');
  await expect(v.locator('[data-col="comment"]').getByRole('img', { name: 'Virtuell' })).toHaveCount(1); // its symbol, no word

  await v.getByRole('button').click(); // marks it (Vincent, 2026-12-08)
  await (await barAction(page, 'Details')).click();
  const layer = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(layer.getByRole('button', { name: 'Ändern' })).toHaveCount(0); // details only
  await layer.getByRole('button', { name: 'Schließen' }).click();
  // "Ändern" is in the selection's list "Virtuell" (Vincent, 2026-12-08), for one transaction entered by hand.
  await (await barAction(page, 'Virtuell')).click();
  const list = page.getByRole('dialog', { name: /^Virtuell · / });
  await list.getByLabel('Alle markieren').check();
  await list.getByRole('contentinfo').getByRole('button', { name: 'Ändern' }).click();
  const edit = page.getByRole('dialog', { name: 'Virtuellen Umsatz ändern' });
  await expect(edit.getByLabel('An')).toHaveValue('Online-Shop');
  await edit.getByRole('button', { name: 'Schließen' }).click();
  await list.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Manuell' }).click();
  const dialog = page.getByRole('dialog', { name: /Manuell · 1/ });
  await picker(page).getByLabel('Suche').fill('#Einkauf');
  await picker(page).getByLabel('Suche').press('Enter');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  await expect(v).toContainText('Einkauf');
});

test('a tap selects hand-entered transactions to delete them in the list "Virtuell"; "Details" there shows one', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByLabel('Datum').fill('01.06.2026'); // empty at first (Vincent, 2026-12-11)
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
  await page.getByTestId('tx').filter({ hasText: 'Bargeld Kiosk' }).getByRole('button').click();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await (await barAction(page, 'Virtuell')).click();
  const list = page.getByRole('dialog', { name: /^Virtuell · / });
  const details = list.getByRole('contentinfo').getByRole('button', { name: 'Details' });
  await expect(details).toBeDisabled();
  await list.getByTestId('listing-tx').getByRole('button').click();
  await details.click();
  await expect(page.getByRole('dialog', { name: 'Umsatz', exact: true })).toContainText('Bargeld Kiosk');
  await page.getByRole('dialog', { name: 'Umsatz', exact: true }).getByRole('button', { name: 'Schließen' }).click();
  await expect(list.getByTestId('listing-tx').getByRole('button')).toHaveAttribute('aria-pressed', 'true'); // still marked
  await list.getByRole('contentinfo').getByRole('button', { name: 'Löschen', exact: true }).click();
  await list.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(6);
});

test('"Nachverfolgen" in the selection bar sets one note for all selected; emptied, Speichern closes the open ones', async ({ page }) => {
  await start(page);
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await mark(rows.nth(2).getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  const layer = page.getByRole('dialog', { name: /Nachverfolgen · 2/ });
  await layer.getByLabel('Notiz', { exact: true }).fill('Beleg prüfen');
  await layer.getByRole('button', { name: 'Speichern' }).click();
  await expect(layer).toBeHidden();
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Beleg prüfen');
  // One step for Rückgängig.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(0);

  // Empty with none open: nothing to close, "Notiz fehlt.".
  await longPress(page, rows.nth(3).getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  const one = page.getByRole('dialog', { name: /Nachverfolgen · 1/ });
  await expect(one.getByRole('contentinfo')).toContainText('Notiz fehlt.');
  await expect(one.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await one.getByLabel('Notiz', { exact: true }).fill('Quittung');
  await one.getByRole('button', { name: 'Speichern' }).click();
  await expect(one).toBeHidden();

  // "Verschiedene" (one open, one without): untouched, Speichern changes nothing; the trash icon, then Speichern closes
  // the open one only, in one step.
  await longPress(page, rows.nth(3).getByRole('button'));
  await mark(rows.nth(4).getByRole('button'));
  await (await barAction(page, 'Nachverfolgen')).click();
  await expect(layer.getByLabel('Notiz', { exact: true })).toHaveAttribute('placeholder', 'Verschiedene');
  await expect(layer.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await layer.getByRole('button', { name: 'Notiz löschen' }).click();
  await expect(layer.getByRole('button', { name: 'Speichern' })).toBeEnabled();
  await layer.getByRole('button', { name: 'Speichern' }).click();
  await expect(layer).toBeHidden();
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(1);
  await expect(rows.nth(3)).toContainText('Quittung');
});
