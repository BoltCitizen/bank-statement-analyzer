<script lang="ts">
  /**
   * A button's label with its shortcut letter underlined (Vincent, 2026-12-07: the letter is part of the
   * word, desktop mnemonic, shown on the PC only). The button itself names the key in aria-keyshortcuts.
   */
  let { text, k }: { text: string; k: string } = $props();
  const i = $derived(text.toLowerCase().indexOf(k.toLowerCase()));
</script>

<!-- One element, so a flex button keeps the label as one word for screen readers and tests. -->
<span>{#if i < 0}{text}{:else}{text.slice(0, i)}<span class="mn">{text.slice(i, i + 1)}</span>{text.slice(i + 1)}{/if}</span>
