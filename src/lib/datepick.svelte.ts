/**
 * The calendar of a date field (Vincent, 2026-12-08: the browser's own calendar showed "Clear" and "Today" in English,
 * "Today" mostly greyed out, and lacked the first and last day with bookings). One at a time, opened by
 * src/ui/DateField.svelte and shown by src/ui/DatePicker.svelte above every other layer; the back gesture and Escape
 * close it like any layer (App.svelte).
 */
export interface DateRequest {
  /** The field's label ("Von", "Bis", "Datum"). */
  label: string;
  /** ISO, "" for none. */
  value: string;
  min?: string;
  max?: string;
  /**
   * The first and the newest booking: then the calendar offers "Erster verfügbarer Tag" and "Letzter verfügbarer Tag"
   * (Vincent, 2026-12-08: Von and Bis alike, e.g. to look at one day); without them it offers "Heute".
   */
  first?: string;
  last?: string;
  pick: (iso: string) => void;
}

export const datePick = $state<{ req: DateRequest | null }>({ req: null });
