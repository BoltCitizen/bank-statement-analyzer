import { expect, test, type Page } from '@playwright/test';
import { deviceLine, openWith } from './helpers';

// Every column of a transaction list wraps, not only Kommentar; nothing is cut off (Vincent, 2026-12-26: "Alle sollen
// brechen"; replaces cutting the left end, 2026-12-16).
const CATS = ['Ausgaben › Wohnen › Miete', 'Ausgaben › Lebensmittel', 'Ausgaben › Urlaub › Teneriffa 2026'];
let seq = 1;
const line = (o: object) => {
  seq++;
  return JSON.stringify({ v: 4, id: `handy:${seq}`, device: 'handy', seq, ts: `2026-01-01T10:00:${String(seq).padStart(2, '0')}.000Z`, action: `handy:${seq}`, ...o }) + '\n';
};
const LOG =
  deviceLine('handy', 'Handy') +
  CATS.map((c, i) => line({ type: 'rule', rule: `r_${i}`, when: `verwendungszweck contains "Xq${i}zz"`, category: c, comment: '', pos: i })).join('') +
  line({ type: 'categoryVorgang', category: 'Ausgaben › Urlaub › Teneriffa 2026', state: 'open' });
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const CSV = Buffer.from(HEAD + CATS.map((_, i) => `"0${i + 1}.03.26";"0${i + 1}.03.26";"Gebucht";"Kim Muster";"Muster Handelsgesellschaft und Co Filiale ${i}";"Xq${i}zz Kauf mit einem langen Verwendungszweck ReferenzOhneLeerzeichen1234567890123456789";"Ausgang";"DE0000000000000000000${i}";"-1.23${i},00";"";"";"KUNDENREFERENZ00000000000000${i}"`).join('\n') + '\n');

/** The columns whose content doesn't show whole in some row, and those on more than one line in the first row. */
const cells = (page: Page) =>
  page.getByTestId('tx').evaluateAll((rows) => {
    const cut = new Set<string>();
    const wrapped = new Set<string>();
    rows.forEach((row, i) => {
      for (const td of row.querySelectorAll<HTMLElement>('.tx [data-col]')) {
        if (!td.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(td);
        const text = range.getBoundingClientRect();
        const box = td.getBoundingClientRect();
        if (text.right > box.right + 1 || text.left < box.left - 1 || text.bottom > box.bottom + 1) cut.add(td.dataset.col!);
        if (!i && text.height > 1.5 * parseFloat(getComputedStyle(td).lineHeight)) wrapped.add(td.dataset.col!);
      }
    });
    return { cut: [...cut], wrapped: [...wrapped] };
  });

async function open(page: Page) {
  await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(page.getByTestId('tx')).toHaveCount(3);
}

test('long texts wrap at the default widths, nothing is cut off; Datum and Betrag stay on one line', async ({ page }) => {
  await open(page);
  const r = await cells(page);
  expect(r.cut).toEqual([]);
  expect(r.wrapped).toEqual(expect.arrayContaining(['party', 'purpose']));
  expect(r.wrapped).not.toContain('date');
  expect(r.wrapped).not.toContain('amount');
});

test('every narrowed column wraps; a double click on its edge still fits it to one line', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'drags the column edge with the mouse');
  await open(page);
  const list = page.getByTestId('tx-list');
  const keys = ['date', 'party', 'purpose', 'amount', 'category', 'rule'];
  for (const key of keys) {
    const handle = list.getByTestId(`resize-${key}`);
    await handle.scrollIntoViewIfNeeded();
    const h = (await handle.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 - 400, h.y + h.height / 2, { steps: 5 });
    await page.mouse.up();
  }
  const narrow = await cells(page);
  expect(narrow.cut).toEqual([]);
  expect(narrow.wrapped).toEqual(expect.arrayContaining(keys));
  for (const key of keys) await list.getByTestId(`resize-${key}`).dblclick();
  await expect.poll(async () => (await cells(page)).wrapped.filter((k) => keys.includes(k))).toEqual([]);
});
