/**
 * "Zusammenführen" of two categories (Vincent, 2026-12-08: "alle, die jetzt bei Geschenke sind, zu Mischwaren
 * hinzufügen"): where every category at or below the source goes. The source goes into the target; a sub-category of
 * the source goes into the target's sub-category of the same Name if there is one (and so on further down), else it
 * comes new below the target with its own sub-categories, like "Verschieben", and gets the lowest free number there.
 */
import { levelOf } from './categorynumbers';
import { CATEGORY_SEP, categoryKey, joinCategory } from './names';

export interface MergePlan {
  /** Every category at or below the source (as the numbers name it) → its path afterwards. */
  paths: Map<string, string>;
  /** The ones that go into a category that is there already (the source among them); the others come new. */
  into: Set<string>;
  /** The own number of every category that comes new, by its new path (sub-categories of a new one keep theirs). */
  numbers: Map<string, number>;
}

/** Whether c is path or lies below it. */
export const within = (c: string | null | undefined, path: string): boolean => !!c && (c === path || c.startsWith(path + CATEGORY_SEP));

/** A category's own number on its level (the last part of "1.2"). */
const local = (numbers: ReadonlyMap<string, string>, path: string): number => Number(numbers.get(path)?.split('.').at(-1) ?? 0);

/**
 * Where every category at or below source goes when it is merged into target. numbers: every category and level with
 * its full number (app.categoryNumbers). The caller checks that target exists and lies outside source.
 */
export function mergePlan(numbers: ReadonlyMap<string, string>, source: string, target: string): MergePlan {
  const plan: MergePlan = { paths: new Map(), into: new Set(), numbers: new Map() };
  // What stays: every category outside the source, found by key, so its spelling is kept.
  const stay = new Map<string, string>();
  for (const c of numbers.keys()) if (!within(c, source)) stay.set(categoryKey(c), c);
  const merge = (s: string, t: string) => {
    plan.paths.set(s, t);
    plan.into.add(s);
    // The numbers the target's level has, without the source's own categories, which all go away.
    const used = new Set(levelOf(numbers, t).filter((c) => !within(c, source)).map((c) => local(numbers, c)));
    for (const c of levelOf(numbers, s)) {
      const next = joinCategory(t, c.split(CATEGORY_SEP).at(-1)!);
      const there = stay.get(categoryKey(next));
      if (there) {
        merge(c, there);
        continue;
      }
      let n = 1;
      while (used.has(n)) n++;
      used.add(n);
      for (const d of numbers.keys()) {
        if (!within(d, c)) continue;
        const moved = next + d.slice(c.length);
        plan.paths.set(d, moved);
        plan.numbers.set(moved, d === c ? n : local(numbers, d));
      }
    }
  };
  merge(source, target);
  return plan;
}
