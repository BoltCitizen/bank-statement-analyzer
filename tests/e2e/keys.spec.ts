import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { choosePeriod, deviceLine, openWith, picker } from './helpers';

// Keyboard work on the PC (Vincent, 2026-12-07): arrows, Space, A ("Alle", Vincent 2026-12-08: not Ctrl+A), letters underlined in the label, Ctrl+Enter, Escape.
const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== (info.title.startsWith('phone:') ? 'phone' : 'laptop'), 'keyboard and mouse, or the phone');
  await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') }, 'handy');
  await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
});

/** The shortcut letters usable in the topmost layer: each once, each underlined in its button. */
async function letters(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const shown = (el: Element) => el.getClientRects().length > 0;
    const menu = [...document.querySelectorAll<HTMLElement>('[role="menu"]')].filter(shown).at(-1);
    let scope: HTMLElement = document.body;
    if (menu) scope = menu;
    else {
      let z = -Infinity;
      for (const d of document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')) {
        if (!shown(d)) continue;
        let dz = 0;
        for (let e: HTMLElement | null = d; e; e = e.parentElement) {
          const v = parseInt(getComputedStyle(e).zIndex, 10);
          if (!Number.isNaN(v)) {
            dz = v;
            break;
          }
        }
        if (dz >= z) [scope, z] = [d, dz];
      }
    }
    const out: string[] = [];
    for (const el of scope.querySelectorAll<HTMLElement>('[aria-keyshortcuts]')) {
      if ((el as HTMLButtonElement).disabled || el.closest('[inert]') || !shown(el)) continue;
      for (const k of el.getAttribute('aria-keyshortcuts')!.split(/\s+/)) {
        if (k.length !== 1 || /\d/.test(k)) continue;
        // A check box is labelled by its label: the letter is underlined there ("Alle").
        const mn = (el.matches('input') ? (el.closest('label') ?? el) : el).querySelector('.mn');
        if (mn?.textContent?.toLowerCase() !== k.toLowerCase()) throw new Error(`"${k}" is not underlined in "${el.textContent}"`);
        if (getComputedStyle(mn).textDecorationLine !== 'underline') throw new Error(`"${k}" has no underline`);
        out.push(k.toLowerCase());
      }
    }
    return out;
  });
}
const unique = (keys: string[]) => expect(keys.length, keys.join(' ')).toBe(new Set(keys).size);

test('arrows, Space and A select; K, a typed category, ↓ and Ctrl+Enter categorize; Ctrl+Z undoes', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(0).getByRole('button')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1).getByRole('button')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await expect(page.getByRole('dialog')).toHaveCount(0); // Space selects, it doesn't open
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await expect(rows.nth(2).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space'); // takes the focused row out again
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  unique(await letters(page));
  await page.keyboard.press('k');
  const dialog = page.getByRole('dialog', { name: /Kategorie · 1/ });
  await expect(picker(page).getByLabel('Suche')).toBeFocused();
  await page.keyboard.type('#Wohnen');
  await page.keyboard.press('Enter');
  await expect(dialog.getByTestId('category-value')).toHaveText('Wohnen');
  await page.keyboard.press('Control+Enter');
  await expect(dialog).toBeHidden();
  await expect(rows.nth(1)).toContainText('Wohnen');

  // A selects the whole list; the category is found by typing and ↓.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('a');
  await expect(page.getByTestId('selected-count')).toHaveText('5');
  await page.keyboard.press('k');
  await page.keyboard.type('woh');
  await page.keyboard.press('ArrowDown');
  await expect(picker(page).getByRole('list', { name: 'Kategorien' }).getByRole('button', { name: '1 Wohnen', exact: true })).toHaveClass(/active/);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Wohnen' })).toHaveCount(5);
  await page.keyboard.press('Control+z');
  await expect(rows.filter({ hasText: 'Wohnen' })).toHaveCount(1);
});

test('Enter opens the details, Escape closes them and the focus goes back to the row', async ({ page }) => {
  const rows = page.getByTestId('tx');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const details = page.getByRole('dialog', { name: 'Umsatz' });
  await expect(details).toBeVisible();
  await page.keyboard.press('ArrowDown'); // the list behind the details doesn't move
  await expect(rows.nth(1).getByRole('button')).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(rows.nth(1).getByRole('button')).toBeFocused();
});

test('Enter that saves or closes from a field opens nothing behind it; fields have the cursor at once', async ({ page }) => {
  // Vincent, 2026-12-08: saving Nachverfolgen with Enter opened a transaction's details afterwards.
  const rows = page.getByTestId('tx');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('n');
  const form = page.getByRole('dialog', { name: /Nachverfolgen · 2/ });
  await expect(form.getByLabel('Notiz')).toBeFocused();
  await page.keyboard.type('Beleg suchen');
  await page.keyboard.press('Enter');
  await expect(form).toBeHidden();
  await expect(rows.filter({ hasText: '⚑' })).toHaveCount(2);
  await expect(rows.nth(1).getByRole('button')).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The same for a column filter: Enter closes it, and it doesn't open again on the column's button.
  await page.getByRole('button', { name: 'Filter Verwendungszweck' }).click();
  const filter = page.getByRole('dialog', { name: 'Filter · Verwendungszweck' });
  await expect(filter.getByLabel('Enthält')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(filter).toBeHidden();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('H opens "Mehr", Escape closes the menu first, then ends the selection; N with Ctrl+Enter follows up', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  // The bar shows every action that fits (Vincent, 2026-12-07: "am PC nicht unter Mehr"); a narrow window puts the rest under "Mehr".
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(bar.getByRole('button', { name: 'Mehr' })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: 'Manuell' })).toBeVisible();
  unique(await letters(page));
  await page.setViewportSize({ width: 600, height: 720 });
  await expect(bar.getByRole('button', { name: 'Mehr' })).toBeVisible();
  await page.keyboard.press('h'); // "Mehr" (M is "Manuell")
  const menu = page.getByRole('menu', { name: 'Weitere Aktionen' });
  await expect(menu).toBeVisible();
  unique(await letters(page));
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await page.keyboard.press('n');
  const form = page.getByRole('dialog', { name: /Nachverfolgen · 1/ });
  await form.getByLabel('Notiz').fill('Beleg suchen');
  await page.keyboard.press('Control+Enter');
  await expect(form).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: '⚑' })).toHaveCount(1);
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await page.keyboard.press('Escape'); // nothing open: nothing happens
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

test('1 to 5 switch the view; in Kategorisieren Ü skips the group and R makes a rule from the selection', async ({ page }) => {
  await page.keyboard.press('2');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kategorisieren');
  const label = page.getByTestId('group-label');
  const first = await label.textContent();
  unique(await letters(page));
  // A German keyboard's Ü key (Playwright's keyboard knows US keys only).
  await page.evaluate(() => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'ü', code: 'BracketLeft', bubbles: true, cancelable: true })));
  await expect(label).not.toHaveText(first!);
  await page.keyboard.press('z'); // "Übersprungene zurückholen"
  await expect(label).toHaveText(first!);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('a');
  unique(await letters(page));
  await page.keyboard.press('r');
  const editor = page.getByRole('dialog', { name: 'Neue Regel' });
  await expect(editor).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  await page.keyboard.press('5');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Regeln');
  unique(await letters(page));
});

test('Auswertung: the category screen has its letters; Escape ends the selection first, then closes the screen', async ({ page }) => {
  await page.keyboard.press('3');
  await choosePeriod(page, 'Alles');
  await page.getByTestId('stat-row').first().getByRole('button').first().click();
  await page.getByTestId('stat-row').nth(1).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'Ausgaben' });
  await expect(screen).toBeVisible();
  unique(await letters(page));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  unique(await letters(page));
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await expect(screen).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(screen).toBeHidden();
});

test('Auswertung: the screen "Zeitraum" has its letters; Ctrl+Enter applies, Escape discards', async ({ page }) => {
  await page.keyboard.press('3');
  await page.getByTestId('period-field').click();
  const screen = page.getByRole('dialog', { name: 'Zeitraum' });
  await expect(screen).toBeVisible();
  unique(await letters(page));
  await screen.getByRole('radio', { name: 'Jahr', exact: true }).check();
  await page.keyboard.press('Escape');
  await expect(screen).toBeHidden();
  await expect(page.getByTestId('period')).toHaveText(/^Monat · /);
  await page.getByTestId('period-field').click();
  await screen.getByRole('radio', { name: 'Jahr', exact: true }).check();
  await page.keyboard.press('Control+Enter');
  await expect(screen).toBeHidden();
  await expect(page.getByTestId('period')).toHaveText(/^Jahr · /);
});

test('M opens the selection\'s list "Manuell"; in it A selects and L deletes; Escape closes it, then ends the selection', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('k');
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByTestId('tx').filter({ hasText: 'Wohnen' })).toHaveCount(1);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  unique(await letters(page));
  await page.keyboard.press('m');
  const list = page.getByRole('dialog', { name: /^Manuell · / });
  await expect(list).toBeVisible();
  await page.keyboard.press('a');
  await expect(list.getByTestId('selected-count')).toHaveText('1');
  unique(await letters(page));
  await page.keyboard.press('l');
  await expect(list.getByText('Keiner dieser Umsätze ist manuell kategorisiert.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await expect(page.getByTestId('tx').filter({ hasText: 'Wohnen' })).toHaveCount(0);
});

test('phone: no letters underlined (Vincent, 2026-12-07: PC only)', async ({ page }) => {
  await page.getByTestId('tx').first().getByRole('button').click();
  await page.getByRole('dialog', { name: 'Umsatz' }).getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('checkbox', { name: 'Alle markieren' }).click();
  const k = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).locator('.mn').first();
  await expect(k).toHaveText('K');
  await expect(k).toHaveCSS('text-decoration-line', 'none');
});

test('Auswertung: Ä changes the Name of a category; its dialog has its letters', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('k');
  await page.keyboard.type('Ausgaben > BVE');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('3');
  await choosePeriod(page, 'Alles');
  await page.getByRole('button', { name: 'Unterkategorien zeigen: Ausgaben' }).click();
  await page.getByTestId('stat-row').filter({ hasText: 'BVE' }).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'BVE' });
  await expect(screen).toBeVisible();
  unique(await letters(page));
  // A German keyboard's Ä key (Playwright's keyboard knows US keys only).
  await page.evaluate(() => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'ä', code: 'Quote', bubbles: true, cancelable: true })));
  const rename = page.getByRole('dialog', { name: 'Kategorie ändern' });
  await expect(rename.getByLabel('Name')).toBeFocused();
  unique(await letters(page));
  await page.keyboard.type('BVE Beitrag');
  await page.keyboard.press('Control+Enter');
  await expect(rename).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'BVE Beitrag' })).toBeVisible();
});
