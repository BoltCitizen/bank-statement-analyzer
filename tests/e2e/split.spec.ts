import { expect, test, type Locator, type Page } from '@playwright/test';
import { deviceLine, mark, openWith } from './helpers';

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
