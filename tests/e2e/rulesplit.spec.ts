import { expect, test, type Locator, type Page } from '@playwright/test';
import { deviceLine, mark, openRule, openWith, picker, storeFiles } from './helpers';

// "Aufteilen per Regel" (Vincent, 2026-12-20): a rule decides the whole transaction and splits it into parts, each with
// its own category; the rest has the rule's own. Changing the parts by hand makes a manual split; "Löschen" stays with
// the rule.
const line = (seq: number, o: object) => JSON.stringify({ v: 5, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, ...o }) + '\n';
function files(): Record<string, string> {
  return {
    'log/handy.jsonl':
      deviceLine('handy', 'Handy') +
      line(2, { type: 'rule', rule: 'r1', when: 'zahlungspflichtiger contains "Musterfirma"', category: 'Einnahmen › Gehalt', comment: 'Gehalt', split: [{ cents: -5000, category: 'Ausgaben › Fahrrad' }], pos: 0 }) +
      line(3, { type: 'rule', rule: 'r2', when: 'zahlungsempfaenger contains "Bistro"', category: 'Ausgaben › Gastro', comment: 'Bistro', pos: 1 }),
  };
}
function csv(): Buffer {
  const head =
    '"Girokonto";"DE123"\n"Zeitraum:";"01.11.2026 – 30.11.2026";\n"Kontostand vom 30.11.2026:";"9.999,99 €"\n""\n' +
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
  return Buffer.from(
    head +
      '"28.11.26";"28.11.26";"Gebucht";"Musterfirma GmbH";"Kim Muster";"Lohn 11/2026";"Eingang";"DE0001";"2.950,00";"";"";"KR1"\n' +
      '"12.11.26";"12.11.26";"Gebucht";"Kim Muster";"Bistro Mittag";"Essen";"Ausgang";"DE0002";"-18,50";"";"";"KR2"\n',
  );
}
async function open(page: Page) {
  await openWith(page, files(), 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: csv() });
  await expect(page.getByTestId('tx')).toHaveCount(3);
}
const row = (page: Page, text: string): Locator => page.getByTestId('tx').filter({ hasText: text });
async function split(page: Page): Promise<Locator> {
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await bar.getByRole('button', { name: /^Aufteilen/ }).click();
  return page.getByRole('dialog', { name: /^Aufteil/ });
}

test('the rule splits the salary; its window changes the parts; the editor saves them', async ({ page }) => {
  await open(page);
  await expect(row(page, '3.000,00')).toContainText('Gehalt');
  await expect(row(page, '50,00')).toContainText('Fahrrad');

  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await openRule(page.getByTestId('rule').filter({ hasText: 'Gehalt' }).getByRole('button').first());
  const editor = page.getByRole('dialog', { name: 'Regel 1' });
  const box = editor.getByTestId('rule-split-box');
  await expect(box).toContainText('−50,00 €');
  await expect(box).toContainText('Rest');
  // With a split, the box takes the place of Kategorie, Kommentar and Nachverfolgen (Frage 5 B).
  await expect(editor.getByTestId('category-field')).toHaveCount(0);
  await box.getByRole('button', { name: /^Aufteilen/ }).click();
  const w = page.getByRole('dialog', { name: 'Aufteilung der Regel' });
  await expect(w.getByTestId('rule-split-total')).toHaveText('2.950,00 €');
  await expect(w.getByTestId('rule-split-rest-amount')).toHaveValue('≈ +3000,00');
  await w.getByTestId('rule-split-amount-0').fill('-55');
  await expect(w.getByTestId('rule-split-rest-amount')).toHaveValue('≈ +3005,00');
  await w.getByRole('button', { name: /^Fertig/ }).click();
  await expect(w).toBeHidden();
  await expect(box).toContainText('−55,00 €');
  await editor.getByRole('button', { name: /^Speichern/ }).click();
  await expect(editor).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(row(page, '3.005,00')).toContainText('Gehalt');
  await expect(row(page, '55,00')).toContainText('Fahrrad');
});

test('a part of a rule split: "Löschen" stays with the rule; changed by hand it becomes a manual split that outlives the rule', async ({ page }) => {
  await open(page);
  await mark(row(page, '3.000,00').getByRole('button').first());
  const d = await split(page);
  await expect(d.getByRole('heading', { name: 'Aufteilung bearbeiten' })).toBeVisible();
  await expect(d.getByRole('button', { name: /^Löschen/ })).toBeDisabled();
  await expect(d.getByTestId('split-status')).toHaveText('Die Aufteilung kommt von der Regel „Gehalt“: Löschen geht dort.');
  await expect(d.getByTestId('split-rule')).toHaveText('Gehalt');
  // Kantine split off: "+ Anteil" goes before the rest, which follows.
  await d.getByTestId('split-add').click();
  await d.getByTestId('split-amount-1').fill('-85');
  await expect(d.getByTestId('split-amount-2')).toHaveValue('+3085,00');
  await expect(d.getByTestId('split-status')).toHaveText('Speichern macht die Aufteilung manuell: Sie bleibt, auch wenn die Regel „Gehalt“ wegfällt.');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(d).toBeHidden();
  await expect(page.getByTestId('tx')).toHaveCount(4);
  await expect(row(page, '3.085,00')).toContainText('Gehalt');
  await expect(row(page, '50,00')).toContainText('Fahrrad');
  // The rule goes: the manual split stays.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await openRule(page.getByTestId('rule').filter({ hasText: 'Gehalt' }).getByRole('button').first());
  await page.getByRole('dialog', { name: 'Regel 1' }).getByRole('button', { name: /^Löschen/ }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(4);
  await expect(row(page, '3.085,00')).toContainText('Gehalt');
});

test('the rule goes: its split goes, the salary is one again without a category', async ({ page }) => {
  await open(page);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await openRule(page.getByTestId('rule').filter({ hasText: 'Gehalt' }).getByRole('button').first());
  const editor = page.getByRole('dialog', { name: 'Regel 1' });
  await expect(editor.getByTestId('rule-problem')).toHaveText('Löschen: eine Aufteilung fällt weg, samt allem, was an ihren Anteilen gesetzt ist; danach 1 ohne Kategorie.');
  await editor.getByRole('button', { name: /^Löschen/ }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(2);
  await expect(row(page, '2.950,00')).not.toContainText('Gehalt');
});

test('a Kommentar on a part of a rule split keeps the split the rule\'s; it goes with the rule', async ({ page }) => {
  await open(page);
  await mark(row(page, '50,00').getByRole('button').first());
  const d = await split(page);
  await d.getByTestId('split-part').nth(0).getByRole('textbox', { name: 'Kommentar' }).fill('Leasing');
  await expect(d.getByTestId('split-status')).toHaveText('Die Aufteilung bleibt die der Regel „Gehalt“; was an den Anteilen von Hand gesetzt ist, fällt mit ihr weg.');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(d).toBeHidden();
  await expect(row(page, '50,00')).toContainText('Leasing');
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await openRule(page.getByTestId('rule').filter({ hasText: 'Gehalt' }).getByRole('button').first());
  await page.getByRole('dialog', { name: 'Regel 1' }).getByRole('button', { name: /^Löschen/ }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(2);
  await expect(page.getByTestId('tx').filter({ hasText: 'Leasing' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(row(page, '50,00')).toContainText('Leasing');
});

test('a rule may only split, with no category at all (Vincent, 2026-12-20)', async ({ page }) => {
  const seeded = files();
  seeded['log/handy.jsonl'] += line(4, { type: 'rule', rule: 'r3', when: 'zahlungsempfaenger contains "Bistro"', category: '', comment: 'Teilen', split: [{ id: 1, cents: -500 }], pos: 0 });
  await openWith(page, seeded, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: csv() });
  await expect(page.getByTestId('tx')).toHaveCount(4);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  const rule = page.getByTestId('rule').filter({ hasText: 'Teilen' });
  await expect(rule).toContainText('Ohne Kategorie');
  await openRule(rule.getByRole('button').first());
  const editor = page.getByRole('dialog', { name: /^Regel \d/ });
  await editor.getByRole('button', { name: /^Aufteilen/ }).click();
  const w = page.getByRole('dialog', { name: 'Aufteilung der Regel' });
  await w.getByTestId('rule-split-amount-0').fill('-6');
  await expect(w.getByRole('button', { name: /^Fertig/ })).toBeEnabled();
  await w.getByRole('button', { name: /^Fertig/ }).click();
  await editor.getByRole('button', { name: /^Speichern/ }).click();
  await expect(editor).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(row(page, '12,50')).toHaveCount(1);
  await expect(row(page, '6,00')).toHaveCount(1);
});

test('R on a part of a rule split lists its rule; no new rule from parts only', async ({ page }) => {
  await open(page);
  await mark(row(page, '50,00').getByRole('button').first());
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(bar.getByRole('button', { name: /^Regel/ })).toBeEnabled();
  await page.keyboard.press('r');
  const list = page.getByRole('dialog', { name: /^Regel · 1 Umsatz/ });
  await expect(list.getByTestId('rule')).toHaveCount(1);
  await expect(list.getByTestId('rule')).toContainText('Gehalt');
  await expect(list.getByRole('button', { name: /^Neue Regel/ })).toBeDisabled();
  await expect(list.getByTestId('listing-why')).toHaveText('Regeln entscheiden keine Anteile.');
  await openRule(list.getByTestId('rule').getByRole('button').first());
  await expect(page.getByRole('dialog', { name: 'Regel 1' })).toBeVisible();
});

test('a rule that splits counts and lists the original transaction in its previews, not its parts', async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + line(2, { type: 'rule', rule: 'r1', when: 'zahlungspflichtiger contains "Musterfirma"', category: '', comment: 'Gehalt', split: [{ cents: -5000 }], pos: 0 }) }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: csv() });
  await expect(page.getByTestId('tx')).toHaveCount(3);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  const count = page.getByTestId('rule').filter({ hasText: 'Gehalt' }).getByTestId('rule-count');
  await expect(count).toHaveText('1');
  await count.click();
  const preview = page.getByRole('dialog', { name: /^Regel 1 · 1 Umsatz/ });
  await expect(preview).toBeVisible();
  // The original salary (Vincent, 2026-12-20: "die Originalumsätze, nicht die aufgeteilten"), as the rule's own.
  const rows = preview.getByTestId('ruletx');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('2.950,00');
  await expect(rows).not.toContainText('Anteil');
  await rows.click();
  await preview.getByRole('button', { name: /^Details/ }).click();
  await expect(page.getByTestId('tx-category')).toContainText('aufgeteilt · 2 Anteile');
});

test('"Neuer Vorgang" for a part and for the rest: open Vorgänge once the rule is saved, in one step; not one in the other', async ({ page }) => {
  await open(page);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Regeln' }).click();
  await openRule(page.getByTestId('rule').filter({ hasText: 'Gehalt' }).getByRole('button').first());
  const editor = page.getByRole('dialog', { name: 'Regel 1' });
  const box = editor.getByTestId('rule-split-box');
  const w = page.getByRole('dialog', { name: 'Aufteilung der Regel' });
  const make = async (place: Locator, path: string) => {
    await place.getByTestId('category-field').click();
    await picker(page).getByLabel('Suche').fill(path);
    await picker(page).getByTestId('new-vorgang').click();
  };
  await box.getByRole('button', { name: /^Aufteilen/ }).click();
  await make(w.getByTestId('rule-split-part'), 'Ausgaben > Fahrrad > Leasing 2026');
  await make(w.getByTestId('rule-split-rest'), 'Ausgaben > Fahrrad > Leasing 2026 > Rate');
  await expect(w.getByTestId('rule-split-status')).toHaveText('„Rate“: Kein Vorgang im Vorgang „Leasing 2026“ möglich.');
  await expect(w.getByRole('button', { name: /^Fertig/ })).toBeDisabled();
  await make(w.getByTestId('rule-split-rest'), 'Einnahmen > Gehalt > Bonus 2026');
  await w.getByRole('button', { name: /^Fertig/ }).click();
  await expect(box.locator('[data-vorgang="open"]')).toHaveText(['Leasing 2026', 'Bonus 2026']);
  // Opened again before "Speichern", the window still knows them.
  await box.getByRole('button', { name: /^Aufteilen/ }).click();
  await expect(w.locator('[data-vorgang="open"]')).toHaveText(['Leasing 2026', 'Bonus 2026']);
  await w.getByRole('button', { name: /^Fertig/ }).click();
  await editor.getByRole('button', { name: /^Speichern/ }).click();
  await expect(editor).toBeHidden();
  const log = (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l));
  const marks = log.filter((l) => l.type === 'categoryVorgang');
  expect(marks.map((l) => [l.category, l.state])).toEqual([
    ['Ausgaben › Fahrrad › Leasing 2026', 'open'],
    ['Einnahmen › Gehalt › Bonus 2026', 'open'],
  ]);
  expect(new Set([...marks, log.findLast((l) => l.type === 'rule')].map((l) => l.action)).size).toBe(1);
});
