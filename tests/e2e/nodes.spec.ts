import { expect, test } from '@playwright/test';
import { barAction, categoryDialog, choosePeriod, deviceLine, expectLevel, mark, openWith, picker, toLevel } from './helpers';

// Knoten and leaves look different wherever a category is shown (Vincent, 2026-12-14: "was ist Node, was ist Leaf"):
// a Knoten carries the tree symbol in its own colour; a category with only Vorgänge below looks like a leaf.
const CATS = ['Ausgaben › Wohnen › Miete', 'Ausgaben › Wohnen › Strom', 'Ausgaben › Lebensmittel', 'Ausgaben › Urlaub › Teneriffa 2026'];
let seq = 1;
const line = (o: object) => {
  seq++;
  return JSON.stringify({ v: 4, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `handy:${seq}`, ...o }) + '\n';
};
const log = () => {
  seq = 1;
  return (
    deviceLine('handy', 'Handy') +
    CATS.map((c, i) => line({ type: 'rule', rule: `r_${i}`, when: `verwendungszweck contains "Xq${i}zz"`, category: c, comment: '', pos: i })).join('') +
    line({ type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Teneriffa 2026', state: 'open', v: 4 })
  );
};
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const CSV = Buffer.from(HEAD + CATS.map((_, i) => `"0${i + 1}.03.26";"0${i + 1}.03.26";"Gebucht";"Kim Muster";"Laden ${i}";"Xq${i}zz Kauf";"Ausgang";"DE10${i}";"-1${i},00";"";"";"KR${i}"`).join('\n') + '\n');

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/handy.jsonl': log() }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(page.getByTestId('tx')).toHaveCount(4);
});

test('"Kategorie wählen" marks Knoten, not leaves nor a category with only Vorgänge below', async ({ page }) => {
  await mark(page.getByTestId('tx').first().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  const deeper = picker(page).getByRole('group', { name: 'Ebene' });
  await toLevel(picker(page), 'Alle'); // it opens at the current category
  await expect(deeper.getByRole('button', { name: 'Ausgaben ›' }).locator('[data-node]')).toHaveCount(1);
  await deeper.getByRole('button', { name: 'Ausgaben ›' }).click();
  await expect(deeper.getByRole('button', { name: 'Wohnen ›' }).locator('[data-node]')).toHaveCount(1);
  await expect(deeper.getByRole('button', { name: 'Lebensmittel', exact: true }).locator('[data-node]')).toHaveCount(0);
  await expect(deeper.getByRole('button', { name: /^Urlaub/ }).locator('[data-node]')).toHaveCount(0);
  // Bold with the number of its sub-categories, a leaf plain (Vincent, 2026-12-16: no violet, no tree symbol).
  const weight = await deeper.locator('[data-node]').first().evaluate((e) => getComputedStyle(e).fontWeight);
  const plain = await deeper.getByRole('button', { name: 'Lebensmittel', exact: true }).evaluate((e) => getComputedStyle(e).fontWeight);
  expect(Number(weight)).toBeGreaterThan(Number(plain));
  await expect(deeper.getByRole('button', { name: 'Wohnen ›' })).toContainText('2');
  await expect(deeper.locator('svg')).toHaveCount(0);
});

test('the Auswertung tree marks Knoten the same way', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const rows = page.getByTestId('stat-row');
  await expect(rows.filter({ hasText: 'Ausgaben' }).first().locator('[data-node]')).toHaveText('Ausgaben');
  const show = page.getByRole('button', { name: 'Alle aufklappen' });
  if (await show.isEnabled()) await show.click();
  await expect(page.locator('[data-key="Ausgaben › Wohnen"] [data-node]')).toHaveText('Wohnen');
  await expect(page.locator('[data-key="Ausgaben › Wohnen › Miete"] [data-node]')).toHaveCount(0);
  await expect(page.locator('[data-key="Ausgaben › Urlaub"] [data-node]')).toHaveCount(0);
});

test('on the PC the levels stand side by side; an earlier column opens and chooses too, its head goes to its level (Vincent, 2026-12-16)', async ({ page }) => {
  test.skip(test.info().project.name === 'phone', 'the phone keeps one level at a time');
  await mark(page.getByTestId('tx').first().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  const pick = picker(page);
  const columns = pick.getByTestId('category-columns');
  const level = pick.getByRole('group', { name: 'Ebene' });
  await expect(columns).toBeVisible();
  await expect(pick.getByTestId('category-path')).toHaveCount(0);
  await toLevel(pick, 'Alle'); // it opens at the current category
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await level.getByRole('button', { name: 'Wohnen ›' }).click();
  await expect(pick.getByTestId('level-head')).toHaveText(['Alle', 'Ausgaben', 'Wohnen']);
  // The open path is marked in its columns; nothing is repeated above the field.
  await expect(pick.getByRole('group', { name: 'Alle' }).getByRole('button', { name: 'Ausgaben ›' })).toHaveClass(/\bon\b/);
  await expect(pick.getByRole('group', { name: 'Ausgaben' }).getByRole('button', { name: 'Wohnen ›' })).toHaveClass(/\bon\b/);
  await expect(level.getByRole('button', { name: 'Miete', exact: true })).toBeVisible();
  // A column's head goes to its level.
  await pick.getByTestId('level-head').getByText('Alle', { exact: true }).click();
  await expect(pick.getByTestId('level-head')).toHaveText(['Alle']);
  // Typed, the matches take the columns' place.
  await level.getByRole('button', { name: 'Ausgaben ›' }).click();
  await pick.getByLabel('Suche').fill('Leb');
  await expect(columns).toHaveCount(0);
  await expect(level.getByRole('button', { name: 'Lebensmittel', exact: true })).toBeVisible();
  await pick.getByLabel('Suche').fill('');
  // A leaf in an earlier column is chosen there.
  await level.getByRole('button', { name: 'Wohnen ›' }).click();
  await pick.getByRole('group', { name: 'Ausgaben' }).getByRole('button', { name: 'Lebensmittel', exact: true }).click();
  await expect(pick).toBeHidden();
  await expect(categoryDialog(page).getByTestId('category-value')).toHaveText('Ausgaben › Lebensmittel');
});

test('"Kategorie wählen" opens the current category as the level: new ones go below it, the search finds everywhere (Vincent, 2026-12-26)', async ({ page }) => {
  const pick = picker(page);
  const search = pick.getByLabel('Suche');
  const level = pick.getByRole('group', { name: 'Ebene' });
  const dialog = categoryDialog(page);
  const value = dialog.getByTestId('category-value');
  const field = dialog.getByTestId('category-field');
  // The category comes from a rule: "Manuell" opens it as the level.
  await mark(page.getByTestId('tx').filter({ hasText: 'Laden 0' }).getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  await expectLevel(pick, ['Ausgaben', 'Wohnen', 'Miete']);
  // On the PC it stands marked among its siblings in the column before.
  if (test.info().project.name !== 'phone') await expect(pick.getByRole('group', { name: 'Wohnen' }).getByRole('button', { name: 'Miete', exact: true })).toHaveClass(/selected/);
  // The search finds every category; emptied, the level is back.
  await search.fill('Lebens');
  await expect(pick.getByTestId('category-option').filter({ hasText: 'Lebensmittel' })).toBeVisible();
  await search.fill('');
  await expectLevel(pick, ['Ausgaben', 'Wohnen', 'Miete']);
  // Enter with nothing typed keeps the category.
  await search.press('Enter');
  await expect(value).toHaveText('Ausgaben › Wohnen › Miete');
  // Back closes at once while no other level was opened; after one was, it goes up.
  await field.click();
  await page.goBack();
  await expect(pick).toBeHidden();
  await expect(dialog).toBeVisible();
  await field.click();
  await toLevel(pick, 'Ausgaben');
  await page.goBack();
  await expectLevel(pick, []);
  await pick.getByRole('button', { name: 'Zurück' }).click();
  // A sibling: one tap up the path, then its box, the current one marked.
  await field.click();
  await toLevel(pick, 'Wohnen');
  await expect(level.getByRole('button', { name: 'Miete', exact: true }).locator('..')).toHaveClass(/selected/);
  await level.getByRole('button', { name: 'Strom', exact: true }).click();
  await expect(value).toHaveText('Ausgaben › Wohnen › Strom');
  // A new sub-category or Vorgang goes right below the current one; a path with ">" counts from the top.
  await field.click();
  await search.fill('Ausgaben > Neues');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › Neues');
  await search.fill('Abschlag 2026');
  await expect(pick.getByTestId('new-category')).toHaveText('Ausgaben › Wohnen › Strom › Abschlag 2026');
  await pick.getByTestId('new-vorgang').click();
  await expect(value).toHaveText('Ausgaben › Wohnen › Strom › Abschlag 2026');
});
