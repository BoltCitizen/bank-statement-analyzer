import { expect, test, type Locator, type Page } from '@playwright/test';
import { barAction, choosePeriod, deviceLine, expectLevel, mark, oldVirtual, openWith, picker, storeFiles } from './helpers';

// "+ Umbuchung" (Vincent, 2026-12-26): the only virtual transactions that can be made: 0 € in all, made with at least
// two parts, each with a Kategorie. On a category's screen the first part has that category; the date is not filled in.
const TREE: [string, string][] = [
  ['Miete', 'Ausgaben › Wohnen › Miete'],
  ['Sport', 'Ausgaben › Freizeit › Sport'],
  ['Kino', 'Ausgaben › Freizeit › Kino'],
  ['Gehalt', 'Einnahmen › Gehalt'],
];
const NUMBERS: [string, number][] = [
  ['Ausgaben', 1], ['Einnahmen', 2], ['Ausgaben › Wohnen', 1], ['Ausgaben › Freizeit', 2],
  ['Ausgaben › Wohnen › Miete', 1], ['Ausgaben › Freizeit › Sport', 1], ['Ausgaben › Freizeit › Kino', 2], ['Einnahmen › Gehalt', 1],
];
function files(): Record<string, string> {
  let seq = 2;
  const line = (o: Record<string, unknown>) => JSON.stringify({ ...o, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `handy:${seq++}`, v: 4 }) + '\n';
  let log = deviceLine('handy', 'Handy');
  TREE.forEach(([w, c], i) => (log += line({ type: 'rule', rule: `r${i}`, when: `verwendungszweck contains "${w}"`, category: c, comment: '', pos: i })));
  NUMBERS.forEach(([c, n]) => (log += line({ type: 'categoryNumber', category: c, n })));
  return { 'log/handy.jsonl': log };
}
function csv(): Buffer {
  const head =
    '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.01.2026";\n"Kontostand vom 31.01.2026:";"9.999,99 €"\n""\n' +
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
  const rows = TREE.map(([w], i) => {
    const d = `${String(i + 2).padStart(2, '0')}.01.26`;
    const income = w === 'Gehalt';
    return `"${d}";"${d}";"Gebucht";"Kim Muster";"Laden ${i}";"${w} Januar";"${income ? 'Eingang' : 'Ausgang'}";"DE00${1000 + i}";"${income ? '' : '-'}${10 + i},00";"";"";"KR${i}"`;
  });
  return Buffer.from(head + rows.join('\n') + '\n');
}
async function open(page: Page, virtual: Record<string, string> = {}, shown = TREE.length) {
  await openWith(page, { ...files(), ...virtual }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: csv() });
  await expect(page.getByTestId('tx')).toHaveCount(shown);
}
/** A category's screen, opened from Kategorien's tree (the whole period, all levels open). */
async function category(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Kategorien' }).click();
  await choosePeriod(page, 'Alles');
  const all = page.getByRole('button', { name: 'Alle aufklappen' });
  if (await all.isEnabled()) await all.click();
  await page.getByTestId('stat-row').locator('button.open', { hasText: name }).click();
  return page.getByRole('dialog').filter({ has: page.locator('#statcat-title', { hasText: name }) });
}
/** A box of the open level in "Kategorie wählen" (its number before the name while there are numbers). */
const box = (page: Page, name: string) => picker(page).getByRole('group', { name: 'Ebene' }).getByRole('button', { name: new RegExp(`^([\\d.]+ )?${name}$`) });
const lines = async (page: Page) => (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);

const rowsOf = (page: Page, text: string) => page.getByTestId('tx').filter({ hasText: text });
const newForm = (page: Page) => page.getByRole('dialog', { name: 'Neue Umbuchung' });
const part = (form: Locator, i: number) => form.getByTestId('split-part').nth(i);
async function choose(page: Page, form: Locator, i: number, name: string) {
  await part(form, i).getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill(name);
  await picker(page).getByLabel('Suche').press('Enter');
  await expect(picker(page)).toBeHidden();
}
/** The bar's "Aufteilen" for one part. */
async function editTransfer(page: Page, row: Locator): Promise<Locator> {
  await mark(row.getByRole('button').first());
  await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).getByRole('button', { name: /^Aufteilen/ }).click();
  return page.getByRole('dialog', { name: 'Umbuchung bearbeiten' });
}

test('"+ Umbuchung" makes a transaction of 0 € with its parts in one step; changed and deleted as a whole', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: 'Virtuell', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Umbuchung', exact: true }).click();
  const form = newForm(page);
  const save = form.getByRole('button', { name: /^Speichern/ });
  await expect(form.getByLabel('Datum')).toBeFocused();
  await expect(form.getByLabel('Datum')).toHaveValue('');
  await expect(form.getByTestId('split-part')).toHaveCount(2);
  await expect(form.getByTestId('split-pct-0')).toHaveCount(0);
  await expect(form.getByTestId('virtual-amount')).toHaveCount(0);
  await expect(form.getByRole('button', { name: /^Löschen/ })).toHaveCount(0);
  await expect(form.getByTestId('split-status')).toHaveText('Datum fehlt.');
  await form.getByLabel('Datum').fill('20.01.2026');
  await form.getByLabel('Verwendungszweck').fill('Jobrad Januar');
  await expect(form.getByTestId('split-status')).toHaveText('Anteil 1: Betrag fehlt oder ist keine Zahl.');
  await form.getByTestId('split-amount-0').fill('50');
  await expect(form.getByTestId('split-amount-1')).toHaveValue('−50,00'); // the rest
  await expect(form.getByTestId('split-status')).toHaveText('Anteil 1: Kategorie fehlt.');
  await choose(page, form, 0, 'Gehalt');
  await expect(form.getByTestId('split-status')).toHaveText('Anteil 2: Kategorie fehlt.');
  await expect(save).toBeDisabled();
  await choose(page, form, 1, 'Sport');
  await part(form, 1).getByRole('textbox', { name: 'Kommentar' }).fill('Leasing');
  const before = (await lines(page)).length;
  await save.click();
  await expect(form).toBeHidden();
  const added = (await lines(page)).slice(before);
  expect(new Set(added.map((l) => l.action)).size).toBe(1);
  expect(added.find((l) => l.type === 'virtual')).toMatchObject({ cells: { 'Betrag (€)': '0,00', Verwendungszweck: 'Jobrad Januar', Buchungsdatum: '20.01.2026' } });

  // Only the parts list, named "Umbuchung"; the whole one never does.
  await expect(page.getByTestId('tx')).toHaveCount(TREE.length + 2);
  const both = rowsOf(page, 'Jobrad Januar');
  await expect(both).toHaveCount(2);
  await expect(both.filter({ hasText: 'Gehalt' }).locator('[data-col="party"]')).toHaveText('Umbuchung');
  await expect(both.filter({ hasText: 'Sport' })).toContainText('−50,00');
  await expect(both.filter({ hasText: 'Sport' })).toContainText('Leasing');

  // A part's details: Art "Umbuchung", no Gesamtbetrag, no Von/An.
  await mark(both.first().getByRole('button').first());
  await (await barAction(page, 'Details')).click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(details.getByTestId('kind')).toHaveText('Umbuchung · 1 von 2');
  await expect(details.getByTestId('part-total')).toHaveCount(0);
  await expect(details.getByText('Zahlungspflichtige*r')).toHaveCount(0);
  await details.getByRole('button', { name: 'Schließen' }).click();
  await mark(both.first().getByRole('button').first());

  const edit = await editTransfer(page, both.first());
  await expect(edit.getByLabel('Datum')).toHaveValue('20.01.2026');
  await expect(edit.getByTestId('split-status')).toHaveText('Löschen: Die Umbuchung mit allen Anteilen.');
  await edit.getByLabel('Verwendungszweck').fill('Jobrad Februar');
  await edit.getByTestId('split-amount-0').fill('60');
  await edit.getByRole('button', { name: /^Speichern/ }).click();
  await expect(edit).toBeHidden();
  await expect(rowsOf(page, 'Jobrad Februar').filter({ hasText: '60,00' })).toHaveCount(2);

  const again = await editTransfer(page, rowsOf(page, 'Jobrad Februar').first());
  await again.getByRole('button', { name: /^Löschen/ }).click();
  await expect(again).toBeHidden();
  await expect(page.getByTestId('tx')).toHaveCount(TREE.length); // no 0 € one left behind
  const undo = page.getByRole('button', { name: 'Rückgängig' });
  await undo.click();
  await expect(rowsOf(page, 'Jobrad Februar').filter({ hasText: 'Sport' })).toHaveCount(1);
  await undo.click();
  await expect(rowsOf(page, 'Jobrad Januar')).toHaveCount(2);
  await undo.click();
  await expect(page.getByTestId('tx')).toHaveCount(TREE.length);
});

test('a category\'s screen gives its category to the first part; a level opens "Kategorie wählen" there', async ({ page }) => {
  await open(page);
  let screen = await category(page, 'Kino');
  await screen.getByTestId('stat-transfer').click();
  const form = newForm(page);
  await expect(part(form, 0).getByTestId('category-value')).toHaveText('Ausgaben › Freizeit › Kino');
  await expect(part(form, 1).getByTestId('category-value')).toHaveText('Kategorie wählen');
  await form.getByLabel('Datum').fill('20.01.2026');
  await form.getByTestId('split-amount-0').fill('-18');
  await choose(page, form, 1, 'Sport');
  await form.getByRole('button', { name: /^Speichern/ }).click();
  await expect(form).toBeHidden();
  await expect(screen.getByTestId('stat-tx')).toHaveCount(2);
  await expect(screen.getByTestId('stat-tx').filter({ hasText: 'Umbuchung' })).toContainText('−18,00 €');
  await screen.getByRole('button', { name: 'Zurück' }).click();

  screen = await category(page, 'Freizeit');
  await screen.getByTestId('stat-transfer').click();
  await expect(part(form, 0).getByTestId('category-value')).toHaveText('Kategorie wählen');
  await part(form, 0).getByTestId('category-field').click();
  // Its sub-categories are the boxes of the open level.
  await expect(box(page, 'Kino')).toBeVisible();
  await expect(box(page, 'Miete')).toHaveCount(0);
  // The back gesture (Escape) goes up a level at a time, as always, then closes "Kategorie wählen", not the form below.
  await page.keyboard.press('Escape');
  await expectLevel(picker(page), ['Ausgaben']);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(picker(page)).toBeHidden();
  await expect(form).toBeVisible();
  await part(form, 0).getByTestId('category-field').click();
  await box(page, 'Sport').click();
  await expect(part(form, 0).getByTestId('category-value')).toHaveText('Ausgaben › Freizeit › Sport');
});

test('a split 0 € one from before is an Umbuchung, its An before the Verwendungszweck; a part\'s category can be changed, not deleted', async ({ page }) => {
  const parts = [{ id: 's1', cents: 5000 }, { id: 's2', cents: -5000 }];
  await open(page, oldVirtual('0,00', 'Januar', '10.01.2026', {
    party: 'Muster Rad',
    income: true,
    lines: [{ type: 'split', tx: 'v_pc_2', parts }, { type: 'categorize', tx: 's1', category: 'Einnahmen › Gehalt', prev: null }, { type: 'categorize', tx: 's2', category: 'Ausgaben › Freizeit › Sport', prev: null }],
  }), TREE.length + 2);
  const sport = rowsOf(page, 'Muster Rad · Januar').filter({ hasText: 'Sport' });
  await expect(sport.locator('[data-col="party"]')).toHaveText('Umbuchung');
  await mark(sport.getByRole('button').first());
  await (await barAction(page, 'Kommentar')).click();
  const edit = page.getByRole('dialog', { name: /^Bearbeiten · 1/ });
  await expect(edit.getByRole('button', { name: /^Löschen/ })).toBeDisabled();
  await expect(edit.getByRole('contentinfo')).toContainText('Anteile einer Umbuchung brauchen eine Kategorie.');
  await edit.getByTestId('category-field').click();
  await expect(picker(page).getByLabel('Suche')).toBeVisible();
  await expect(picker(page).getByRole('button', { name: 'Ohne', exact: true })).toHaveCount(0);
  await picker(page).getByLabel('Suche').fill('Kino');
  await picker(page).getByLabel('Suche').press('Enter');
  await edit.getByRole('button', { name: /^Speichern/ }).click();
  await expect(edit).toBeHidden();
  await expect(rowsOf(page, 'Muster Rad').filter({ hasText: 'Kino' })).toHaveCount(1);
  const form = await editTransfer(page, rowsOf(page, 'Muster Rad').first());
  await expect(form.getByLabel('Verwendungszweck')).toHaveValue('Muster Rad · Januar');
});

// Vincent, 2026-12-26: a long An, Verwendungszweck, Kommentar or Nachverfolgen shows over several lines and scrolls when space runs out.
for (const name of ['An', 'Verwendungszweck', 'Kommentar', 'Nachverfolgen']) test(`a long text in ${name} wraps, the field grows up to a limit and then scrolls; it stays one line of text`, async ({ page }) => {
  await open(page, oldVirtual('-5,00', 'Bargeld Kiosk', '10.01.2026', { party: 'Laden' }), TREE.length + 1);
  await mark(rowsOf(page, 'Bargeld Kiosk').getByRole('button').first());
  await (await barAction(page, 'Bearbeiten')).click();
  const form = page.getByRole('dialog', { name: /^Bearbeiten · 1/ });
  const field = form.getByRole('textbox', { name });
  const size = () => field.evaluate((el) => ({ box: el.clientHeight, text: el.scrollHeight, height: el.getBoundingClientRect().height }));
  await field.fill('');
  const one = await size();
  expect(one.height).toBe((await form.getByLabel('Betrag in €').boundingBox())!.height);
  await field.fill('Bargeld Kiosk '.repeat(12).trim());
  const some = await size();
  expect(some.height).toBeGreaterThan(one.height);
  expect(some.text).toBeLessThanOrEqual(some.box);
  await field.fill('Bargeld Kiosk '.repeat(80).trim());
  const many = await size();
  expect(many.height).toBeLessThan(260);
  expect(many.text).toBeGreaterThan(many.box);

  if (name === 'An' || name === 'Verwendungszweck') {
    await field.fill('Bargeld');
    await field.press('Enter');
    await expect(field).toHaveValue('Bargeld'); // no line break
  }
  await field.fill('Bargeld\nKiosk');
  await expect(field).toHaveValue('Bargeld Kiosk');
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Datum').fill('10.01.2026');
  if (name === 'Kommentar' || name === 'Nachverfolgen') await form.getByRole('textbox', { name: 'Verwendungszweck' }).fill('Bargeld Kiosk');
  await field.press('Control+Enter');
  await expect(form).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: 'Bargeld Kiosk' })).toHaveCount(1);
});
