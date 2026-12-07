import { expect, type Locator, type Page } from '@playwright/test';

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

/** Long press (500 ms) on a row: starts selection mode (a tap opens the "Umsatz" details). */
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
/** The "Kategorie" dialog for the selection. */
export const categoryDialog = (page: Page): Locator => page.getByRole('dialog', { name: /^Kategorie · / });
