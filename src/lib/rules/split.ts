import type { NewEntry, RuleEntry, RuleSplitPart } from '../log/types';

/**
 * "Aufteilen per Regel" (Vincent, 2026-12-20): a rule matches the whole transaction as every rule does, and when it has
 * a split, its consequence is that the transaction lists as parts: one per split part, then the rest. Each part has
 * its own category, Kommentar and Nachverfolgen; the rest has the rule's own. The rule always splits, also when a part
 * is 0 € or the rest has the other sign (Vincent: "Die Regel führt immer aus"; a 0 € part stays visible). Rules never
 * match parts (evaluate.ts), and a manual split or a manual category on the whole transaction wins over the rule.
 * When the rule no longer splits a transaction (deleted, changed, another rule decides, a manual category), the
 * split goes, and whatever was set on its parts goes with it in the same step (Vincent, Frage 3 B; DataFolder.write,
 * vanishedRepairs). Changing the parts by hand ("Aufteilung bearbeiten") makes a manual split of them (Vincent "2 A").
 */

/** The values a part takes from its rule: the rest has the rule's own. */
export interface RulePartSpec {
  rule: string;
  category: string | null;
  note: string;
  followUp: string;
}

/** Whether the rule splits what it decides. */
export const splits = (r: Pick<RuleEntry, 'split'>): boolean => !!r.split?.length;

/**
 * A part of a rule's split has an id of its own, made of the transaction's, the rule's and the part's own number
 * (`RuleSplitPart.id`, else its place from 1), the rest "rest": so a manual category or Kommentar on a part stays when
 * the rule gains or loses another part (Vincent, 2026-12-20: "wenn die Regel den 5. Teilbetrag löscht, bleiben alle
 * manuellen Kategorisierungen und Kommentare an Teilbetrag 1 bis 4 dran").
 */
export const rulePartId = (tx: string, rule: string, n: number | 'rest'): string => `${tx}~${rule}~${n}`;

/** The part numbers of a rule's split, the rest last. */
export const partKeys = (r: Pick<RuleEntry, 'split'>): (number | 'rest')[] => [...(r.split ?? []).map((p, i) => p.id ?? i + 1), 'rest'];

/** Gives every part a number of its own; new ones get one never held by a part of `before`. */
export function numberParts(split: readonly RuleSplitPart[], before: readonly RuleSplitPart[] = []): RuleSplitPart[] {
  let next = Math.max(0, ...before.map((p, i) => p.id ?? i + 1), ...split.map((p) => p.id ?? 0)) + 1;
  return split.map((p) => (p.id !== undefined ? p : { id: next++, ...p }));
}

/** Each part's amount for a transaction of `total` cents: fixed ones as given, shares rounded to the cent, the rest last. */
export function partCents(split: readonly RuleSplitPart[], total: number): number[] {
  const own = split.map((p) => (p.cents !== undefined ? p.cents : Math.round((total * (p.pct ?? 0)) / 100)));
  return [...own, total - own.reduce((a, c) => a + c, 0)];
}

/** The category, Kommentar and Nachverfolgen of each part (the rest last, with the rule's own). */
export function partSpecs(r: RuleEntry): RulePartSpec[] {
  return [
    ...(r.split ?? []).map((p) => ({ rule: r.rule, category: p.category || null, note: p.note?.trim() ?? '', followUp: p.followUp?.trim() ?? '' })),
    { rule: r.rule, category: r.category || null, note: r.note?.trim() ?? '', followUp: r.followUp?.trim() ?? '' },
  ];
}

/** Every category a rule gives: its own (the rest's) and its parts'. */
export function ruleCategories(r: Pick<RuleEntry, 'category' | 'split'>): string[] {
  return [r.category, ...(r.split ?? []).flatMap((p) => (p.category ? [p.category] : []))].filter(Boolean);
}

/** The rule with every category it gives passed through `fn`. */
export function mapRuleCategories(r: RuleEntry, fn: (c: string) => string): RuleEntry {
  return { ...r, category: r.category ? fn(r.category) : r.category, ...(r.split ? { split: r.split.map((p) => (p.category ? { ...p, category: fn(p.category) } : p)) } : {}) };
}

/** A rule's log line as it is, with every field it has (its split too), changed by `patch`. */
export function ruleLine(r: RuleEntry, patch: Partial<Pick<RuleEntry, 'pos' | 'deleted' | 'category' | 'split'>> = {}): NewEntry {
  const x = { ...r, ...patch };
  return {
    type: 'rule',
    rule: x.rule,
    when: x.when,
    category: x.category,
    comment: x.comment,
    ...(x.note ? { note: x.note } : {}),
    ...(x.followUp ? { followUp: x.followUp } : {}),
    ...(x.split?.length ? { split: x.split } : {}),
    pos: x.pos,
    ...(x.deleted ? { deleted: true } : {}),
  };
}
