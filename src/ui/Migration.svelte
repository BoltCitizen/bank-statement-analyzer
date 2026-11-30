<script lang="ts">
  import type { App } from '../lib/app.svelte';
  let { app }: { app: App } = $props();
  const m = $derived(app.pendingMigration!);
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="migration-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => app.cancelMigration()}>✕</button>
    <h1 id="migration-title">Python-App übernehmen</h1>
  </header>
  <div class="content">
    {#if m.differences.length}
      <section class="box problems" role="alert">
        <h2>Nicht übernehmbar</h2>
        <ul>
          {#each m.differences as d, i (i)}
            <li>{d}</li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if m.lines.length}
      <section class="box" aria-label="Vergleich">
        <div class="line head muted"><span></span><span>Python</span><span>App</span></div>
        {#each m.lines as l (l.label)}
          <div class="line" data-testid="migration-line" class:bad={!l.ok}>
            <span>{l.ok ? '' : '✗ '}{l.label}</span>
            <span class="num">{l.python}</span>
            <span class="num">{l.app}</span>
          </div>
        {/each}
      </section>
    {/if}
    {#if m.summary.length}
      <section class="box">
        {#each m.summary as s, i (i)}
          <p>{s}</p>
        {/each}
      </section>
    {/if}
  </div>
  <footer>
    <button class="btn filled" disabled={m.differences.length > 0 || app.busy} onclick={() => app.finishMigration()}>Übernehmen</button>
  </footer>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    z-index: 10;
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
  h2 {
    margin: 0;
  }
  p {
    margin: 0;
  }
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .problems {
    background: var(--md-error-container);
    color: var(--md-on-error-container);
  }
  .problems ul {
    margin: 0;
    padding-left: 20px;
  }
  .line {
    display: grid;
    grid-template-columns: 1fr auto auto;
    gap: 16px;
    padding: 4px 0;
  }
  .line .num {
    text-align: right;
    min-width: 7ch;
  }
  .bad {
    color: var(--md-error);
  }
  footer {
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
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
