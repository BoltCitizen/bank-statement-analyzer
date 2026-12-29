<script lang="ts">
  /**
   * A rule condition or group Kriterium as text, the same everywhere (Vincent, 2026-12-07):
   * field and comparison in the secondary colour, the values (texts in quotes) highlighted.
   * "big": the group's headline, where the value is one step larger.
   * "marks": the parts joined by UND (their index) that differ from another rule ("Bereinigen", Vincent 2026-12-09), filled.
   */
  import { toTokens, whenParts, WORD_LABELS, type LabelPart } from '../lib/rules/chips';
  import { partsOf } from '../lib/rules/cleanup';
  import { parseCondition, renderNode } from '../lib/rules/parse';
  let { when, big = false, marks }: { when: string; big?: boolean; marks?: Set<number> } = $props();

  type Piece = { parts: LabelPart[]; mark: boolean };
  const pieces = $derived.by<Piece[]>(() => {
    if (!marks?.size) return [{ parts: whenParts(when), mark: false }];
    let items;
    try {
      items = partsOf(parseCondition(when));
    } catch {
      return [{ parts: whenParts(when), mark: false }];
    }
    return items.map((n, i) => {
      const text = renderNode(n);
      // A part that is more than one chip keeps its brackets, as in the whole condition.
      const own = whenParts(text);
      const parts = toTokens(text).length > 1 && (n.kind === 'and' || n.kind === 'or') ? [{ text: '(' }, ...own, { text: ')' }] : own;
      return { parts, mark: marks.has(i) };
    });
  });
</script>

<span class="cond" class:big
  >{#each pieces as piece, k (k)}{#if k}<span class="rest">{` ${WORD_LABELS.and} `}</span>{/if}<span class:diff={piece.mark}
      >{#each piece.parts as p, i (i)}<span class:value={p.value} class:rest={!p.value}>{p.text}</span>{/each}</span
    >{/each}</span
>

<style>
  .cond {
    overflow-wrap: anywhere;
  }
  .rest {
    color: var(--md-on-surface-variant);
  }
  .value {
    color: var(--md-primary);
    font-weight: 500;
  }
  .big .rest {
    font: var(--md-body-large);
  }
  .big .value {
    font: var(--text-key);
  }
  /* What differs from the other rules of a group in "Bereinigen" (the same colour as a differing cell). */
  .diff {
    background: var(--diff-bg);
    box-shadow: var(--diff-ring);
    border-radius: 4px;
    padding: 0 2px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
  .diff .rest,
  .diff .value {
    color: var(--md-on-surface);
  }
</style>
