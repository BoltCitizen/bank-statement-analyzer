import { expect, test, type Locator, type Page } from '@playwright/test';
import { barAction, deviceLine, mark, openWith } from './helpers';

// "Aufteilen" (Vincent, 2026-12-20): a transaction split into parts that each list as a transaction of their own, on
// their own categories; no rule decides a part; a virtual one with 0 € splits the same way.
function files(): Record<string, string> {
  const rule = JSON.stringify({ type: 'rule', rule: 'r0', when: 'verwendungszweck contains "Miete"', category: 'Ausgaben › Wohnen', comment: '', pos: 0, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', v: 5 });
  return { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule + '\n' };
}
function csv(): Buffer {
  const head =
    '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.01.2026";\n"Kontostand vom 31.01.2026:";"9.999,99 €"\n""\n' +
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
  return Buffer.from(head + '"05.01.26";"05.01.26";"Gebucht";"Kim Muster";"Muster Wohnbau";"Miete Januar";"Ausgang";"DE0001";"-100,00";"";"";"KR1"\n' + '"06.01.26";"06.01.26";"Gebucht";"Kim Muster";"Muster Wohnbau";"Miete Garage";"Ausgang";"DE0001";"-40,00";"";"";"KR2"\n');
}
async function open(page: Page) {
  await openWith(page, files(), 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: csv() });
  await expect(page.getByTestId('tx')).toHaveCount(2);
}
const row = (page: Page, text: string): Locator => page.getByTestId('tx').filter({ hasText: text });
/** The bar's "Aufteilen" ("Aufteilen (X)" on the PC), directly or under "Mehr". */
async function split(page: Page): Promise<Locator> {
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  const direct = bar.getByRole('button', { name: /^Aufteilen/ });
  if (!(await direct.count())) {
    await bar.getByRole('button', { name: 'Mehr' }).click();
    await page.getByRole('menu', { name: 'Weitere Aktionen' }).getByRole('menuitem', { name: /^Aufteilen/ }).click();
  } else await direct.click();
  return page.getByRole('dialog', { name: /^Aufteil/ });
}

test('a split booking lists as its parts, no rule decides them, the split can be changed and ended', async ({ page }) => {
  await open(page);
  await expect(row(page, '100,00')).toContainText('Wohnen');
  await mark(row(page, '100,00').getByRole('button').first());
  let d = await split(page);
  await expect(d.getByRole('heading', { name: 'Aufteilen' })).toBeVisible();
  // The last row holds the rest; a Betrag without a sign takes the booking's; % follows.
  await expect(d.getByTestId('split-amount-1')).toHaveValue('−100,00');
  await d.getByTestId('split-amount-0').fill('30');
  await expect(d.getByTestId('split-pct-0')).toHaveValue('30');
  await expect(d.getByTestId('split-amount-1')).toHaveValue('−70,00');
  await expect(d.getByTestId('split-pct-1')).toHaveValue('70');
  // % sets the Betrag; a typed "+" wins (a part may have the other sign).
  await d.getByTestId('split-pct-0').fill('25');
  await expect(d.getByTestId('split-amount-0')).toHaveValue('−25,00');
  await d.getByTestId('split-add').click();
  await d.getByTestId('split-amount-1').fill('+10');
  await expect(d.getByTestId('split-amount-2')).toHaveValue('−85,00');
  await d.getByTestId('split-part').nth(2).getByRole('textbox', { name: 'Kommentar' }).fill('Rest');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(d).toBeHidden();
  await expect(page.getByTestId('tx')).toHaveCount(4);
  // Each part is a transaction of its own; the rule that decided the booking decides none of them.
  for (const amount of ['−25,00', '+10,00', '−85,00']) await expect(row(page, amount.replace('+', ''))).not.toContainText('Wohnen');
  await expect(row(page, '40,00')).toContainText('Wohnen');
  await expect(row(page, '85,00')).toContainText('Rest');

  // A marked part opens the split of its booking: the sum must match, else "Speichern" is greyed and the sum red.
  await mark(row(page, '85,00').getByRole('button').first());
  d = await split(page);
  await expect(d.getByRole('heading', { name: 'Aufteilung bearbeiten' })).toBeVisible();
  await expect(d.getByTestId('split-part')).toHaveCount(3);
  await d.getByTestId('split-amount-2').fill('80');
  await expect(d.getByTestId('split-status')).toHaveText('Summe −95,00 € statt −100,00 €.');
  await expect(d.getByRole('button', { name: /^Speichern/ })).toBeDisabled();
  // "+ Anteil" after a row typed by hand: a new last row holds the rest.
  await d.getByTestId('split-add').click();
  await expect(d.getByTestId('split-amount-3')).toHaveValue('−5,00');
  await expect(d.getByRole('button', { name: /^Speichern/ })).toBeEnabled();
  // Emptying the last row's field makes it hold the rest again: empty and grey while focused, then a real value.
  await d.getByTestId('split-amount-3').fill('-3');
  await expect(d.getByRole('button', { name: /^Speichern/ })).toBeDisabled();
  await d.getByTestId('split-amount-3').fill('');
  await expect(d.getByTestId('split-amount-3')).toHaveValue('');
  await expect(d.getByTestId('split-amount-3')).toHaveAttribute('placeholder', '−5,00');
  await expect(d.getByTestId('split-pct-3')).toHaveValue('5');
  await expect(d.getByRole('button', { name: /^Speichern/ })).toBeEnabled();
  await d.getByTestId('split-pct-3').focus();
  await expect(d.getByTestId('split-amount-3')).toHaveValue('−5,00');
  await d.getByTestId('split-pct-3').fill('');
  await expect(d.getByTestId('split-pct-3')).toHaveAttribute('placeholder', '5');
  await expect(d.getByTestId('split-amount-3')).toHaveValue('−5,00');
  // A row that isn't the last one stays empty: its Betrag is missing.
  await d.getByTestId('split-amount-2').fill('');
  await expect(d.getByTestId('split-status')).toHaveText('Anteil 3: Betrag fehlt oder ist keine Zahl.');
  await d.getByTestId('split-amount-2').fill('80');
  await expect(d.getByRole('button', { name: /^Speichern/ })).toBeEnabled();
  // "Löschen" ends the split: the booking is one again, with its rule.
  await d.getByRole('button', { name: /^Löschen/ }).click();
  await expect(page.getByTestId('tx')).toHaveCount(2);
  await expect(row(page, '100,00')).toContainText('Wohnen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('tx')).toHaveCount(4);
});

test('a virtual one with 0 € splits into a plus and a minus part', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByLabel('Betrag in €').fill('0');
  await form.getByLabel('Verwendungszweck').fill('Umbuchung');
  await form.getByLabel('Datum').fill('10.01.2026');
  await form.getByRole('button', { name: /^Speichern/ }).click();
  await expect(form).toBeHidden();
  await mark(row(page, 'Umbuchung').getByRole('button').first());
  const d = await split(page);
  await expect(d.getByTestId('split-pct-0')).toBeDisabled(); // no % of 0 €
  await d.getByTestId('split-amount-0').fill('50');
  await expect(d.getByTestId('split-amount-1')).toHaveValue('−50,00');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(row(page, 'Umbuchung')).toHaveCount(2);
  await expect(row(page, 'Umbuchung').filter({ hasText: '50,00' })).toHaveCount(2);
});

test('a split virtual one keeps its own fields in "Aufteilung bearbeiten"; a new Betrag moves the rest', async ({ page }) => {
  // Vincent, 2026-12-20: "Nachdem eine Virtuelle TA aufgeteilt wurde, kann ich die original virtuelle nicht mehr
  // bearbeiten" and "ein Anteil verhält sich normalerweise wie eine normale TA, d.h. auch das Bearbeiten Feld".
  await open(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByLabel('Betrag in €').fill('100');
  await form.getByLabel('Verwendungszweck').fill('Bargeld Kiosk');
  await form.getByLabel('Datum').fill('10.01.2026');
  await form.getByRole('button', { name: /^Speichern/ }).click();
  await expect(form).toBeHidden();
  await mark(row(page, 'Bargeld Kiosk').getByRole('button').first());
  let d = await split(page);
  await d.getByTestId('split-amount-0').fill('30');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(row(page, 'Bargeld Kiosk')).toHaveCount(2);

  // A part's "Bearbeiten" is a normal transaction's: no fields of the virtual one.
  const part = row(page, 'Bargeld Kiosk').filter({ hasText: '30,00' });
  await mark(part.getByRole('button').first());
  await (await barAction(page, 'Kommentar')).click();
  const edit = page.getByRole('dialog', { name: /^Bearbeiten · 1/ });
  await expect(edit.getByTestId('category-field')).toBeVisible();
  await expect(edit.getByTestId('virtual-amount')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(edit).toBeHidden();

  if (!(await page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).isVisible())) await mark(part.getByRole('button').first());
  d = await split(page);
  await expect(d.locator('#split-title')).toHaveText('Aufteilung bearbeiten');
  await expect(d.getByTestId('virtual-amount')).toHaveValue('100,00');
  await expect(d.getByLabel('Datum')).toHaveValue('10.01.2026');
  await d.getByTestId('virtual-amount').fill('120');
  await d.getByLabel('Verwendungszweck').fill('Bargeld Bahnhof');
  await expect(d.getByTestId('split-amount-1')).toHaveValue('−90,00');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(d).toBeHidden();
  await expect(row(page, 'Bargeld Kiosk')).toHaveCount(0);
  await expect(row(page, 'Bargeld Bahnhof')).toHaveCount(2);
  await expect(row(page, 'Bargeld Bahnhof').filter({ hasText: '90,00' })).toHaveCount(1);
  await expect(row(page, 'Bargeld Bahnhof').filter({ hasText: '30,00' })).toHaveCount(1);
  // One step: "Rückgängig" brings back both, the old fields and the old split.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(row(page, 'Bargeld Kiosk').filter({ hasText: '70,00' })).toHaveCount(1);
});

test('a 0 € virtual one keeps "Einnahme", also once split', async ({ page }) => {
  // Vincent, 2026-12-20: "Ein virtuelle TA mit Wert 0, eingespeichert als Einnahme, dann aufgeteilt. Wird immer
  // automatisch wieder eine Ausgabe."
  await open(page);
  await page.getByRole('button', { name: 'Virtuell', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Neuer virtueller Umsatz' });
  await form.getByRole('radio', { name: 'Einnahme' }).click();
  await form.getByLabel('Betrag in €').fill('0');
  await form.getByLabel('Verwendungszweck').fill('Umbuchung');
  await form.getByLabel('Datum').fill('10.01.2026');
  await form.getByRole('button', { name: /^Speichern/ }).click();
  await expect(form).toBeHidden();
  const lines = await page.evaluate(() => (window as unknown as { __BSA_STORE__: { files: Map<string, string> } }).__BSA_STORE__.files.get('log/handy.jsonl')!);
  expect(lines.trim().split('\n').map((l) => JSON.parse(l)).find((o) => o.type === 'virtual')).toMatchObject({ income: true });

  await mark(row(page, 'Umbuchung').getByRole('button').first());
  let d = await split(page);
  await expect(d.getByRole('radio', { name: 'Einnahme' })).toHaveAttribute('aria-checked', 'true');
  await d.getByTestId('split-amount-0').fill('50');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(d).toBeHidden();
  await expect(row(page, 'Umbuchung')).toHaveCount(2);

  await mark(row(page, 'Umbuchung').first().getByRole('button').first());
  d = await split(page);
  await expect(d.locator('#split-title')).toHaveText('Aufteilung bearbeiten');
  await expect(d.getByRole('radio', { name: 'Einnahme' })).toHaveAttribute('aria-checked', 'true');
  // Changing only the text keeps the Richtung.
  await d.getByLabel('Verwendungszweck').fill('Umbuchung Sparen');
  await d.getByRole('button', { name: /^Speichern/ }).click();
  await expect(d).toBeHidden();
  await mark(row(page, 'Umbuchung Sparen').first().getByRole('button').first());
  d = await split(page);
  await expect(d.getByRole('radio', { name: 'Einnahme' })).toHaveAttribute('aria-checked', 'true');
});
