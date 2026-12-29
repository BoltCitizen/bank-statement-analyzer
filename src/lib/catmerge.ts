/**
 * "Zusammenführen" of two categories (Vincent, 2026-12-08: "alle, die jetzt bei Geschenke sind, zu Mischwaren
 * hinzufügen"): where every category at or below the source goes. The source goes into the target; a sub-category of
 * the source goes into the target's sub-category of the same Name if there is one (and so on further down), else it
 * comes new below the target with its own sub-categories, like "Verschieben".
 */
import { levelOf } from './categorynumbers';
import { CATEGORY_SEP, categoryKey, joinCategory } from './names';

export interface MergePlan {
  /** Every category at or below the source (as the numbers name it) → its path afterwards. */
  paths: Map<string, string>;
  /** The ones that go into a category that is there already (the source among them); the others come new. */
  into: Set<string>;
}

/** Whether c is path or lies below it. */
export const within = (c: string | null | undefined, path: string): boolean => !!c && (c === path || c.startsWith(path + CATEGORY_SEP));

/**
 * Where every category at or below source goes when it is merged into target. numbers: every category and level with
 * its full number (app.categoryNumbers). The caller checks that target exists and lies outside source.
 */
export function mergePlan(numbers: ReadonlyMap<string, string>, source: string, target: string): MergePlan {
  const plan: MergePlan = { paths: new Map(), into: new Set() };
  // What stays: every category outside the source, found by key, so its spelling is kept.
  const stay = new Map<string, string>();
  for (const c of numbers.keys()) if (!within(c, source)) stay.set(categoryKey(c), c);
  const merge = (s: string, t: string) => {
    plan.paths.set(s, t);
    plan.into.add(s);
    for (const c of levelOf(numbers, s)) {
      const next = joinCategory(t, c.split(CATEGORY_SEP).at(-1)!);
      const there = stay.get(categoryKey(next));
      if (there) {
        merge(c, there);
        continue;
      }
      for (const d of numbers.keys()) if (within(d, c)) plan.paths.set(d, next + d.slice(c.length));
    }
  };
  merge(source, target);
  return plan;
}
