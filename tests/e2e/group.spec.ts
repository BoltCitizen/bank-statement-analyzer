import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { deviceLine, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

async function longPress(page: Page, target: ReturnType<Page['getByRole']>) {
  await target.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name });

test('Kategorisieren shows the largest group; one category for all of it, then the next group comes', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await expect(page.getByTestId('open-count')).toHaveText('5');
  await expect(page.getByTestId('group-label')).toHaveText(/usher/);
  await expect(page.getByTestId('group-tx')).toHaveCount(4);
  await page.getByRole('button', { name: 'Kategorie · 4' }).click();
  const dialog = page.getByRole('dialog', { name: /Kategorie · 4 Umsätze/ });
  await dialog.getByLabel('Suche').fill('#Wohnen');
  await dialog.getByLabel('Suche').press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('open-count')).toHaveText('1');
  await expect(page.getByTestId('group-tx')).toHaveCount(1);
  await expect(page.getByTestId('group-label')).not.toHaveText(/usher/);
  // One step for all four.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('open-count')).toHaveText('5');
});

test('"Regel" opens the rule editor with the group condition; saving it categorizes the group', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await page.getByTestId('group').getByRole('button', { name: 'Regel', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(editor.getByTestId('cond-chip')).toHaveText(/usher/);
  await expect(editor.getByTestId('matches')).toHaveText('Trifft 4 Umsätze');
  const cat = editor.getByRole('textbox', { name: 'Kategorie' });
  await cat.fill('#Miete');
  await cat.press('Enter');
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByTestId('open-count')).toHaveText('1');
  await nav(page, 'Regeln').click();
  await expect(page.getByTestId('rule')).toHaveText([/usher.*4.*Miete/]);
});

test('"Überspringen" hides a group for the session, "Nie gruppieren" for good (listed in Einstellungen)', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(page.getByTestId('open-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Zurückholen' }).click();
  await expect(page.getByTestId('open-count')).toHaveText('5');

  await page.getByRole('button', { name: 'Nie gruppieren' }).click();
  await expect(page.getByTestId('group-label')).toHaveText(/landlord/);
  await expect(page.getByTestId('open-count')).toHaveText('5');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(page.getByTestId('ignored')).toHaveText([/usher/]);
  await page.getByRole('button', { name: /Entfernen:.*usher/ }).click();
  await expect(page.getByTestId('ignored')).toHaveCount(0);
});

test('newest first: the group around the newest transaction', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await page.getByLabel('Zuerst').selectOption({ label: 'Neuester Umsatz' });
  await expect(page.getByTestId('group-label')).toHaveText(/debitkartenumsatz/i);
  await expect(page.getByTestId('group-tx')).toHaveCount(1);
});

test('long press picks some transactions of the group for a category', async ({ page }) => {
  await nav(page, 'Kategorisieren').click();
  await longPress(page, page.getByTestId('group-tx').first().getByRole('button'));
  await page.getByTestId('group-tx').nth(1).getByRole('button').click();
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: 'Kategorie' }).click();
  const dialog = page.getByRole('dialog', { name: /Kategorie · 2 Umsätze/ });
  await dialog.getByLabel('Suche').fill('#Wohnen');
  await dialog.getByLabel('Suche').press('Enter');
  await expect(page.getByTestId('open-count')).toHaveText('3');
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
});

test('Umsätze: long press selects any transactions for one category', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await longPress(page, rows.nth(1).getByRole('button'));
  await rows.nth(2).getByRole('button').click();
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(bar.getByRole('button', { name: 'Löschen' })).toHaveCount(0); // statement bookings can't be deleted
  await bar.getByRole('button', { name: 'Kategorie' }).click();
  const dialog = page.getByRole('dialog', { name: /Kategorie · 2 Umsätze/ });
  await dialog.getByLabel('Suche').fill('#Wohnen');
  await dialog.getByLabel('Suche').press('Enter');
  await expect(page.getByText('Wohnen')).toHaveCount(2);
});
