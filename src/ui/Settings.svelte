<script lang="ts">
  import type { App } from '../lib/app.svelte';
  let { app, testBuild }: { app: App; testBuild: boolean } = $props();
  let input = $state<HTMLInputElement>();
  async function read() {
    const files = [...(input!.files ?? [])];
    input!.value = '';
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
    <ol class="muted steps">
      <li>Alle Kontoauszüge (CSV) über „Importieren“ einlesen.</li>
      <li>Hier alle Dateien aus dem Ordner state/ der Python-App wählen. Nötig sind manual_categories.csv und rules.toml.</li>
    </ol>
    <button class="btn filled" disabled={app.busy} onclick={() => input?.click()}>Zustandsdateien wählen</button>
    <input bind:this={input} type="file" multiple accept=".csv,.toml,.json" hidden data-testid="migration-state" onchange={read} />
  {/if}
</section>
<section class="box">
  <h2>App</h2>
  <div class="row"><span>Version</span><span class="num" data-testid="version">{__APP_VERSION__}</span></div>
  <div class="row"><span>Erstellt</span><span class="num" data-testid="built">{__APP_BUILT__}</span></div>
  <div class="row"><span>Commit</span><span class="num">{__APP_COMMIT__}</span></div>
</section>

<style>
  .steps {
    margin: 0;
    padding-left: 20px;
  }
</style>
