import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { deviceLine, openWith } from './helpers';

const DIR = new URL('../fixtures/agent-scope/', import.meta.url);
const pick = (path: string) => ({ name: path.split('/').pop()!, mimeType: 'text/plain', buffer: readFileSync(new URL(path, DIR)) });
const stateFiles = () => readdirSync(new URL('demo_run/state/', DIR)).map((n) => pick(`demo_run/state/${n}`));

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
  await page.getByTestId('csv-input').setInputFiles(pick('synthetic_data/DKB.csv'));
  await expect(page.getByTestId('tx')).toHaveCount(5);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
});

test('takes over the state files after the statement was imported', async ({ page }) => {
  await expect(page.locator('input[webkitdirectory]')).toHaveCount(0);
  await page.getByTestId('migration-state').setInputFiles([...stateFiles(), pick('demo_run/workspace/category_results.csv')]);
  const dialog = page.getByRole('dialog', { name: 'Python-App übernehmen' });
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog).toContainText('1 manuelle Kategorien übernommen.');
  await expect(dialog).toContainText('3 Notizen zu Kategorien übernommen.');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Übernommen.')).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('navigation', { name: 'Ansichten' }).getByRole('button', { name: 'Statistik' }).click();
  await page.getByRole('radio', { name: 'Alles' }).click();
  await page.getByRole('button', { name: /^1 Expenses/ }).first().click();
  await expect(page.getByTestId('category-note')).toHaveText('Synthetic category summary');
  await page.getByRole('dialog').getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(page.getByTestId('migration-state')).toBeAttached();
});

test('a statement picked as state file is sent to Importieren', async ({ page }) => {
  await page.getByTestId('migration-state').setInputFiles([...stateFiles(), pick('synthetic_data/DKB.csv')]);
  const dialog = page.getByRole('dialog', { name: 'Python-App übernehmen' });
  await expect(dialog.getByRole('alert')).toContainText('DKB.csv ist keine Zustandsdatei. Auszüge bitte über „Importieren“ einlesen.');
  await expect(dialog.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
});
