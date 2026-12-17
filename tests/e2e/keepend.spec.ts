import { expect, test, type Locator } from '@playwright/test';
import { deviceLine, openWith } from './helpers';

// A cell too narrow for its Kategorie or Datum loses the left end first ("…01.03." without the weekday); the right end stays
// longest (Vincent, 2026-12-16).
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
const CSV = Buffer.from(HEAD + CATS.map((_, i) => `"0${i + 1}.03.26";"0${i + 1}.03.26";"Gebucht";"Kim Muster";"Laden ${i}";"Xq${i}zz Kauf";"Ausgang";"DE10${i}";"-1${i},00";"";"";"KR${i}"`).join('\n') + '\n');

/** Every cut part of the cell shows its right end: the text's right edge lies on the part's right edge, its left one outside. */
async function endsShown(cell: Locator): Promise<{ cut: boolean; right: boolean }> {
  return cell.evaluate((td) => {
    const parts = [...td.querySelectorAll<HTMLElement>('[data-clip]')];
    if (!parts.length && td.firstElementChild) parts.push(td as HTMLElement);
    let cut = false;
    let right = true;
    for (const p of parts) {
      const box = p.getBoundingClientRect();
      const text = p.querySelector('[dir="ltr"]')!.getBoundingClientRect();
      if (text.width <= box.width + 1) continue;
      cut = true;
      if (Math.abs(text.right - (box.right - parseFloat(getComputedStyle(p).paddingRight))) > 1.5) right = false;
    }
    return { cut, right };
  });
}

test('a narrow Kategorie or Datum column cuts the left end, the right end stays (Vincent, 2026-12-16)', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'drags the column edge with the mouse');
  await openWith(page, { 'log/handy.jsonl': LOG }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  const rows = page.getByTestId('tx');
  await expect(rows).toHaveCount(3);
  const list = page.getByTestId('tx-list');
  const narrow = async (key: string) => {
    const h = (await list.getByTestId(`resize-${key}`).boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 - 400, h.y + h.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  await narrow('category');
  await narrow('date');
  for (let i = 0; i < 3; i++) {
    for (const key of ['category', 'date']) {
      const r = await endsShown(rows.nth(i).locator(`[data-col="${key}"]`));
      expect(r, `${key} of row ${i}`).toEqual({ cut: true, right: true });
    }
  }
  await expect(rows.nth(2).locator('[data-col="date"]')).toHaveText('So 01.03.');
});
