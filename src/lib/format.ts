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

/** "2026-03-05" → "Do 05.03." in the current year, else "Do 05.03.2025". */
export function formatDate(iso: string, today = new Date()): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const wd = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const dm = `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.`;
  return y === today.getFullYear() ? `${wd} ${dm}` : `${wd} ${dm}${y}`;
}
