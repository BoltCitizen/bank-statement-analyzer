import { expect, test, type Page } from '@playwright/test';
import { barAction, categoryDialog, choosePeriod, columnFilter, deviceLine, longPress, openWith, picker } from './helpers';

/**
 * Vincent, 2026-12-12: of a Vorgang with three bills and two refunds, the two refunds, both "Geprüft", were missing from
 * its screen; they lay after the Zeitraum's end. A category's screen now lists all its bookings, with "Alle" and the
 * Zeitraum side by side on top; "Nur Vorgänge" shows whole Vorgänge; the tree keeps the Zeitraum.
 */
const head =
  '"Girokonto";"DE00 0000"\n"Zeitraum:";"01.11.2026 – 08.12.2026";\n"Kontostand vom 08.12.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const line = (d: string, who: string, what: string, type: string, amount: string, ref: string) =>
  `"${d}";"${d}";"Gebucht";"Kim Muster";"${who}";"${what}";"${type}";"DE00 0000";"${amount}";"";"";"${ref}"`;
const CSV = Buffer.from(
  head +
    [
      line('03.11.26', 'Praxis Muster', 'Rechnung 1', 'Ausgang', '-100', 'R1'),
      line('05.11.26', 'Labor Muster', 'Rechnung 2', 'Ausgang', '-50', 'R2'),
      line('07.11.26', 'Apotheke Muster', 'Rechnung 3', 'Ausgang', '-30', 'R3'),
      line('02.12.26', 'Kasse Muster', 'Erstattung 1', 'Eingang', '80', 'E1'),
      line('08.12.26', 'Kasse Muster', 'Erstattung 2', 'Eingang', '40', 'E2'),
    ].join('\n') +
    '\n',
);

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  const tx = page.getByTestId('tx');
  await expect(tx).toHaveCount(5);
  // All five into a new Vorgang, by hand; the two refunds checked.
  await longPress(page, tx.first().getByRole('button'));
  await longPress(page, tx.last().getByRole('button'));
  await (await barAction(page, 'Manuell')).click();
  await picker(page).getByLabel('Suche').fill('Ausgaben > Gesundheit > Einreichung 1');
  await picker(page).getByRole('button', { name: 'Neuer Vorgang' }).click();
  await categoryDialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(tx.filter({ hasText: 'Einreichung 1' })).toHaveCount(5);
  for (const name of ['Erstattung 1', 'Erstattung 2']) await tx.filter({ hasText: name }).getByTestId('check').click();
  await expect(tx.getByRole('checkbox', { checked: true })).toHaveCount(2);
  // Auswertung for November only: the refunds lie after it.
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Auswertung' }).click();
  await choosePeriod(page, 'Von–Bis', async (screen) => {
    for (const [name, value] of [['Von', '01.11.2026'], ['Bis', '30.11.2026']] as const) {
      const field = screen.getByRole('textbox', { name });
      await field.fill(value);
      await field.blur();
    }
  });
  await expect(page.getByTestId('period-dates')).toHaveText('03.11.2026 – 30.11.2026'); // Von starts at the first booking
  const rows = page.getByTestId('stat-row');
  for (const name of ['Ausgaben', 'Gesundheit']) {
    const show = rows.filter({ hasText: name }).first().getByRole('button', { name: `Aufklappen: ${name}` });
    if (await show.isVisible()) await show.click();
  }
  return rows;
}

test('a category\'s screen lists all its bookings; the box shows "Alle" and the Zeitraum side by side', async ({ page }) => {
  const rows = await start(page);
  // The tree keeps the Zeitraum: only the November bills.
  const vorgang = rows.filter({ hasText: 'Einreichung 1' });
  await expect(vorgang.getByTestId('stat-value')).toHaveText('−180,00 €');
  await vorgang.getByRole('button', { name: /Einreichung 1/ }).click();
  const screen = page.getByRole('dialog', { name: 'Einreichung 1' });
  // All five, the checked refunds too.
  await expect(screen.getByTestId('stat-tx')).toHaveCount(5);
  await expect(screen.getByTestId('stat-tx').filter({ hasText: 'Erstattung' })).toHaveCount(2);
  await expect(screen.getByTestId('stat-tx').getByRole('checkbox', { checked: true })).toHaveCount(2);
  // Left all, right the Zeitraum (Vincent, 2026-12-12), heads "Alle" and "Zeitraum".
  const figures = screen.getByTestId('stat-figures');
  await expect(figures.getByRole('columnheader')).toHaveText(['Alle', 'Zeitraum']);
  await expect(figures.getByRole('rowheader')).toHaveText(['Von', 'Bis', 'Umsätze', 'Summe']);
  await expect(screen.getByTestId('stat-from')).toHaveText('03.11.2026');
  await expect(screen.getByTestId('stat-to')).toHaveText('08.12.2026');
  await expect(screen.getByTestId('stat-count')).toHaveText('5');
  await expect(screen.getByTestId('stat-sum')).toHaveText('−60,00 €');
  await expect(screen.getByTestId('stat-from-period')).toHaveText('03.11.2026');
  await expect(screen.getByTestId('stat-to-period')).toHaveText('30.11.2026');
  await expect(screen.getByTestId('stat-count-period')).toHaveText('3');
  await expect(screen.getByTestId('stat-sum-period')).toHaveText('−180,00 €');
  // Each value stands under its head.
  for (const [head, cells] of [['Alle', ['stat-from', 'stat-sum']], ['Zeitraum', ['stat-from-period', 'stat-sum-period']]] as const) {
    const h = (await figures.getByRole('columnheader', { name: head }).boundingBox())!;
    for (const c of cells) {
      const b = (await screen.getByTestId(c).boundingBox())!;
      expect(Math.abs(b.x + b.width - (h.x + h.width))).toBeLessThan(2);
    }
  }
  await screen.getByRole('button', { name: 'Zurück' }).click();
  await expect(screen).toHaveCount(0);

  // Every category, not only a Vorgang (his choice A): its Oberkategorie too.
  await rows.filter({ hasText: 'Gesundheit' }).first().getByRole('button', { name: /^\s*Gesundheit/ }).click();
  const above = page.getByRole('dialog', { name: 'Gesundheit' });
  await expect(above.getByTestId('stat-tx')).toHaveCount(5);
  await expect(above.getByTestId('stat-count')).toHaveText('5');
  await expect(above.getByTestId('stat-count-period')).toHaveText('3');
  await above.getByRole('button', { name: 'Zurück' }).click();

  // With "Alles" both would be the same: only "Alle".
  await choosePeriod(page, 'Alles');
  await rows.filter({ hasText: 'Einreichung 1' }).getByRole('button', { name: /Einreichung 1/ }).click();
  await expect(screen.getByTestId('stat-figures').getByRole('columnheader')).toHaveText(['Alle']);
  await expect(screen.getByTestId('stat-sum-period')).toHaveCount(0);
  await expect(screen.getByTestId('stat-sum')).toHaveText('−60,00 €');
});

test('"Nur Vorgänge" shows whole Vorgänge: their sum and last booking, whatever the Zeitraum', async ({ page }) => {
  const rows = await start(page);
  await page.getByTestId('stats-only-vorgaenge').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByTestId('stat-value')).toHaveText('−60,00 €');
  await expect(rows.first().getByTestId('stat-last')).toHaveText('Letzte Buchung 08.12.2026');
  await rows.first().getByRole('button', { name: /Einreichung 1/ }).click();
  await expect(page.getByRole('dialog', { name: 'Einreichung 1' }).getByTestId('stat-tx')).toHaveCount(5);
});

test('on a wide window the box stands left and the bookings beside it (Vincent, 2026-12-20)', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the phone stacks them');
  const rows = await start(page);
  await rows.filter({ hasText: 'Einreichung 1' }).getByRole('button', { name: /Einreichung 1/ }).click();
  const screen = page.getByRole('dialog', { name: 'Einreichung 1' });
  const box = (await screen.getByTestId('stat-figures').boundingBox())!;
  const list = (await screen.getByTestId('stat-tx-list').boundingBox())!;
  // Side by side: the list starts right of the box and at its height, and reaches the footer.
  expect(list.x).toBeGreaterThan(box.x + box.width);
  expect(list.y).toBeLessThan(box.y + box.height);
  const footer = (await screen.getByTestId('statcat-status').boundingBox())!;
  expect(list.y + list.height).toBeGreaterThan(footer.y - 40);
  await expect(screen.getByTestId('split')).toBeVisible();
});

test('"Exportieren" saves the bookings as the list shows them: all, then filtered, searched and sorted (Vincent, 2026-12-27)', async ({ page }, info) => {
  const rows = await start(page);
  await rows.filter({ hasText: 'Einreichung 1' }).getByRole('button', { name: /Einreichung 1/ }).click();
  const screen = page.getByRole('dialog', { name: 'Einreichung 1' });
  const download = async (i: number) => {
    // By position: for 2 s the button shows a check instead of its name.
    const [file] = await Promise.all([page.waitForEvent('download'), screen.locator('.export').getByRole('button').nth(i).click()]);
    const data = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c));
    if (process.env.EXPORT_DIR) await file.saveAs(`${process.env.EXPORT_DIR}/${info.project.name}-${file.suggestedFilename()}`);
    return { name: file.suggestedFilename(), lines: data.toString('utf8').replace(/^\uFEFF/, '').split('\r\n').filter(Boolean) };
  };
  // All five, though the Zeitraum holds three; newest first, as listed.
  let { name, lines } = await download(0);
  expect(name).toBe('Umsätze Ausgaben Gesundheit Einreichung 1.csv');
  expect(lines.slice(0, 3)).toEqual(['Kategorie;Ausgaben › Gesundheit › Einreichung 1', 'Umsätze;5', 'Summe;-60,00']);
  expect(lines[3]).toMatch(/^Geprüft;Datum;Name;Verwendungszweck;Betrag;Kategorie;/);
  const purposes = () => lines.slice(lines.findIndex((l) => l.startsWith('Geprüft;')) + 1).map((l) => l.split(';')[3]);
  expect(purposes()).toEqual(['Erstattung 2', 'Erstattung 1', 'Rechnung 3', 'Rechnung 2', 'Rechnung 1']);
  expect(lines[4]).toMatch(/^Ja;08\.12\.2026;Kim Muster;Erstattung 2;40,00;Ausgaben › Gesundheit › Einreichung 1/);

  // Searched, and filtered by the amount: only what is left, and the file says so.
  await screen.getByTestId('list-search').fill('rechnung');
  const filter = await columnFilter(page, screen, 'amount', 'Betrag');
  await filter.getByLabel('Bis').fill('-40');
  await page.keyboard.press('Enter');
  await expect(screen.getByTestId('stat-tx')).toHaveCount(2);
  ({ lines } = await download(0));
  expect(lines.slice(0, 5)).toEqual(['Kategorie;Ausgaben › Gesundheit › Einreichung 1', 'Filter;Betrag: bis −40,00\u00a0€', 'Suche;rechnung', 'Umsätze;2', 'Summe;-150,00']);
  expect(purposes()).toEqual(['Rechnung 2', 'Rechnung 1']);

  // Sorted the other way: the file follows (the PC's click on the head).
  if (info.project.name === 'laptop') {
    await screen.getByTestId('th-date').getByRole('button').click();
    await expect(screen.getByTestId('stat-tx').first()).toContainText('Rechnung 1');
    ({ lines } = await download(0));
    expect(purposes()).toEqual(['Rechnung 1', 'Rechnung 2']);
  }
  expect((await download(1)).name).toMatch(/\.ods$/);
  expect((await download(2)).name).toMatch(/\.xlsx$/);

  // Nothing left: nothing to export.
  await screen.getByTestId('list-search').fill('gibtesnicht');
  await expect(screen.locator('.export').getByRole('button').nth(1)).toBeDisabled();
});
