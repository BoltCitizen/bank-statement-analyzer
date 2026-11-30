<script lang="ts">
  import type { App } from '../lib/app.svelte';
  let { app, testBuild }: { app: App; testBuild: boolean } = $props();
  let input = $state<HTMLInputElement>();
  let dir = $state<HTMLInputElement>();
  async function read(el: HTMLInputElement) {
    const files = [...(el.files ?? [])];
    el.value = '';
    await app.readMigration(files);
  }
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
<section class="box">
  <h2>Python-App</h2>
  {#if app.migrated}
    <p class="muted">Übernommen.</p>
  {:else}
    <p class="muted">Den Ordner der Python-App wählen, der input/, state/ und workspace/ enthält. Gelesen werden nur diese Dateien; nichts wird hochgeladen.</p>
    <div class="btns">
      <button class="btn filled" disabled={app.busy} onclick={() => dir?.click()}>Ordner wählen</button>
      <button class="btn" disabled={app.busy} onclick={() => input?.click()}>Einzelne Dateien</button>
    </div>
    <input bind:this={dir} type="file" webkitdirectory hidden data-testid="migration-folder" onchange={() => read(dir!)} />
    <input bind:this={input} type="file" multiple hidden data-testid="migration-input" onchange={() => read(input!)} />
  {/if}
</section>
<section class="box">
  <h2>App</h2>
  <div class="row"><span>Version</span><span class="num" data-testid="version">{__APP_VERSION__}</span></div>
  <div class="row"><span>Commit</span><span class="num">{__APP_COMMIT__}</span></div>
</section>
