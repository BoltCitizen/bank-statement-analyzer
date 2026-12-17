import { expect, test, type Locator, type Page } from '@playwright/test';
import { barAction, deviceLine, mark, openWith, touchHold } from './helpers';

/**
 * "Filtern nach …" (Vincent, 2026-12-17): a field's value becomes its column's filter. On the PC a right-click on a cell
 * opens a menu with it; in the "Umsatz" details a long press on a field (on the PC a right-click). The filter opens
 * filled in, applies at once like every filter and replaces the column's filter.
 */
const HEAD =
  '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2026 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
const NAMES = ['Frischmarkt Heide', 'Kino Zentral', 'Frischmarkt Nord', 'Tankstelle Nord', 'Frischmarkt Heide', 'Bäckerei Korn'];
const CSV = Buffer.from(
  HEAD + NAMES.map((n, i) => `"${16 - i}.12.26";"${16 - i}.12.26";"Gebucht";"Kim Muster";"${n}";"Einkauf ${i}";"Ausgang";"DE00 0000 ${i}";"-${12 + i},50";"";"";""`).join('\n') + '\n',
);
const rows = (page: Page) => page.getByTestId('tx');
const menu = (page: Page) => page.getByRole('menu', { name: /^Feld / });
const filter = (page: Page, label: string) => page.getByRole('dialog', { name: `Filter · ${label}`, exact: true });

async function start(page: Page) {
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: CSV });
  await expect(rows(page)).toHaveCount(6);
}
const cell = (page: Page, i: number, key: string): Locator => rows(page).nth(i).locator(`[data-col="${key}"]`);

test.describe('laptop', () => {
  test.skip(({ isMobile }) => isMobile, 'right-click is the mouse');

  test('a right-click on a cell offers its filter; it opens filled in and applies at once', async ({ page }) => {
    await start(page);
    await cell(page, 0, 'party').click({ button: 'right' });
    const item = menu(page).getByRole('menuitem');
    await expect(item).toHaveText('Filtern nach „Frischmarkt Heide“');
    await expect(rows(page).nth(0).getByRole('button').first()).toHaveAttribute('aria-pressed', 'false'); // selects nothing
    await item.click();
    const dlg = filter(page, 'Name');
    await expect(dlg.getByLabel('Enthält')).toHaveValue('Frischmarkt Heide');
    await expect(rows(page)).toHaveCount(2);
    await dlg.getByLabel('Enthält').fill('Frischmarkt');
    await expect(rows(page)).toHaveCount(3);
    await page.keyboard.press('Enter');
    await expect(dlg).toHaveCount(0);
    await expect(page.getByTestId('filter-chip')).toHaveText(/Name: „Frischmarkt“/);
  });

  test('the key F takes the entry; Escape closes the menu; another value replaces the filter', async ({ page }) => {
    await start(page);
    await cell(page, 1, 'party').click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await cell(page, 1, 'party').click({ button: 'right' });
    await page.keyboard.press('f');
    await expect(filter(page, 'Name').getByLabel('Enthält')).toHaveValue('Kino Zentral');
    await page.keyboard.press('Escape');
    await expect(rows(page)).toHaveCount(1);
    // Betrag: Ab and Bis are the amount.
    await cell(page, 0, 'amount').click({ button: 'right' });
    await expect(menu(page).getByRole('menuitem')).toHaveText('Filtern nach „−13,50 €“');
    await menu(page).getByRole('menuitem').click();
    const dlg = filter(page, 'Betrag');
    await expect(dlg.getByLabel('Betrag ab in €')).toHaveValue('-13,50');
    await expect(dlg.getByLabel('Betrag bis in €')).toHaveValue('-13,50');
    await page.keyboard.press('Escape');
    // A right-click on another name replaces the Name filter (Vincent's choice).
    await page.getByTestId('filter-chip').filter({ hasText: 'Betrag' }).getByRole('button', { name: /entfernen/ }).click();
    await page.getByTestId('filter-chip').getByRole('button', { name: /entfernen/ }).click();
    await expect(rows(page)).toHaveCount(6);
    await cell(page, 2, 'party').click({ button: 'right' });
    await menu(page).getByRole('menuitem').click();
    await page.keyboard.press('Escape');
    await cell(page, 0, 'party').click({ button: 'right' });
    await menu(page).getByRole('menuitem').click();
    await expect(filter(page, 'Name').getByLabel('Enthält')).toHaveValue('Frischmarkt Nord');
  });
});

test('a long press on a field of the details (a right-click on the PC) offers its filter for the list', async ({ page, isMobile }) => {
  await start(page);
  await mark(rows(page).nth(0).getByRole('button').first());
  await (await barAction(page, 'Details')).click();
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  const name = details.locator('dd').nth(3); // Datum, Wertstellung, Betrag, Name
  await expect(name).toHaveText('Frischmarkt Heide');
  if (isMobile) await touchHold(page, name);
  else await name.click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Filtern nach „Frischmarkt Heide“' }).click();
  await expect(details).toHaveCount(0); // the list shows behind the filter
  await expect(filter(page, 'Name').getByLabel('Enthält')).toHaveValue('Frischmarkt Heide');
  await expect(rows(page)).toHaveCount(2);
});

test('on the phone a long press on a row still marks it and opens no menu', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone');
  await start(page);
  await touchHold(page, rows(page).nth(1));
  await expect(rows(page).nth(1).getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(menu(page)).toHaveCount(0);
});
