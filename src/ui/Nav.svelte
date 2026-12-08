<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App, View } from '../lib/app.svelte';
  let { app }: { app: App } = $props();
  const items: { view: View; label: string; icon: 'list' | 'rule' | 'chart' | 'refund' | 'category' }[] = [
    { view: 'start', label: 'Umsätze', icon: 'list' },
    { view: 'categorize', label: 'Kategorisieren', icon: 'category' },
    { view: 'stats', label: 'Auswertung', icon: 'chart' },
    { view: 'cases', label: 'Erstattungen', icon: 'refund' },
    { view: 'rules', label: 'Regeln', icon: 'rule' },
  ];

  function go(view: View) {
    if (view === app.view) return;
    // The start view is the bottom of the history; other main views sit one entry above it.
    if (view === 'start') history.back();
    else {
      if (app.view === 'start') history.pushState({ view }, '');
      else history.replaceState({ view }, '');
      app.view = view;
    }
  }
</script>

<nav aria-label="Ansichten" inert={!!app.selection || !!app.sorting} class:off={!!app.selection || !!app.sorting}>
  {#each items as it, i (it.view)}
    <!-- Keys 1 to 5 switch the view on the PC (Vincent, 2026-12-07). -->
    <button title="{it.label} ({i + 1})" aria-keyshortcuts={String(i + 1)} class:active={app.view === it.view} aria-current={app.view === it.view ? 'page' : undefined} onclick={() => go(it.view)}>
      <span class="pill"><Icon name={it.icon} /></span>
      <span>{it.label}</span>
    </button>
  {/each}
</nav>

<style>
  /* During a selection or "Reihenfolge" the views stay where they are but can't be switched (the back gesture ends the
     mode first); the selection's bar covers them on the phone. */
  nav.off {
    opacity: 0.38;
  }
  nav {
    display: flex;
    justify-content: center;
    gap: 8px;
    background: var(--md-surface);
    max-width: 720px;
    margin: 0 auto;
    width: 100%;
    padding: 0 16px;
  }
  button {
    border: none;
    background: transparent;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: var(--md-touch);
    padding: 0 16px;
    font: var(--md-label-large);
    color: var(--md-on-surface-variant);
    border-bottom: 3px solid transparent;
  }
  button.active {
    color: var(--md-primary);
    border-bottom-color: var(--md-primary);
  }
  .pill :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
    display: block;
  }
  /* On the PC the tabs stay under the header while the page scrolls, so the view can always be switched (Vincent,
     2026-12-08; Material: tabs pinned to the top app bar). Its background reaches the window's edges. */
  @media (min-width: 600px) and (min-height: 480px) {
    nav {
      position: sticky;
      top: 64px;
      z-index: 1;
      box-shadow: 0 0 0 100vmax var(--md-surface);
      clip-path: inset(0 -100vmax);
    }
  }
  @media (max-width: 599px) {
    nav {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 2;
      max-width: none;
      height: calc(var(--nav-height) + env(safe-area-inset-bottom));
      padding: 12px 0 calc(16px + env(safe-area-inset-bottom));
      background: var(--md-surface-container);
      gap: 0;
    }
    /* Five labels at 16 px: each item as wide as its label, so none is cut; a very narrow phone hyphenates. */
    button {
      flex: 1 1 auto;
      min-width: 0;
      flex-direction: column;
      gap: 4px;
      padding: 0 2px;
      text-align: center;
      hyphens: auto;
      overflow-wrap: anywhere;
      border-bottom: none;
      color: var(--md-on-surface-variant);
    }
    button.active {
      color: var(--md-on-surface);
    }
    .pill {
      width: 64px;
      height: 32px;
      border-radius: var(--md-shape-full);
      display: grid;
      place-items: center;
    }
    button.active .pill {
      background: var(--md-secondary-container);
      color: var(--md-on-secondary-container);
    }
  }
</style>
