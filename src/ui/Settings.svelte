<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import { groupCondition, type GroupColumn } from '../lib/group';
  import { whenLabel } from '../lib/rules/chips';
  let { app, testBuild }: { app: App; testBuild: boolean } = $props();
</script>

<section class="box">
  <h2>Gerät</h2>
  <div class="row"><span>Name</span><span>{app.deviceName}</span></div>
  <div class="row"><span>Datei</span><span class="num">log/{app.device}.jsonl</span></div>
</section>
<section class="box">
  <h2>Datenordner</h2>
  <div class="row"><span>Ordner</span><span>{app.folderName}</span></div>
  {#if !testBuild}
    <button class="btn" onclick={() => app.pickFolder()}>Ordner wechseln</button>
  {/if}
</section>
{#if app.groupIgnored.size}
  <section class="box" aria-label="Nie gruppieren">
    <h2>Nie gruppieren</h2>
    <div class="chips">
      {#each [...app.groupIgnored.values()] as g (g.column + g.value)}
        {@const label = whenLabel(groupCondition(g.column as GroupColumn, g.value))}
        <span class="chip" data-testid="ignored">
          <span>{label}</span>
          <button class="icon-btn" aria-label="Entfernen: {label}" disabled={app.busy} onclick={() => app.unignoreGroup(g.column, g.value)}><Icon name="delete" /></button>
        </span>
      {/each}
    </div>
  </section>
{/if}
<section class="box">
  <h2>App</h2>
  <div class="row"><span>Version</span><span class="num" data-testid="version">{__APP_VERSION__}</span></div>
  <div class="row"><span>Erstellt</span><span class="num" data-testid="built">{__APP_BUILT__}</span></div>
  <div class="row"><span>Commit</span><span class="num">{__APP_COMMIT__}</span></div>
</section>

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding-left: 12px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline);
    font: var(--md-label-large);
  }
</style>
