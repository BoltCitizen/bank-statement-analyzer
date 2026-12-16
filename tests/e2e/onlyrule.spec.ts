import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, categoryDialog, deviceLine, mark, openRule, openWith, picker } from './helpers';

// "Nur diese Regel" (Vincent, 2026-12-11): every rule preview lists everything the condition matches; a chip, on whenever
// the preview opens, keeps to what the rule decides at its place. The column "Regel" says who decides the others.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule = (seq: number, id: string, when: string, category: string, comment: string, pos: number) =>
  JSON.stringify({ v: 4, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, type: 'rule', rule: id, when, category, comment, pos }) + '\n';
// Synthetic: rule 1 takes January's rent, rule 2 every payment to the landlord; February is categorized by hand.
const RULES = rule(2, 'r_jan', 'verwendungszweck contains "Jan 26"', 'Wohnen', 'Januar', 0) + rule(3, 'r_land', 'zahlungsempfaenger contains "landlord"', 'Miete', 'Landlord', 1);

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + RULES }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(5);
  await rows.filter({ hasText: 'Feb 26' }).getByRole('button').click();
  await (await barAction(page, 'Manuell')).click();
  await picker(page).getByLabel('Suche').fill('Nebenkosten');
  await picker(page).getByRole('button', { name: 'Neue Kategorie' }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(categoryDialog(page)).toBeHidden();
}

const regeln = (page: Page) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();

/** "Betroffene Umsätze" in the rule editor: open on the PC, folded on the phone. */
async function showMatches(editor: Locator) {
  const fold = editor.locator('button.fold');
  if (await fold.count()) await fold.click();
}

test('a rule\'s Umsätze open on "Nur diese Regel"; off, they show what manual and other rules decide too', async ({ page }) => {
  await start(page);
  await regeln(page);
  const counts = page.getByTestId('rule-count');
  await expect(counts).toHaveText(['1', '2']);
  await counts.nth(1).click();
  const screen = page.getByRole('dialog', { name: /^Regel 2 · / });
  const chip = screen.getByTestId('scope-chip');
  // On: the two the count button counts.
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Regel 2 · 2 Umsätze');
  await expect(chip).toHaveText('Nur diese Regel · 2');
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(screen.getByTestId('ruletx')).toHaveCount(2);
  await expect(screen.getByTestId('shown-count')).toHaveText('2 von 4');
  await expect(screen.getByTestId('ruletx-status')).toHaveText('Die Regel trifft 4 Umsätze und entscheidet 2 davon.');
  // Off: also the manual one and the one rule 1 decides; the column "Regel" says who.
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(screen.getByTestId('ruletx')).toHaveCount(4);
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Regel 2 · 4 Umsätze');
  await expect(screen.getByTestId('ruletx-status')).toHaveText('Die Regel entscheidet 2 davon; die Spalte „Regel“ zeigt, wer die anderen entscheidet.');
  // It starts on again every time (Vincent, 2026-12-11).
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(screen).toBeHidden();
  await counts.nth(1).click();
  await expect(screen.getByTestId('scope-chip')).toHaveAttribute('aria-pressed', 'true');
  await expect(screen.getByTestId('ruletx')).toHaveCount(2);
  await screen.getByRole('button', { name: 'Zurück' }).click();
  // A rule that decides all it matches has no chip.
  await counts.nth(0).click();
  const first = page.getByRole('dialog', { name: /^Regel 1 · / });
  await expect(first.getByTestId('ruletx')).toHaveCount(1);
  await expect(first.getByTestId('scope-chip')).toHaveCount(0);
  await expect(first.getByTestId('ruletx-status')).toHaveText('');
});

test('the rule editor has the chip too: a saved rule at its place, a new one at the place "Reihenfolge" chooses', async ({ page }) => {
  await start(page);
  await regeln(page);
  await openRule(page.getByTestId('rule').nth(1).getByRole('button').first());
  const saved = page.getByRole('dialog', { name: 'Regel 2' });
  await expect(saved.getByTestId('matches')).toHaveText('2');
  await showMatches(saved);
  await expect(saved.getByTestId('rule-tx')).toHaveCount(2);
  await saved.getByTestId('scope-chip').click();
  await expect(saved.getByTestId('matches')).toHaveText('4');
  await expect(saved.getByTestId('rule-tx')).toHaveCount(4);
  await saved.getByRole('button', { name: 'Schließen' }).click();
  await expect(saved).toBeHidden();
  // On the PC the double click left the rule selected (Vincent, 2026-12-13); Escape ends it.
  if (test.info().project.name !== 'phone') await page.keyboard.press('Escape');

  // A new rule from March and April, which rule 2 decides: before rule 2 it takes them, not January (rule 1) or
  // February (by hand); at the end it decides none.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  const rows = page.getByTestId('tx');
  for (const month of ['Mar', 'Apr']) await mark(rows.filter({ hasText: `${month} 26` }).getByRole('button'));
  await (await barAction(page, 'Regel')).click();
  await page.getByRole('dialog', { name: /^Regel · / }).getByRole('button', { name: 'Neue Regel' }).click();
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(editor.getByRole('radio', { name: /Vor Regel 2/ })).toBeChecked();
  await expect(editor.getByTestId('matches')).toHaveText('2');
  await showMatches(editor);
  await expect(editor.getByTestId('scope-chip')).toHaveText('Nur diese Regel · 2');
  await expect(editor.getByTestId('rule-tx')).toHaveCount(2);
  await editor.getByRole('radio', { name: /Am Ende/ }).check();
  await expect(editor.getByTestId('matches')).toHaveText('0');
  await expect(editor.getByTestId('scope-chip')).toHaveText('Nur diese Regel · 0');
  await expect(editor.getByTestId('rule-tx')).toHaveCount(0);
});
