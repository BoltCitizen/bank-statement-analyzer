import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { deviceLine, openWith } from './helpers';

const DIR = new URL('../fixtures/agent-scope/', import.meta.url);
const pick = (path: string) => ({ name: path.split('/').pop()!, mimeType: 'text/plain', buffer: readFileSync(new URL(path, DIR)) });
const files = () => [
  pick('synthetic_data/DKB.csv'),
  ...readdirSync(new URL('demo_run/state/', DIR)).map((n) => pick(`demo_run/state/${n}`)),
  pick('demo_run/workspace/category_results.csv'),
];

test.beforeEach(async ({ page }) => {
  await openWith(page, { 'log/laptop.jsonl': deviceLine('laptop', 'Laptop') }, 'laptop');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
});

test('takes over the Python app after the report matches', async ({ page }) => {
  await page.getByTestId('migration-input').setInputFiles(files());
  const dialog = page.getByRole('dialog', { name: 'Python-App übernehmen' });
  await expect(dialog.getByTestId('migration-line')).toHaveCount(4);
  await expect(dialog.getByTestId('migration-line').filter({ hasText: 'Housing' })).toContainText('4 · −8.400,40 €');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Übernommen.')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('migration-input')).toBeAttached();
});

test('a difference blocks Übernehmen', async ({ page }) => {
  const f = files().map((x) =>
    x.name === 'category_results.csv' ? { ...x, buffer: Buffer.from(x.buffer.toString().replace('-28.29', '-28.30')) } : x,
  );
  await page.getByTestId('migration-input').setInputFiles(f);
  const dialog = page.getByRole('dialog', { name: 'Python-App übernehmen' });
  await expect(dialog.getByRole('alert')).toContainText('Abweichung bei „Expenses · Card-Purchase“');
  await expect(dialog.getByRole('button', { name: 'Übernehmen' })).toBeDisabled();
});
