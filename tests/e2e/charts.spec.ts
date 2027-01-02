import { expect, test, type Page } from '@playwright/test';
import { choosePeriod, deviceLine, openWith } from './helpers';

/** "Diagramme" (Vincent, 2027-01-02): categories as lines, bars or sums over the Zeitraum. */
const line = (seq: number, o: Record<string, unknown>) => JSON.stringify({ v: 5, id: `handy:${seq}`, device: 'handy', seq, ts: '2026-01-01T10:00:00.000Z', action: `handy:${seq}`, ...o }) + '\n';
const CATS: [string, string][] = [
  ['Miete', 'Wohnen › Miete'],
  ['Strom', 'Wohnen › Strom'],
  ['Einkauf', 'Essen'],
  ['Dach', 'Wohnen › Dach 2026'],
  ['Gehalt', 'Gehalt'],
];
const LOG =
  deviceLine('handy', 'Handy') +
  CATS.map(([w, category], i) => line(i + 2, { type: 'rule', rule: `r_${i}`, when: `verwendungszweck contains "${w}"`, category, comment: '', pos: i })).join('') +
  line(7, { type: 'categoryVorgang', category: 'Wohnen › Dach 2026', state: 'open' });
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 30.06.2026";\n"Kontostand vom 30.06.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const row = (d: string, w: string, a: string) => `"${d}.26";"${d}.26";"Gebucht";"Kim Muster";"Muster GmbH";"${w} ${d}";"${a.startsWith('-') ? 'Ausgang' : 'Eingang'}";"DE00";"${a}";"";"";"${w}${d}"`;
const CSV = Buffer.from(
  HEAD +
    [
      row('30.06', 'Gehalt', '2000'),
      ...['06', '05', '04', '03', '02', '01'].flatMap((m) => [row(`03.${m}`, 'Miete', '-800'), row(`02.${m}`, 'Strom', `-${Number(m) * 10}`)]),
      row('02.03', 'Dach', '-1000'),
      row('02.02', 'Einkauf', '-55,50'),
    ].join('\n') +
    '\n',
);

async function open(page: Page): Promise<string[]> {
  const errors = await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(page.getByTestId('tx').first()).toBeVisible();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Diagramme' }).click();
  await choosePeriod(page, 'Alles');
  return errors;
}
/** Where the boxes are: below the chart, or on the screen "Kategorien wählen". */
async function categories(page: Page, work: () => Promise<void>): Promise<void> {
  const button = page.getByTestId('chart-categories');
  if (!(await button.isVisible())) return work();
  await button.click();
  await expect(page.getByRole('dialog', { name: 'Kategorien wählen' })).toBeVisible();
  await work();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
const box = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
const legend = (page: Page) => page.getByTestId('chart-legend').getByRole('listitem');
const color = (page: Page, name: string) => legend(page).filter({ hasText: name }).locator('.key').evaluate((e) => getComputedStyle(e).backgroundColor);

test('categories go in and out, each keeps its colour, and no Vorgang has a line', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByText('Keine Kategorie gewählt.')).toBeVisible();
  await categories(page, async () => {
    await box(page, 'Wohnen').check();
    await box(page, 'Essen').check();
    await page.getByRole('button', { name: 'Aufklappen: Wohnen' }).click();
    await expect(box(page, 'Wohnen › Miete')).toBeVisible();
    await expect(page.getByTestId('chart-category')).toHaveCount(5); // Essen, Gehalt, Wohnen, Miete, Strom
    await box(page, 'Wohnen › Strom').check();
  });
  await expect(page.getByTestId('chart-line')).toHaveCount(3);
  const strom = await color(page, 'Strom');
  const essen = await color(page, 'Essen');
  await categories(page, async () => {
    await box(page, 'Wohnen').uncheck();
    await box(page, 'Gehalt').check();
  });
  await expect(legend(page)).toHaveCount(3);
  // Another view and back: still there.
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Regeln' }).click();
  await nav.getByRole('button', { name: 'Diagramme' }).click();
  await expect(legend(page)).toHaveCount(3);
  expect(await color(page, 'Strom')).toBe(strom);
  expect(await color(page, 'Essen')).toBe(essen);
  expect(new Set([strom, essen, await color(page, 'Gehalt')]).size).toBe(3);
  expect(errors).toEqual([]);
});

test('Einteilung, Normal and Absolut, and the values of the pointed unit', async ({ page }) => {
  await open(page);
  await categories(page, () => box(page, 'Wohnen').check());
  const at = page.getByTestId('chart-at');
  await expect(at).toHaveText('Jun 2026');
  await expect(legend(page)).toContainText('860,00 €');
  await expect(legend(page)).not.toContainText('−');
  const chart = page.getByTestId('chart');
  const b = (await chart.boundingBox())!;
  // March: its Vorgang counts into Wohnen.
  const spot = { x: 70 + ((b.width - 82) * 2.5) / 6, y: b.height / 2 };
  if (test.info().project.name === 'phone') await chart.tap({ position: spot });
  else await chart.hover({ position: spot });
  await expect(at).toHaveText('Mär 2026');
  await expect(legend(page)).toContainText('1.830,00 €');
  await page.getByRole('radio', { name: 'Normal' }).click();
  await expect(legend(page)).toContainText('−1.830,00 €');
  await page.getByTestId('chart-step').selectOption('quarter');
  await expect(at).toHaveText('Q1 2026');
  await expect(legend(page)).toContainText('−3.460,00 €');
  await chart.press('ArrowRight');
  await expect(at).toHaveText('Q2 2026');
  await page.getByTestId('chart-step').selectOption('year');
  await expect(at).toHaveText(/^2026 · nur 0[12]\.0[13]\.2026 – 30\.06\.2026$/);
});

test('Form: bars count nothing twice, sums stand largest first, the form is remembered', async ({ page }) => {
  await open(page);
  await categories(page, async () => {
    await box(page, 'Wohnen').check();
    await page.getByRole('button', { name: 'Alle aufklappen' }).click();
    await box(page, 'Wohnen › Strom').check();
    await box(page, 'Gehalt').check();
  });
  const form = page.getByTestId('chart-form');
  await form.selectOption('bars');
  await expect(legend(page).filter({ hasText: '(Rest)' })).toContainText('800,00 €');
  await expect(legend(page).filter({ hasText: 'Strom' })).toContainText('60,00 €');
  await expect(page.getByTestId('chart-line').first().locator('rect')).toHaveCount(6);
  await form.selectOption('totals');
  await expect(page.getByTestId('chart-totals').getByRole('listitem')).toHaveText([/Wohnen\s*6\.010,00/, /Gehalt\s*2\.000,00/, /Strom\s*210,00/]);
  await expect(page.getByTestId('chart-step')).toBeDisabled();
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Regeln' }).click();
  await nav.getByRole('button', { name: 'Diagramme' }).click();
  await expect(page.getByTestId('chart-form')).toHaveValue('totals');
});

test('the Zeitraum is the one of Kategorien', async ({ page }) => {
  await open(page);
  await choosePeriod(page, 'Letzte', async (s) => {
    await s.getByTestId('last-n').fill('2');
    await s.getByTestId('last-unit').selectOption('month');
  });
  const dates = await page.getByTestId('period-dates').textContent();
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Kategorien' }).click();
  await expect(page.getByTestId('period-dates')).toHaveText(dates!);
  await page.getByTestId('real').click();
  await nav.getByRole('button', { name: 'Diagramme' }).click();
  await expect(page.getByTestId('real')).toHaveAttribute('aria-checked', 'true');
});

test('a renamed category keeps its line and colour', async ({ page }) => {
  await open(page);
  await categories(page, async () => {
    await box(page, 'Gehalt').check();
    await box(page, 'Essen').check();
  });
  const before = await color(page, 'Essen');
  const nav = page.getByRole('navigation', { name: 'Ansichten' });
  await nav.getByRole('button', { name: 'Kategorien' }).click();
  await page.getByTestId('stat-row').filter({ hasText: 'Essen' }).locator('button.open').click();
  await page.getByRole('dialog', { name: 'Essen' }).getByRole('button', { name: 'Name ändern' }).click();
  const dialog = page.getByRole('dialog', { name: 'Name ändern' });
  await dialog.getByRole('textbox').fill('Lebensmittel');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('dialog', { name: 'Lebensmittel' }).getByRole('button', { name: 'Zurück' }).click();
  await nav.getByRole('button', { name: 'Diagramme' }).click();
  await expect(legend(page)).toHaveCount(2);
  expect(await color(page, 'Lebensmittel')).toBe(before);
});

test('choosing and pointing move nothing on the PC', async ({ page }) => {
  test.skip(test.info().project.name !== 'laptop');
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await box(page, 'Gehalt').check();
  const places = () => page.evaluate(() => ['.chart', '.legend', '.tree'].map((s) => JSON.stringify(document.querySelector(s)!.getBoundingClientRect())));
  const before = await places();
  await page.getByRole('button', { name: 'Alle aufklappen' }).click();
  for (const name of ['Essen', 'Wohnen', 'Wohnen › Miete', 'Wohnen › Strom']) await box(page, name).check();
  const lefts = () => legend(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  const at = await lefts();
  await page.getByTestId('chart').hover({ position: { x: 120, y: 60 } });
  expect(await places()).toEqual(before);
  expect(await lefts()).toEqual(at);
  // Another form: the chart's box may hold something else, the tree stays.
  for (const form of ['bars', 'totals']) {
    await page.getByTestId('chart-form').selectOption(form);
    expect((await page.evaluate(() => JSON.stringify(document.querySelector('.tree')!.getBoundingClientRect())))).toBe(before[2]);
  }
});

test('a Zeitraum without bookings says so, and another one shows the chart', async ({ page }) => {
  // Only one day of bookings: the last complete month has none.
  await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  const one = Buffer.from(HEAD + row('15.03', 'Miete', '-800') + '\n');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: one });
  await expect(page.getByTestId('tx')).toHaveCount(1);
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Diagramme' }).click();
  await choosePeriod(page, 'Letzte', async (s) => {
    await s.getByTestId('last-unit').selectOption('month');
    await s.getByTestId('last-end').selectOption('month');
  });
  await expect(page.getByText('Keine Umsätze in diesem Zeitraum.')).toBeVisible();
  await choosePeriod(page, 'Alles');
  await expect(page.getByTestId('chart')).toBeVisible();
});
