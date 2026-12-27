/**
 * How dates show and are typed in the whole app (Vincent, 2026-12-27: "das Datumsformat umstellen"): day first
 * (TT.MM.JJJJ) or year first (JJJJ-MM-TT, ISO 8601). Chosen in Einstellungen, kept with the table layout
 * (`TableView.yearFirst`), so it is the same on every device; the app sets it here, where the functions that write a
 * date (format.ts) read it. Every place showing a date follows at once.
 */
export const dates = $state({ yearFirst: false });

/** The format in words, for the choice and the empty date field. */
export const DATE_PATTERN = { dayFirst: 'TT.MM.JJJJ', yearFirst: 'JJJJ-MM-TT' } as const;
export const datePattern = (): string => (dates.yearFirst ? DATE_PATTERN.yearFirst : DATE_PATTERN.dayFirst);
