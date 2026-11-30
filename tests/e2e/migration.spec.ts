import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { deviceLine, openWith } from './helpers';

const DIR = new URL('../fixtures/agent-scope/', import.meta.url);
const pick = (path: string) => ({ name: path.split('/').pop()!, mimeType: 'text/plain', buffer: readFileSync(new URL(path, DIR)) });
const stateFiles = () => [
  ...readdirSync(new URL('demo_run/state/', DIR)).map((n) => pick(`demo_run/state/${n}`)),
  pick('demo_run/workspace/category_results.csv'),
];

async function pickAll(page: Page, state = stateFiles()) {
  // Each its own pick, as from different folders.
  await page.getByTestId('migration-state').setInputFiles(state.slice(0, 3));
  await page.getByTestId('migration-state').setInputFiles(state.slice(3));
  await page.getByTestId('migration-statement').setInputFiles(pick('synthetic_data/DKB.csv'));
  await expect(page.getByTestId('migration-file')).toHaveCount(state.length + 1);
  await page.getByRole('button', { name: 'Prüfen' }).click();
}

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/laptop.jsonl': deviceLine('laptop', 'Laptop') }, 'laptop');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
});

test('takes over the Python app after the report matches, and shows category notes', async ({ page }) => {
  await expect(page.locator('input[webkitdirectory]')).toHaveCount(0);
  await pickAll(page);
  const dialog = page.getByRole('dialog', { name: 'Python-App übernehmen' });
  await expect(dialog.getByTestId('migration-line')).toHaveCount(4);
  await expect(dialog.getByTestId('migration-line').filter({ hasText: 'Housing' })).toContainText('4 · −8.400,40 €');
  await expect(dialog).toContainText('3 Notizen zu Kategorien übernommen.');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Übernommen.')).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Statistik' }).click();
  await page.getByRole('radio', { name: 'Alles' }).click();
  await page.getByRole('button', { name: /^Expenses/ }).first().click();
  await expect(page.getByTestId('category-note')).toHaveText('Synthetic category summary');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(page.getByTestId('migration-state')).toBeAttached();
});

test('a difference blocks Übernehmen', async ({ page }) => {
  const f = stateFiles().map((x) =>
    x.name === 'category_results.csv' ? { ...x, buffer: Buffer.from(x.buffer.toString().replace('-28.29', '-28.30')) } : x,
  );
  await pickAll(page, f);
  const dialog = page.getByRole('dialog', { name: 'Python-App übernehmen' });
  await expect(dialog.getByRole('alert')).toContainText('Abweichung bei „Expenses · Card-Purchase“');
  await expect(dialog.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
});
