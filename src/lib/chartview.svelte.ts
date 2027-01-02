import { FORMS, STEPS, type Form, type Step } from './chart';
import { CATEGORY_SEP } from './names';
import { freeSlot } from './chartcolors';

const KEY = 'bsa.charts';

/**
 * What Diagramme shows, remembered per device: the chosen categories with their colours, "Form", "Einteilung" and
 * "Normal"/"Absolut". Kept in the app, not in the view, so a category renamed in Kategorien keeps its line and colour.
 */
export class ChartView {
  /** Row key (path; a leading NUL: a category's own bookings, "Ohne Unterkategorie") → colour slot, in the order chosen. */
  picked = $state.raw<ReadonlyMap<string, number>>(new Map());
  form = $state<Form>('lines');
  step = $state<Step>('month');
  /** "Absolut": amounts without their sign, so expenses go up. */
  absolute = $state(true);
  /** "Mittelwert": the mean per unit as a horizontal line and in the legend. */
  mean = $state(false);
  /** From 1000 px: the choices of the Zeitraum are folded away, so the categories under them have room. */
  periodFolded = $state(true);
  expanded = $state.raw<ReadonlySet<string>>(new Set());

  constructor() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
      if (Array.isArray(v.picked)) {
        const rows = v.picked.filter((e): e is [string, number] => Array.isArray(e) && typeof e[0] === 'string' && Number.isInteger(e[1]) && e[1] >= 0);
        this.picked = new Map(rows);
      }
      this.form = FORMS.find(([f]) => f === v.form)?.[0] ?? 'lines';
      this.step = STEPS.find(([s]) => s === v.step)?.[0] ?? 'month';
      this.absolute = v.absolute !== false;
      this.mean = v.mean === true;
      this.periodFolded = v.periodFolded !== false;
      if (Array.isArray(v.expanded)) this.expanded = new Set(v.expanded.filter((e) => typeof e === 'string'));
    } catch {
      // nothing remembered
    }
  }

  /** What is written to the device; Charts.svelte does it whenever it changes, pick and follow at once. */
  save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify({ picked: [...this.picked], form: this.form, step: this.step, absolute: this.absolute, mean: this.mean, periodFolded: this.periodFolded, expanded: [...this.expanded] }));
    } catch {
      // not remembered
    }
  }

  /** On or off. A new one takes a free colour; nothing repaints the others. */
  toggle(key: string): void {
    const next = new Map(this.picked);
    if (!next.delete(key)) next.set(key, freeSlot(next.values()));
    this.picked = next;
  }

  /** Takes out what is not there any more, so it never comes back by itself later. */
  keep(known: (key: string) => boolean): void {
    if ([...this.picked.keys()].every(known)) return;
    this.picked = new Map([...this.picked].filter(([k]) => known(k)));
  }

  /** A category renamed, moved or merged: its line goes along; into one that has a line already, it ends. */
  follow(to: (path: string) => string): void {
    const next = new Map<string, number>();
    for (const [key, slot] of this.picked) {
      // A category's own bookings go where the category goes.
      const own = key.startsWith('\u0000');
      const at = key.lastIndexOf(CATEGORY_SEP);
      const k = own ? '\u0000' + to(key.slice(1, at)) + key.slice(at) : to(key);
      if (k === key || (!next.has(k) && !this.picked.has(k))) next.set(k, slot);
    }
    this.picked = next;
    this.expanded = new Set([...this.expanded].map(to));
    this.save();
  }
}
