import { expect, test, type Page } from '@playwright/test';
import { barAction, choosePeriod, deviceLine, expectLevel, openWith, picker, storeFiles } from './helpers';

// "+ Virtuell" on a category's screen and the field "Kategorie" in the form (Vincent, 2026-12-11: "Im View einer
// Kategorie will ich virtuelle Transaktionen hinzufügen können"; the field changeable, also on Start and when changing
// one; the date not filled in).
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
async function open(page: Page) {
  await openWith(page, files(), 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: csv() });
  await expect(page.getByTestId('tx')).toHaveCount(TREE.length);
}
/** A category's screen, opened from Auswertung's tree (the whole period, all levels open). */
async function category(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Alles');
  const all = page.getByRole('button', { name: 'Alle aufklappen' });
  if (await all.isEnabled()) await all.click();
  await page.getByTestId('stat-row').locator('button.open', { hasText: name }).click();
  return page.getByRole('dialog').filter({ has: page.locator('#statcat-title', { hasText: name }) });
}
/** A box of the open level in "Kategorie wählen" (its number before the name while there are numbers). */
const box = (page: Page, name: string) => picker(page).getByRole('group', { name: 'Ebene' }).getByRole('button', { name: new RegExp(`^([\\d.]+ )?${name}$`) });
const lines = async (page: Page) => (await storeFiles(page))['log/handy.jsonl']!.trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);

test('"+ Virtuell" on a category\'s screen: the field holds that category, the date is empty; saved as one step with its manual category', async ({ page }) => {
  await open(page);
  const screen = await category(page, 'Kino');
  await expect(screen.getByTestId('stat-tx')).toHaveCount(1);
  await screen.getByTestId('stat-virtual').click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await expect(form.getByTestId('category-value')).toHaveText('Ausgaben › Freizeit › Kino');
  await expect(form.getByLabel('Datum')).toHaveValue(''); // not filled in (Vincent, 2026-12-11)
  await form.getByLabel('Betrag in €').fill('18');
  await form.getByLabel('An').fill('Kino am Markt');
  await expect(form.getByRole('status')).toHaveText('Datum fehlt.');
  await expect(form.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await form.getByLabel('Datum').fill('20.01.2026');
  const before = (await lines(page)).length;
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  await expect(screen.getByTestId('stat-tx')).toHaveCount(2);
  await expect(screen.getByTestId('stat-tx').filter({ hasText: 'Kino am Markt' })).toContainText('−18,00 €');
  // The transaction and its manual category in one step (one action): "Rückgängig" takes both back.
  const added = (await lines(page)).slice(before);
  const virtual = added.find((l) => l.type === 'virtual')!;
  const categorize = added.find((l) => l.type === 'categorize')!;
  expect(categorize).toMatchObject({ tx: virtual.vid, category: 'Ausgaben › Freizeit › Kino', action: virtual.action });
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Umsätze' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(TREE.length);
});

test('on an Oberkategorie the field starts empty and "Kategorie wählen" opens at its level; back returns to the form', async ({ page }) => {
  await open(page);
  const screen = await category(page, 'Freizeit');
  await screen.getByTestId('stat-virtual').click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await expect(form.getByTestId('category-value')).toHaveText('Kategorie wählen');
  await form.getByTestId('category-field').click();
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
  await form.getByTestId('category-field').click();
  await box(page, 'Sport').click();
  await expect(picker(page)).toBeHidden();
  await expect(form.getByTestId('category-value')).toHaveText('Ausgaben › Freizeit › Sport');
});

test('Start: the field "Kategorie" sets the manual category; "Ändern" shows it, "Ohne" takes it away', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await expect(form.getByTestId('category-value')).toHaveText('Kategorie wählen');
  await expect(form.getByLabel('Datum')).toHaveValue('');
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Datum').fill('10.01.2026');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByTestId('category-field').click();
  await picker(page).getByLabel('Suche').fill('Kino');
  await picker(page).getByLabel('Suche').press('Enter');
  await expect(form.getByTestId('category-value')).toHaveText('Ausgaben › Freizeit › Kino');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toBeHidden();
  const row = page.getByTestId('tx').filter({ hasText: 'Bargeld Kiosk' });
  await expect(row.locator('[data-col="category"]')).toContainText('Kino');

  await row.getByRole('button').first().click();
  await (await barAction(page, 'Kommentar')).click();
  const edit = page.getByRole('dialog', { name: /^Bearbeiten · 1/ });
  await expect(edit.getByTestId('category-value')).toHaveText('Ausgaben › Freizeit › Kino');
  await expect(edit.getByLabel('Datum')).toHaveValue('10.01.2026');
  await edit.getByTestId('category-field').click();
  await picker(page).getByRole('button', { name: 'Ohne', exact: true }).click();
  await expect(edit.getByTestId('category-value')).toHaveText('Ohne');
  const before = (await lines(page)).length;
  await edit.getByRole('button', { name: 'Speichern' }).click();
  await expect(edit).toBeHidden();
  // Only the category changed: one categorize line, no new virtual line.
  const added = (await lines(page)).slice(before).filter((l) => l.type === 'virtual' || l.type === 'categorize');
  expect(added).toEqual([expect.objectContaining({ type: 'categorize', category: null })]);
  await expect(row.locator('[data-col="category"]')).not.toContainText('Kino'); // no rule decides it
});

// Vincent, 2026-12-26: a long An, Verwendungszweck, Kommentar or Nachverfolgen shows over several lines and scrolls when space runs out.
for (const name of ['An', 'Verwendungszweck', 'Kommentar', 'Nachverfolgen']) test(`a long text in ${name} wraps, the field grows up to a limit and then scrolls; it stays one line of text`, async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  const field = form.getByRole('textbox', { name });
  const size = () => field.evaluate((el) => ({ box: el.clientHeight, text: el.scrollHeight, height: el.getBoundingClientRect().height }));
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

  await field.fill('Bargeld');
  await field.press('Enter');
  await expect(field).toHaveValue('Bargeld'); // no line break; nothing to save yet
  await field.fill('Bargeld\nKiosk');
  await expect(field).toHaveValue('Bargeld Kiosk');
  await form.getByLabel('Betrag in €').fill('5');
  await form.getByLabel('Datum').fill('10.01.2026');
  if (name === 'Kommentar' || name === 'Nachverfolgen') await form.getByRole('textbox', { name: 'Verwendungszweck' }).fill('Bargeld Kiosk');
  await field.press('Control+Enter');
  await expect(form).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: 'Bargeld Kiosk' })).toHaveCount(1);
});
