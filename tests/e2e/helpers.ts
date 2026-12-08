import { expect, test, type Locator, type Page } from '@playwright/test';

export const deviceLine = (id: string, name: string, seq = 1) =>
  JSON.stringify({ id: `${id}:${seq}`, device: id, seq, ts: '2026-01-01T10:00:00.000Z', action: `${id}:${seq}`, type: 'device', name }) + '\n';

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

/** Long press (500 ms): in lists of transactions it marks like a tap (Vincent, 2026-12-08); elsewhere it starts selection mode. */
export async function longPress(page: Page, target: Locator): Promise<void> {
  await target.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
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
  return page.getByRole('menuitem', { name, exact: true });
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
