import { GROUP_MODES, type GroupMode } from './group';

/**
 * The screen this window shows, kept for its own reload (Vincent, 2026-12-26: change something in one window, reload the
 * other and stay on the same screen). sessionStorage: per window, gone once it closes, so a new start opens Umsätze.
 * Only names of screens and categories and ids, never a transaction's text or a typed filter: those stay in the vault.
 */
export interface Screen {
  view: string;
  /** The open layers that only show saved data; one with unsaved input is not reopened. */
  statOpen: string | null;
  statBack: string[];
  cleaning: boolean;
  /** Diagramme: the screen "Kategorien wählen". */
  chartCategories: boolean;
  ruleTxOpen: string | null;
  picking: string | null;
  /** Where ‹ › stand in Kategorien. */
  periodStep: number;
  groupMode: GroupMode;
  skipped: string[];
}

const KEY = 'bsa.screen';

export function saveScreen(s: Screen): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // not remembered
  }
}

export function loadScreen(): Partial<Screen> {
  try {
    return cleanScreen(JSON.parse(sessionStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

/** Keeps only what has the expected type (an older app version may have written it). */
export function cleanScreen(raw: unknown): Partial<Screen> {
  if (typeof raw !== 'object' || !raw) return {};
  const r = raw as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' ? v : null);
  const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  return {
    view: text(r.view) ?? undefined,
    statOpen: text(r.statOpen),
    statBack: texts(r.statBack),
    cleaning: r.cleaning === true,
    chartCategories: r.chartCategories === true,
    ruleTxOpen: text(r.ruleTxOpen),
    picking: text(r.picking),
    periodStep: Number.isInteger(r.periodStep) ? (r.periodStep as number) : 0,
    groupMode: GROUP_MODES.find(([m]) => m === r.groupMode)?.[0],
    skipped: texts(r.skipped),
  };
}
