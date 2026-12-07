<script lang="ts">
  /**
   * A rule condition or group Kriterium as text, the same everywhere (Vincent, 2026-12-07):
   * field and comparison in the secondary colour, the values (texts in quotes) highlighted.
   * "big": the group's headline, where the value is one step larger.
   */
  import { whenParts } from '../lib/rules/chips';
  let { when, big = false }: { when: string; big?: boolean } = $props();
  const parts = $derived(whenParts(when));
</script>

<span class="cond" class:big>{#each parts as p, i (i)}<span class:value={p.value} class:rest={!p.value}>{p.text}</span>{/each}</span>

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
</style>
