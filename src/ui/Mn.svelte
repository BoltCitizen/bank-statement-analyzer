<script lang="ts">
  /**
   * A button's label with its shortcut letter underlined (Vincent, 2026-12-07: the letter is part of the
   * word, desktop mnemonic, shown on the PC only). The button itself names the key in aria-keyshortcuts.
   */
  let { text, k }: { text: string; k: string } = $props();
  // The letter where a word starts if there is one ("Manuell _e_ntfernen"), else its first place; no letter, no mark.
  const i = $derived.by(() => {
    const low = text.toLowerCase();
    const key = k.toLowerCase();
    if (!key) return -1;
    for (let j = 0; j < low.length; j++) if (low[j] === key && (j === 0 || low[j - 1] === ' ')) return j;
    return low.indexOf(key);
  });
</script>

<!-- One element, so a flex button keeps the label as one word for screen readers and tests. A key the word lacks
     ("Kategorie", M since 2026-12-17) stands after it in brackets, as Windows does ("Kategorie (M)"), PC only. -->
<span>{#if i < 0 && k.length === 1}{text}<span class="mnx">&nbsp;(<span class="mn">{k}</span>)</span>{:else if i < 0}{text}{:else}{text.slice(0, i)}<span class="mn">{text.slice(i, i + 1)}</span>{text.slice(i + 1)}{/if}</span>
