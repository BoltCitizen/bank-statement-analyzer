<script lang="ts">
  import Icon from './Icon.svelte';
  import { info, type InfoRequest } from '../lib/info.svelte';
  /** The window behind an ⓘ: the phone's full screen, the dialogs' box on the PC, like the other sub-screens. */
  let { req }: { req: InfoRequest } = $props();
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="info-title" data-testid="info">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (info.req = null)}><Icon name="close" /></button>
    <h1 id="info-title">{req.title}</h1>
  </header>
  <div class="content">
    {#if req.intro}<p>{req.intro}</p>{/if}
    <dl>
      {#each req.items as it (it.term)}
        <dt>{it.term}</dt>
        <dd>{it.text}</dd>
      {/each}
    </dl>
  </div>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: var(--md-surface);
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 64px;
    padding: 0 16px 0 4px;
  }
  h1 {
    margin: 0;
    font: var(--md-title-large);
  }
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  p {
    margin: 0 0 16px;
  }
  dl {
    margin: 0;
  }
  dt {
    font: var(--md-title-medium);
    margin-top: 16px;
  }
  dt:first-child {
    margin-top: 0;
  }
  dd {
    margin: 4px 0 0;
    color: var(--md-on-surface-variant);
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
</style>
