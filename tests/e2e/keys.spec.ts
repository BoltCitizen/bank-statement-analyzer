import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { choosePeriod, columnFilter, deviceLine, narrowLaptop, openWith, picker } from './helpers';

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
        // An icon without a label (the trash of the "Nachverfolgen" note) names its key in the tooltip instead.
        if (!el.textContent?.trim() && el.getAttribute('title')?.endsWith(`(Alt+${k})`)) {
          out.push(k.toLowerCase());
          continue;
        }
        // A check box is labelled by its label: the letter is underlined there ("Alle").
        // A switch is labelled by the text beside it ("Geprüft" in "Bearbeiten"): the letter is underlined there.
        const by = el.getAttribute('aria-labelledby');
        const labelled = by ? document.getElementById(by) : null;
        const mn = (labelled ?? (el.matches('input') ? (el.closest('label') ?? el) : el)).querySelector('.mn');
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
  // Like a file explorer (Vincent, 2026-12-13): ↓ selects only the row it goes to, Shift the range, Ctrl only moves.
  const rows = page.getByTestId('tx');
  const count = page.getByTestId('selected-count');
  const pressed = () => rows.evaluateAll((els) => els.flatMap((e, i) => (e.querySelector('button.tx')?.getAttribute('aria-pressed') === 'true' ? [i] : [])));
  await page.keyboard.press('ArrowDown'); // into the list: the focus only
  await expect(rows.nth(0).getByRole('button')).toBeFocused();
  await expect(count).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1).getByRole('button')).toBeFocused();
  await expect.poll(pressed).toEqual([1]);
  await expect(page.getByRole('dialog')).toHaveCount(0); // it selects, it doesn't open
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(pressed).toEqual([1, 2, 3]);
  await page.keyboard.press('Shift+ArrowUp'); // the range from the anchor shrinks again
  await expect.poll(pressed).toEqual([1, 2]);
  await page.keyboard.press('Control+ArrowDown'); // only the focus
  await page.keyboard.press('Control+ArrowDown');
  await expect(rows.nth(4).getByRole('button')).toBeFocused();
  await expect.poll(pressed).toEqual([1, 2]);
  await page.keyboard.press('Control+Space'); // takes the focused row in
  await expect.poll(pressed).toEqual([1, 2, 4]);
  await page.keyboard.press('Control+Space'); // and out again
  await expect.poll(pressed).toEqual([1, 2]);
  await page.keyboard.press('Space'); // selects only the focused row
  await expect.poll(pressed).toEqual([4]);
  await page.keyboard.press('Home');
  await expect.poll(pressed).toEqual([0]);
  await page.keyboard.press('Shift+End');
  await expect.poll(pressed).toEqual([0, 1, 2, 3, 4]);
  await page.keyboard.press('ArrowUp');
  await expect(rows.nth(3).getByRole('button')).toBeFocused();
  await expect(count).toHaveText('1');
  unique(await letters(page));
  await page.keyboard.press('m');
  const dialog = page.getByRole('dialog', { name: /Bearbeiten · 1/ });
  await expect(picker(page).getByLabel('Suche')).toBeFocused();
  await page.keyboard.type('#Wohnen');
  await page.keyboard.press('Enter');
  await expect(dialog.getByTestId('category-value')).toHaveText('Wohnen');
  await page.keyboard.press('Control+Enter');
  await expect(dialog).toBeHidden();
  await expect(rows.nth(3)).toContainText('Wohnen');

  // A selects the whole list; the category is found by typing and ↓.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('a');
  await expect(page.getByTestId('selected-count')).toHaveText('5');
  await page.keyboard.press('m');
  await page.keyboard.type('woh');
  await page.keyboard.press('ArrowDown');
  // ↓ goes through the boxes first: "Wohnen" is one, so the list below doesn't repeat it (Vincent, 2026-12-10).
  await expect(picker(page).getByRole('group', { name: 'Ebene' }).getByRole('button', { name: 'Wohnen', exact: true }).locator('..')).toHaveClass(/active/);
  await expect(picker(page).getByRole('list', { name: 'Kategorien' }).getByTestId('category-option')).toHaveCount(0);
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
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('n');
  const form = page.getByRole('dialog', { name: /Bearbeiten · 2/ });
  await expect(form.getByLabel('Nachverfolgen', { exact: true })).toBeFocused();
  await page.keyboard.type('Beleg suchen');
  await page.keyboard.press('Enter');
  await expect(form).toBeHidden();
  await expect(rows.filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(2);
  await expect(rows.nth(1).getByRole('button')).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The same for a column filter: Enter closes it, and it doesn't open again on the column's button.
  const filter = await columnFilter(page, page, 'purpose', 'Verwendungszweck');
  await expect(filter.getByLabel('Enthält')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(filter).toBeHidden();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Enter in any of its fields applies and closes it (Vincent, 2026-12-16): an amount, a date, a value search.
  const amount = await columnFilter(page, page, 'amount', 'Betrag');
  await amount.getByLabel('Betrag bis in €').fill('-1');
  await page.keyboard.press('Enter');
  await expect(amount).toBeHidden();
  await expect(page.getByTestId('filter-chip')).toHaveText([/^Betrag: bis −1,00/]);
  const date = await columnFilter(page, page, 'date', 'Datum');
  await date.getByRole('textbox').first().fill('1.1.2000');
  await page.keyboard.press('Enter');
  await expect(date).toBeHidden();
  await expect(page.getByTestId('filter-chip')).toHaveCount(2);
  const type = await columnFilter(page, page, 'category', 'Kategorie');
  await type.getByLabel('Suche').focus(); // no category yet: nothing offered, Enter just closes
  await page.keyboard.press('Enter');
  await expect(type).toBeHidden();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the bar shows every action with its name at every width, none in a menu; N with Ctrl+Enter follows up; Escape ends the selection', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  // "Bearbeiten" and its shortcuts side by side (Vincent, 2026-12-21), wide in one row with the others, else above them.
  for (const width of [1280, 800, 700, 560]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(bar.getByRole('button')).toHaveText([/^Bearbeiten/, /^Manuell/, /^Kommentar/, /^Nachverfolgen/, /^Regel/, /^Details/, /^Geprüft/, /^Aufteilen/]);
    // [rows of the group, rows of the others, the others below the group]
    const shape = () =>
      bar.getByRole('button').evaluateAll((els) => {
        const tops = els.map((e) => Math.round(e.getBoundingClientRect().top));
        return [new Set(tops.slice(0, 4)).size, new Set(tops.slice(4)).size, tops[4]! > tops[0]!];
      });
    await expect.poll(shape).toEqual([1, 1, width < 800]);
    // Nothing is cut off or stands outside the window.
    expect(await bar.getByRole('button').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth || e.getBoundingClientRect().right > innerWidth).map((e) => e.textContent))).toEqual([]);
    unique(await letters(page));
  }
  await page.keyboard.press('n');
  const form = page.getByRole('dialog', { name: /Bearbeiten · 1/ });
  await form.getByLabel('Nachverfolgen', { exact: true }).fill('Beleg suchen');
  await page.keyboard.press('Control+Enter');
  await expect(form).toBeHidden();
  await expect(page.getByTestId('tx').filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) })).toHaveCount(1);
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await page.keyboard.press('Escape'); // nothing open: nothing happens
  await expect(page.getByTestId('tx')).toHaveCount(5);
});

test('B opens "Bearbeiten" with no field focused: K goes to Kommentar, Enter saves; then L deletes the category (Vincent, 2026-12-21)', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('b');
  const dialog = page.getByRole('dialog', { name: /^Bearbeiten · 1/ });
  await expect(dialog).toBeFocused();
  await expect(picker(page)).toHaveCount(0); // "Manuell" opens "Kategorie wählen", "Bearbeiten" doesn't
  unique(await letters(page));
  await page.keyboard.press('m');
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(dialog).toBeHidden();
  const homes = page.getByTestId('tx').filter({ hasText: 'Wohnen' });
  await expect(homes).toHaveCount(1);
  await page.keyboard.press('Space');
  await page.keyboard.press('b');
  await expect(dialog).toBeFocused();
  await page.keyboard.press('k');
  await expect(dialog.getByLabel('Kommentar', { exact: true })).toBeFocused();
  await page.keyboard.type('Miete');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(homes).toContainText('Miete');
  await page.keyboard.press('Space');
  await page.keyboard.press('b');
  await expect(dialog).toBeFocused();
  await page.keyboard.press('l');
  await expect(dialog).toBeHidden();
  await expect(homes).toHaveCount(0);
});

test('N, then Alt+L empties the note and Enter takes the follow-up away (Vincent, 2026-12-16)', async ({ page }) => {
  const flagged = page.getByTestId('tx').filter({ has: page.getByRole('img', { name: 'Nachverfolgen' }) });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('n');
  const form = page.getByRole('dialog', { name: /Bearbeiten · 1/ });
  await page.keyboard.type('Beleg suchen');
  await page.keyboard.press('Enter');
  await expect(form).toBeHidden();
  await expect(flagged).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp'); // the same row again
  await page.keyboard.press('n');
  const note = form.getByLabel('Nachverfolgen', { exact: true });
  await expect(note).toHaveValue('Beleg suchen');
  unique(await letters(page));
  await page.keyboard.press('Alt+l');
  await expect(note).toHaveValue('');
  await expect(note).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(form).toBeHidden();
  await expect(flagged).toHaveCount(0);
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
  await page.keyboard.press('4');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Diagramme');
  await page.keyboard.press('5');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Regeln');
  unique(await letters(page));
});

test('"Nie gruppieren" under Einstellungen: its letters, / searches, A marks all, L deletes them, back to Einstellungen', async ({ page }) => {
  await page.keyboard.press('2');
  await page.keyboard.press('e'); // "Nie gruppieren": twice, two criteria
  await expect(page.getByTestId('group-label')).toHaveText(/landlord/);
  await page.keyboard.press('e');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByTestId('neverGroup-link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nie gruppieren');
  const rows = page.getByTestId('never');
  await expect(rows).toHaveCount(2);
  unique(await letters(page));
  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('a');
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  unique(await letters(page));
  await page.keyboard.press('l');
  await expect(rows).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Einstellungen');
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
  await narrowLaptop(page); // from 1000 px the choices stand open instead
  await page.keyboard.press('3');
  await page.getByTestId('period-field').click();
  const screen = page.getByRole('dialog', { name: 'Zeitraum' });
  await expect(screen).toBeVisible();
  unique(await letters(page));
  await screen.getByRole('radio', { name: 'Alles', exact: true }).check();
  await page.keyboard.press('Escape');
  await expect(screen).toBeHidden();
  await expect(page.getByTestId('period')).toHaveText('Letzte 5 Jahre');
  await page.getByTestId('period-field').click();
  await screen.getByRole('radio', { name: 'Alles', exact: true }).check();
  await page.keyboard.press('Control+Enter');
  await expect(screen).toBeHidden();
  await expect(page.getByTestId('period')).toHaveText('Alles');
  // Plain Enter applies too while no field has the focus, also right after choosing (Vincent, 2026-12-21).
  await page.getByTestId('period-field').click();
  await screen.getByRole('radio', { name: 'Letzte', exact: true }).check();
  await page.keyboard.press('Enter');
  await expect(screen).toBeHidden();
  await expect(page.getByTestId('period')).not.toHaveText('Alles');
});

test('M goes straight to "Kategorie wählen", with or without a category: Ctrl+Enter saves the category, Alt+L deletes it again and ends the selection', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('m');
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByTestId('tx').filter({ hasText: 'Wohnen' })).toHaveCount(1);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  unique(await letters(page));
  await page.keyboard.press('m');
  const dialog = page.getByRole('dialog', { name: /^Bearbeiten · / });
  await expect(dialog).toBeVisible();
  // The choice opens at once, also with a category set by hand (Vincent, 2026-12-26); Escape goes to the form below.
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker(page)).toBeHidden();
  unique(await letters(page));
  // The focus sits in the Kategorie field, where a plain letter starts the search: Alt+L deletes.
  await page.keyboard.press('Alt+l');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('selected-count')).toHaveCount(0);
  await expect(page.getByTestId('tx').filter({ hasText: 'Wohnen' })).toHaveCount(0);
});

test('H opens "Neue Umbuchung" with the cursor in its Datum (Vincent, 2026-12-26)', async ({ page }) => {
  await page.keyboard.press('h');
  const dialog = page.getByRole('dialog', { name: 'Neue Umbuchung' });
  await expect(dialog.getByLabel('Datum')).toBeFocused();
  unique(await letters(page));
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('X opens "Aufteilen" for the marked one, with the cursor in the first Betrag; Alt+J adds a part (Vincent, 2026-12-20)', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('x');
  const dialog = page.getByRole('dialog', { name: 'Aufteilen' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('split-amount-0')).toBeFocused();
  unique(await letters(page));
  await expect(dialog.getByTestId('split-part')).toHaveCount(2);
  await page.keyboard.press('Alt+j');
  await expect(dialog.getByTestId('split-part')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('Manuell: after choosing, plain Enter saves; a focused button keeps its own Enter (Vincent, 2026-12-16)', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('m');
  const dialog = page.getByRole('dialog', { name: /^Bearbeiten · / });
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await expect(picker(page)).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: 'Wohnen' })).toHaveCount(1);
  // The field "Kategorie" has the focus: Enter opens "Kategorie wählen", nothing is saved.
  await page.keyboard.press('Space');
  await page.keyboard.press('m');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('category-field').focus();
  await page.keyboard.press('Enter');
  await expect(picker(page)).toBeVisible();
});

test('Manuell: Enter in Kommentar saves the dialog with the typed text (Vincent, 2026-12-16)', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('m');
  const dialog = page.getByRole('dialog', { name: /^Bearbeiten · / });
  await picker(page).getByLabel('Suche').fill('#Wohnen');
  await picker(page).getByLabel('Suche').press('Enter');
  await expect(picker(page)).toBeHidden();
  const note = dialog.getByLabel('Kommentar', { exact: true });
  await note.click();
  await page.keyboard.type('Miete Mai');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('tx').filter({ hasText: 'Miete Mai' })).toHaveCount(1);
});

test('phone: no letters underlined (Vincent, 2026-12-07: PC only)', async ({ page }) => {
  await page.getByTestId('tx').first().getByRole('button').tap(); // a tap marks
  const k = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' }).locator('.mn').first();
  await expect(k).toHaveText('B');
  await expect(k).toHaveCSS('text-decoration-line', 'none');
});

test('Auswertung: Ä changes the Name of a category; its dialog has its letters', async ({ page }) => {
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('m');
  await page.keyboard.type('Ausgaben > BVE');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('3');
  await choosePeriod(page, 'Alles');
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await page.getByTestId('stat-row').filter({ hasText: 'BVE' }).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'BVE' });
  await expect(screen).toBeVisible();
  unique(await letters(page));
  // A German keyboard's Ä key (Playwright's keyboard knows US keys only).
  await page.evaluate(() => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'ä', code: 'Quote', bubbles: true, cancelable: true })));
  const rename = page.getByRole('dialog', { name: 'Name ändern' });
  await expect(rename.getByLabel('Name')).toBeFocused();
  unique(await letters(page));
  await page.keyboard.type('BVE Beitrag');
  await page.keyboard.press('Control+Enter');
  await expect(rename).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'BVE Beitrag' })).toBeVisible();
});

test('Auswertung: U merges a category into another one; its dialog has its letters, Ctrl+Enter saves', async ({ page }) => {
  for (const [i, c] of [
    [0, 'Ausgaben > BVE'],
    [1, 'Ausgaben > Beitrag'],
  ] as const) {
    await page.getByTestId('tx').nth(i).click();
    await page.keyboard.press('m');
    await page.keyboard.type(c);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.keyboard.press('3');
  await choosePeriod(page, 'Alles');
  await page.getByRole('button', { name: 'Aufklappen: Ausgaben' }).click();
  await page.getByTestId('stat-row').filter({ hasText: 'BVE' }).getByRole('button').first().click();
  const screen = page.getByRole('dialog', { name: 'BVE' });
  await expect(screen).toBeVisible();
  unique(await letters(page));
  await page.keyboard.press('u');
  const merge = page.getByRole('dialog', { name: 'Zusammenführen' });
  await expect(page.getByRole('dialog', { name: 'Zielkategorie wählen' }).getByRole('combobox')).toBeFocused();
  await page.keyboard.type('Ausgaben > Beitrag');
  await page.keyboard.press('Enter');
  await expect(merge.getByTestId('merge-target')).toContainText('Ausgaben › Beitrag');
  unique(await letters(page));
  await page.keyboard.press('Control+Enter');
  await expect(merge).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Beitrag' }).getByTestId('stat-tx')).toHaveCount(2);
});

test('phone: "Bearbeiten" and its shortcuts in one row, the others below, nothing cut off (Vincent, 2026-12-21)', async ({ page }) => {
  await page.getByRole('button', { name: 'Kategorisieren', exact: true }).first().click();
  const row = page.getByTestId('group-tx').first().getByRole('button').first();
  await row.tap();
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  for (const width of [412, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(bar.getByRole('button')).toHaveCount(9);
    const boxes = await bar.getByRole('button').evaluateAll((els) => els.map((e) => ({ top: Math.round(e.getBoundingClientRect().top), left: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right, cut: e.scrollWidth > e.clientWidth })));
    expect(new Set(boxes.slice(0, 4).map((b) => b.top)).size).toBe(1);
    expect(new Set(boxes.slice(4).map((b) => b.top)).size).toBe(1);
    for (const b of boxes) expect(b.cut || b.left < 0 || b.right > width, JSON.stringify(b)).toBe(false);
  }
});
