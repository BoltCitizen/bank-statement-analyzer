import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { barAction, deviceLine, farPairs, openWith } from './helpers';

const FIXTURE = readFileSync(new URL('../fixtures/agent-scope/synthetic_data/DKB.csv', import.meta.url));
const rule =
  JSON.stringify({ v: 4, id: 'handy:2', device: 'handy', seq: 2, ts: '2026-01-01T10:00:02.000Z', action: 'handy:2', type: 'rule', rule: 'r_a', when: 'verwendungszweck contains "Contract"', category: 'Ausgaben › Wohnen', comment: '', pos: 0 }) +
  '\n' +
  // One entry each for the pages "Nie gruppieren" and "Nie vorschlagen" under Einstellungen.
  JSON.stringify({ id: 'handy:3', device: 'handy', seq: 3, ts: '2026-01-01T10:00:03.000Z', action: 'handy:3', v: 4, type: 'groupIgnore', column: 'Verwendungszweck', value: 'visa' }) +
  '\n' +
  JSON.stringify({ id: 'handy:4', device: 'handy', seq: 4, ts: '2026-01-01T10:00:04.000Z', action: 'handy:4', v: 4, type: 'exclusion', field: 'iban', value: 'de111' }) +
  '\n';

/*
 * A label and its value stay together (Vincent, 2026-12-08: "nicht ganz links „Umsätze“ und ganz rechts „16“").
 * Pairs are at most --pair-w (24rem) wide; the Kategorien tree has its values after a name column of 24rem (wider only for a longer name), so its
 * column heads are the widest gap allowed. On wide windows nothing may stand further apart.
 */
const LIMIT = 28 * 16;

async function check(page: Page, screen: string): Promise<void> {
  await page.waitForTimeout(100);
  expect(await farPairs(page, LIMIT), screen).toEqual([]);
}

async function closeTop(page: Page, name: string | RegExp): Promise<void> {
  const dialog = page.getByRole('dialog', { name });
  for (let i = 0; i < 3 && (await dialog.count()); i++) await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

for (const width of [1920, 900]) {
  test(`label and value stay together on every screen, ${width} px wide`, async ({ page }) => {
    test.skip(test.info().project.name !== 'laptop', 'phone windows are narrower than a pair');
    await page.setViewportSize({ width, height: 1000 });
    await openWith(page, { 'log/handy.jsonl': deviceLine('handy', 'Handy') + rule }, 'handy');
    await page.getByTestId('csv-input').setInputFiles({ name: 'DKB.csv', mimeType: 'text/csv', buffer: FIXTURE });
    await expect(page.getByTestId('tx')).toHaveCount(5);
    const nav = (name: string) => page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name }).click();
    await check(page, 'Umsätze');

    await page.getByTestId('tx').first().getByRole('button').first().click();
    await (await barAction(page, 'Details')).click();
    await check(page, 'Umsatz');
    await closeTop(page, 'Umsatz');
    await (await barAction(page, 'Manuell')).click();
    await check(page, 'Kategorie wählen');
    await closeTop(page, 'Kategorie wählen');
    await check(page, 'Bearbeiten');
    await closeTop(page, /^Bearbeiten/);
    await page.keyboard.press('x'); // "Aufteilen (X)"
    await check(page, 'Aufteilen');
    await closeTop(page, 'Aufteilen');
    await page.keyboard.press('Escape');
    await page.keyboard.press('h'); // "+ Umbuchung"
    await check(page, 'Neue Umbuchung');
    await closeTop(page, 'Neue Umbuchung');

    await nav('Kategorisieren');
    await check(page, 'Kategorisieren');
    await nav('Kategorien');
    await check(page, 'Kategorien');
    const field = page.getByTestId('period-field');
    if (await field.isVisible()) {
      await field.click();
      await check(page, 'Zeitraum');
      await closeTop(page, 'Zeitraum');
    }
    await nav('Diagramme');
    const pick = page.getByTestId('chart-categories');
    if (await pick.isVisible()) {
      await pick.click();
      await page.getByRole('checkbox', { name: 'Ausgaben', exact: true }).check();
      await check(page, 'Kategorien wählen');
      await closeTop(page, 'Kategorien wählen');
    } else await page.getByRole('checkbox', { name: 'Ausgaben', exact: true }).check();
    await check(page, 'Diagramme');
    await nav('Kategorien');
    const rows = page.getByTestId('stat-row');
    await rows.first().getByRole('button').first().click();
    await rows.nth(1).getByRole('button').first().click();
    const screen = page.getByRole('dialog', { name: 'Wohnen' });
    await check(page, 'Kategorie');
    for (const [button, title] of [
      ['Name ändern', 'Name ändern'],
      ['Zusammenführen', 'Zusammenführen'],
    ] as const) {
      await screen.getByRole('button', { name: button }).click();
      await check(page, title);
      await closeTop(page, title);
    }
    await screen.getByRole('button', { name: 'Zurück' }).click();

    await nav('Regeln');
    await check(page, 'Regeln');
    await page.getByRole('button', { name: 'Bereinigen' }).click();
    await check(page, 'Bereinigen');
    await closeTop(page, 'Bereinigen');
    await page.getByTestId('rule-count').click();
    await check(page, 'Umsätze einer Regel');
    await closeTop(page, /^Regel 1 · /);
    await page.getByRole('button', { name: 'Einstellungen' }).click();
    await check(page, 'Einstellungen');
    for (const [link, title] of [
      ['neverGroup-link', 'Nie gruppieren'],
      ['neverSuggest-link', 'Nie vorschlagen'],
    ] as const) {
      await page.getByTestId(link).click();
      await check(page, title);
      await page.getByRole('button', { name: 'Zurück' }).click();
    }
  });
}
