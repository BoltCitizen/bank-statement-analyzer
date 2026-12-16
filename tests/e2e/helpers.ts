import { expect, test, type Locator, type Page } from '@playwright/test';

export const deviceLine = (id: string, name: string, seq = 1) =>
  JSON.stringify({ v: 4, id: `${id}:${seq}`, device: id, seq, ts: '2026-01-01T10:00:00.000Z', action: `${id}:${seq}`, type: 'device', name }) + '\n';

/** Opens the test build with an in-memory data folder holding these files. */
export async function openWith(page: Page, files: Record<string, string> = {}, device?: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ([seed, dev]) => {
      (window as unknown as Record<string, unknown>).__BSA_SEED__ = seed;
      (window as unknown as Record<string, unknown>).__BSA_DEVICE__ = dev;
    },
    [files, device] as const,
  );
  await page.goto('./');
  return errors;
}

export async function storeFiles(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() =>
    Object.fromEntries((window as unknown as { __BSA_STORE__: { files: Map<string, string> } }).__BSA_STORE__.files),
  );
}

const onPhone = () => test.info().project.name === 'phone';

/**
 * Marks one more row without unmarking others, the way each device does: a finger's long press (500 ms) on the phone,
 * which marks the range from the row tapped last to this one, or only this one without a selection (Vincent,
 * 2026-12-10), and in the list of rules also starts selection mode; on the PC, where a mouse has no long press, Ctrl +
 * Shift + click, which adds the range from the anchor (Vincent, 2026-12-13: like a file explorer).
 */
export async function longPress(page: Page, target: Locator): Promise<void> {
  if (onPhone()) await touchHold(page, target);
  else await target.click({ modifiers: ['ControlOrMeta', 'Shift'] });
}

/**
 * Marks or unmarks one row and keeps the others: a tap of a finger on the phone, Ctrl + click on the PC (Vincent,
 * 2026-12-13: there a plain click selects only that row, like a file explorer).
 */
export async function mark(target: Locator): Promise<void> {
  if (onPhone()) await target.tap();
  else await target.click({ modifiers: ['ControlOrMeta'] });
}

/** Opens a rule of the rule table: a tap on the phone, a double click on the PC (Vincent, 2026-12-13). */
export async function openRule(target: Locator): Promise<void> {
  if (onPhone()) await target.tap();
  else await target.dblclick();
}

/** A long press of a finger, as on the phone: touch events through the browser's own input, held 700 ms. */
export async function touchHold(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  // The phone's table is wider than the screen and may be scrolled sideways: hold in the middle of the row's visible part.
  const point = { x: (Math.max(box.x, 0) + Math.min(box.x + box.width, page.viewportSize()!.width)) / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await page.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/**
 * An action of the selection bar: in the bar where it fits, else under "Mehr" (opened here). The bar shows as many as fit
 * its width (Vincent, 2026-12-07).
 */
export async function barAction(page: Page, name: string): Promise<Locator> {
  const bar = page.getByRole('toolbar', { name: 'Aktionen für die Auswahl' });
  await expect(bar).toBeVisible();
  const direct = bar.getByRole('button', { name, exact: true });
  if (await direct.count()) return direct;
  if (!(await page.getByRole('menu', { name: 'Weitere Aktionen' }).count())) await bar.getByRole('button', { name: 'Mehr' }).click();
  const menu = page.getByRole('menu', { name: 'Weitere Aktionen' });
  // "Geprüft" is a toggle: a menu item with its state.
  return menu.getByRole('menuitem', { name, exact: true }).or(menu.getByRole('menuitemcheckbox', { name, exact: true }));
}

/**
 * A column's filter from its header (Vincent, 2026-12-11): on the PC the header's menu and its "Filter …", on the phone
 * the column's own screen, its sorting above its filter. Returns that dialog.
 */
export async function columnFilter(page: Page, scope: Locator | Page, key: string, label: string): Promise<Locator> {
  await scope.getByTestId(`th-${key}`).getByRole('button').first().click();
  if ((page.viewportSize()?.width ?? 0) >= 600) {
    await page.getByRole('menu', { name: label }).getByRole('menuitem', { name: 'Filter …' }).click();
    return page.getByRole('dialog', { name: `Filter · ${label}` });
  }
  return page.getByRole('dialog', { name: label, exact: true });
}

/** "Kategorie wählen", the category's own screen above the Kategorie dialog or the rule editor. */
export const picker = (page: Page): Locator => page.getByRole('dialog', { name: 'Kategorie wählen' });
/** The "Manuell" dialog for the selection (its category set by hand). */
export const categoryDialog = (page: Page): Locator => page.getByRole('dialog', { name: /^Manuell · / });

/** A synthetic DKB statement with n made-up transactions (no real data), for long lists. */
export function syntheticCsv(n: number): Buffer {
  const head =
    '"Girokonto";"DE123"\n"Zeitraum:";"01.01.2016 – 31.12.2026";\n"Kontostand vom 29.05.2026:";"9.999,99 €"\n""\n' +
    '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n';
  const lines: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(2016, 0, 1) + i * 86400000 * 0.9);
    const ds = `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCFullYear()).slice(2)}`;
    const cents = String(i % 100).padStart(2, '0');
    lines.push(`"${ds}";"${ds}";"Gebucht";"Kim Muster";"Laden ${i % 150}";"Einkauf ${i}";"Ausgang";"DE${1000 + (i % 150)}";"-${(i % 97) + 1},${cents}";"";"";"KR${i}"`);
  }
  return Buffer.from(head + lines.join('\n') + '\n');
}

/**
 * Chooses a period in Auswertung on the screen "Zeitraum" (Vincent, 2026-12-08) and applies it with "Übernehmen";
 * set may fill the fields of "Letzte" or "Von–Bis" first.
 */
/** On the laptop, a window under 1000 px, where Auswertung's "Zeitraum" is a field that opens its screen. */
export async function narrowLaptop(page: Page): Promise<void> {
  if (test.info().project.name === 'laptop') await page.setViewportSize({ width: 900, height: 800 });
}

export async function choosePeriod(page: Page, name: string, set?: (screen: Locator) => Promise<void>): Promise<void> {
  // From 1000 px the choices stand open in Auswertung and apply at once; narrower, on the screen "Zeitraum".
  const field = page.getByTestId('period-field');
  if (!(await field.isVisible())) {
    const pane = page.getByRole('region', { name: 'Zeitraum' });
    await pane.getByRole('radio', { name, exact: true }).check();
    if (set) await set(pane);
    return;
  }
  await field.click();
  const screen = page.getByRole('dialog', { name: 'Zeitraum' });
  await screen.getByRole('radio', { name, exact: true }).check();
  if (set) await set(screen);
  await screen.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(screen).toBeHidden();
}

/**
 * Label/value pairs on one line that stand too far apart (Vincent, 2026-12-08: not "Umsätze" at the far left and
 * "16" at the far right). Looks only at the topmost layer, at texts outside buttons, fields and tables, and pairs each
 * text with the next text to its right in the same box; returns those whose gap is wider than limit px.
 */
export async function farPairs(page: Page, limit: number): Promise<string[]> {
  return page.evaluate((max) => {
    const skip =
      'button,a,select,option,input,textarea,table,[role=table],[role=grid],[role=row],[role=toolbar],[role=navigation],[role=menu],[role=switch],[role=tablist]';
    // Dialogs on wide windows don't cover what lies below them: only the topmost layer counts.
    let root: Element = document.body;
    let z = -1;
    for (const d of document.querySelectorAll('[role=dialog]')) {
      if (!d.getClientRects().length) continue;
      const dz = Number.parseInt(getComputedStyle(d).zIndex) || 0;
      if (dz >= z) [root, z] = [d, dz];
    }
    const texts: { r: DOMRect; box: Element | null; text: string }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent?.trim() || !el || el.closest(skip) || getComputedStyle(el).visibility === 'hidden') continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width >= 1 && r.height >= 1 && r.bottom > 0 && r.top < innerHeight)
          texts.push({ r, box: el.closest('.box,[role=dialog],main,section'), text: n.textContent.trim().slice(0, 40) });
      }
    }
    const out: string[] = [];
    for (const a of texts) {
      let next: (typeof texts)[number] | null = null;
      for (const b of texts) {
        if (b === a || b.box !== a.box || b.r.left < a.r.right - 1) continue;
        if (Math.abs(a.r.top + a.r.bottom - b.r.top - b.r.bottom) / 2 > Math.max(a.r.height, b.r.height) / 2) continue;
        if (!next || b.r.left < next.r.left) next = b;
      }
      if (next && next.r.left - a.r.right > max) out.push(`„${a.text}“ … ${Math.round(next.r.left - a.r.right)} px … „${next.text}“`);
    }
    return out;
  }, limit);
}

/**
 * A list's active filters: on the PC its chips; on the phone the rows of the screen "Aktive Filter", which this opens
 * with "Filter · N" in the list's head row (Vincent, 2026-12-16: no line of their own). Each holds the filter's text and
 * its button "Filter entfernen: …"; a tap on the text opens the column's filter.
 */
export async function openFilters(page: Page, scope: Locator | Page): Promise<Locator> {
  if (!onPhone()) return scope.getByTestId('filter-chip');
  const screen = page.getByRole('dialog', { name: 'Aktive Filter' });
  if (!(await screen.isVisible())) await scope.getByTestId('filters-button').click();
  return screen.getByTestId('active-filter');
}

/** Closes "Aktive Filter" on the phone, if it is open (it closes by itself once no filter is left). */
export async function closeFilters(page: Page): Promise<void> {
  const screen = page.getByRole('dialog', { name: 'Aktive Filter' });
  if (await screen.isVisible()) await screen.getByRole('button', { name: 'Schließen' }).click();
  await expect(screen).toHaveCount(0);
}

/** What shows in a list's head row that filters are active: chips on the PC, "Filter · N" on the phone. */
export const filterMarks = (scope: Locator | Page): Locator => scope.getByTestId(onPhone() ? 'filters-button' : 'filter-chip');

/**
 * The open level of "Kategorie wählen": on the phone, and on the PC once something is typed, its path above the field; on
 * the PC with nothing typed (Vincent, 2026-12-16) the heads of its columns, one per level. names: the open level's path,
 * empty at the top.
 */
const byPath = async (pick: Locator) => onPhone() || !!(await pick.getByLabel('Suche').inputValue()).trim();
export async function expectLevel(pick: Locator, names: string[]): Promise<void> {
  if (await byPath(pick)) {
    const path = pick.getByTestId('category-path');
    if (!names.length) await expect(path).toBeHidden();
    else await expect(path).toHaveText(new RegExp(`^Alle${names.map((n) => `\\s*›\\s*${n}`).join('')}$`));
  } else await expect(pick.getByTestId('level-head')).toHaveText(['Alle', ...names]);
}

/** Goes to a level of the open path ("Alle" for the top): its part of the path, or its column's head on the PC. */
export async function toLevel(pick: Locator, name: string): Promise<void> {
  if (await byPath(pick)) await pick.getByTestId('category-path').getByRole('button', { name, exact: true }).click();
  else await pick.getByTestId('level-head').getByText(name, { exact: true }).click();
}
