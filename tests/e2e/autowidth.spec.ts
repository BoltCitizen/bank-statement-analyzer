import { expect, test, type Page } from '@playwright/test';
import { deviceLine, openWith, storeFiles } from './helpers';

/*
 * "Breiten automatisch für geringste Höhe" in "Tabelle" (Vincent, 2026-12-28): every transaction list sets its
 * widths so that its rows together are the least high; switched off, the widths from before hold again.
 */
const NAMES = ['Frischmarkt Heide', 'Stadtwerke Musterstadt Energie und Wasser GmbH', 'Kim Muster', 'Muster Versicherung AG'];
const TEXTS = ['Einkauf', 'Abschlag Strom und Gas Vertragskonto 000111222 Monat Maerz, vielen Dank fuer Ihr Vertrauen', 'Miete', 'Beitrag Haftpflicht Vertrag 0000-1111-2222 fuer das ganze Jahr im Voraus laut Rechnung vom Januar', 'Rueckzahlung Kino und Essen'];
const CATS = ['Ausgaben › Lebensmittel', 'Ausgaben › Wohnen › Energie', 'Ausgaben › Versicherungen'];
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const CSV = Buffer.from(
  HEAD + Array.from({ length: 24 }, (_, i) => `"${String(i + 1).padStart(2, '0')}.03.26";"${String(i + 1).padStart(2, '0')}.03.26";"Gebucht";"Kim Muster";"${NAMES[i % 4]}";"${TEXTS[i % 5]}";"Ausgang";"DE00000000000000000${i}";"-${i + 10},00";"";"";"K${i}"`).join('\n') + '\n',
);
const line = (seq: number, o: object) => JSON.stringify({ v: 5, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:0${seq}.000Z`, action: `handy:${seq}`, ...o }) + '\n';
const LOG = deviceLine('handy', 'Handy') + [['verwendungszweck contains "Einkauf"', CATS[0]], ['verwendungszweck contains "Strom"', CATS[1]], ['verwendungszweck contains "Haftpflicht"', CATS[2]]].map(([when, category], i) => line(i + 2, { type: 'rule', rule: `r_${i}`, when, category, comment: '', order: i })).join('');

const rowsHeight = (page: Page) => page.getByTestId('tx').evaluateAll((els) => els.reduce((s, el) => s + el.querySelector('.tx')!.getBoundingClientRect().height, 0));
const widths = (page: Page) => page.getByTestId('tx-list').locator('.th').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
const over = (page: Page) => page.getByTestId('tx-list').locator('.scroll').evaluate((el) => el.scrollWidth - el.clientWidth);
/** Cells whose text doesn't show whole. */
const cut = (page: Page) =>
  page.getByTestId('tx').locator('.tx [data-col]').evaluateAll((cells) =>
    cells.filter((td) => {
      const range = document.createRange();
      range.selectNodeContents(td);
      const [text, box] = [range.getBoundingClientRect(), td.getBoundingClientRect()];
      return !!td.textContent?.trim() && (text.right > box.right + 1 || text.bottom > box.bottom + 1);
    }).length,
  );

async function toggle(page: Page, on: boolean) {
  await page.getByTestId('tx-list').getByRole('button', { name: 'Tabelle' }).click();
  const table = page.getByRole('dialog', { name: 'Tabelle' });
  const sw = table.getByRole('switch', { name: 'Breiten automatisch für geringste Höhe' });
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(on));
  for (const name of ['An Bildschirm anpassen', 'Spaltenbreiten zurücksetzen']) if (on) await expect(table.getByRole('button', { name })).toBeDisabled();
  await table.getByRole('button', { name: 'Schließen' }).click();
}
async function open(page: Page) {
  const errors = await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(page.getByTestId('tx')).toHaveCount(24);
  return errors;
}

test('switched on, the rows get lower and nothing is cut off; switched off, the widths from before hold again', async ({ page }, info) => {
  const errors = await open(page);
  const phone = info.project.name === 'phone';
  const before = { widths: await widths(page), height: await rowsHeight(page), over: await over(page) };
  await toggle(page, true);
  await expect.poll(() => rowsHeight(page)).toBeLessThan(before.height);
  expect(await cut(page)).toBe(0);
  // Dates and amounts stay on one line.
  for (const key of ['date', 'amount']) {
    const lines = await page.getByTestId('tx').locator(`.tx [data-col="${key}"]`).evaluateAll((els) => Math.max(...els.map((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))));
    expect(Math.round(lines)).toBe(1);
  }
  const lowest = await rowsHeight(page);
  // The phone still scrolls sideways, but no further than before; the PC's columns fill the window.
  if (phone) expect(await over(page)).toBeLessThanOrEqual(before.over + 1);
  else {
    expect(await over(page)).toBe(0);
    // No column's width a bit wider or narrower makes the rows lower: the browser breaks the lines as worked out.
    // (The columns 2, 3, 5, 6, 7 are Name, Verwendungszweck, Kategorie, Regel, Kommentar.)
    const best = await page.getByTestId('tx-list').evaluate((root) => {
      const grids = [...root.querySelectorAll<HTMLElement>('.tx.grid')];
      const now = grids[0]!.style.gridTemplateColumns.split(' ').map(parseFloat);
      const flex = [2, 3, 5, 6, 7];
      const total = (w: number[]) => {
        for (const g of grids) g.style.gridTemplateColumns = w.map((x) => `${x}rem`).join(' ');
        return grids.reduce((s, g) => s + g.getBoundingClientRect().height, 0);
      };
      let least = Infinity;
      for (const a of flex) for (const b of flex) for (const d of [1, 2, 4]) if (a !== b && now[a]! - d >= 6) least = Math.min(least, total(now.map((w, i) => (i === a ? w - d : i === b ? w + d : w))));
      total(now);
      return least;
    });
    expect(lowest).toBeLessThanOrEqual(best * 1.01);
  }
  await expect(page.getByTestId('resize-purpose')).toHaveCount(0); // nothing to drag while it is on
  await expect.poll(async () => (await storeFiles(page))['log/handy.jsonl']).toContain(phone ? '"compactAutoWidths":true' : '"autoWidths":true');
  await toggle(page, false);
  await expect.poll(() => widths(page)).toEqual(before.widths);
  expect(errors).toEqual([]);
});

test('the widths follow the rows shown, the columns and the window', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the same on the phone, whose rows scroll sideways');
  await open(page);
  await toggle(page, true);
  const all = await widths(page);
  await page.getByTestId('tx-list').getByRole('searchbox').fill('Haftpflicht');
  await expect.poll(() => widths(page)).not.toEqual(all);
  await page.getByTestId('tx-list').getByRole('searchbox').fill('');
  await expect(page.getByTestId('tx')).toHaveCount(24);
  await page.setViewportSize({ width: 1700, height: 800 });
  await expect.poll(async () => (await widths(page)).reduce((s, w) => s + w, 0)).toBeGreaterThan(1500);
  expect(await over(page)).toBe(0);
  // Marking a row moves nothing.
  const wide = await widths(page);
  await page.getByTestId('tx').first().getByRole('button').click();
  expect(await widths(page)).toEqual(wide);
});
