import { dates } from './dates.svelte';

const money = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const WEEKDAY = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/** -220020 → "−2.200,20 €" */
export function formatCents(cents: number): string {
  return money.format(cents / 100).replace('-', '−');
}

const percent = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** 12.345 → "12,3 %" */
export function formatPercent(value: number): string {
  return `${percent.format(value).replace('-', '−')} %`;
}

/** A date in full: "05.03.2026", or "2026-03-05" when Einstellungen says year first (dates.svelte.ts). */
export function showDate(iso: string): string {
  return dates.yearFirst ? iso : iso.split('-').reverse().join('.');
}

/** A build time from the build ("27.12.2026, 14:05") with its date in the chosen format. */
export function showBuilt(built: string): string {
  return built.replace(/^(\d{2})\.(\d{2})\.(\d{4})/, (_, d, m, y) => showDate(`${y}-${m}-${d}`));
}

/**
 * With its weekday: "2026-03-05" → "Do 05.03." in the current year, else "Do 05.03.2025". Year first it always has its
 * year ("Do 2026-03-05"): "03-05" alone would not say which is the month.
 */
export function formatDate(iso: string, today = new Date()): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const wd = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const full = showDate(iso);
  return `${wd} ${!dates.yearFirst && y === today.getFullYear() ? full.slice(0, 6) : full}`;
}
