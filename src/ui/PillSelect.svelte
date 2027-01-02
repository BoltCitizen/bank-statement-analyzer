<script lang="ts" generics="T extends string">
  import Icon from './Icon.svelte';
  /**
   * A drop-down in a row of buttons (Kategorien's bar, Vincent 2026-12-22: "teilweise sehr große Kästen, die sind eckig,
   * dann rund"): as high and round as the buttons beside it, its name inside before the value. In a form a drop-down
   * stays a field (`.field select`). It is as wide as its longest option, so choosing moves nothing.
   */
  let { label, options, value = $bindable(), testid, disabled = false }: { label: string; options: readonly (readonly [T, string])[]; value: T; testid: string; disabled?: boolean } = $props();
  let labelW = $state(0);
</script>

<!-- The select fills the whole pill, so a click on the name or the arrow opens it too. -->
<label class="pill" class:disabled>
  <span class="name" bind:offsetWidth={labelW}>{label}</span>
  <select bind:value {disabled} data-testid={testid} style:padding-left="{labelW + 24}px">
    {#each options as [v, text] (v)}<option value={v}>{text}</option>{/each}
  </select>
  <Icon name="expand" />
</label>

<style>
  .pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    font: var(--md-label-large);
  }
  .name {
    position: absolute;
    left: 16px;
    color: var(--md-on-surface-variant);
    pointer-events: none;
  }
  select {
    appearance: none;
    max-width: 100%;
    min-height: var(--md-button-height);
    padding: 0 32px 0 0;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-full);
    background: transparent;
    font: inherit;
    color: inherit;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .disabled {
    opacity: 0.38;
  }
  .disabled select {
    opacity: 1;
    cursor: default;
  }
  select:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
  }
  option {
    background: var(--md-surface-container-high);
  }
  .pill :global(svg) {
    position: absolute;
    right: 8px;
    width: 24px;
    height: 24px;
    fill: currentColor;
    pointer-events: none;
  }
</style>
