<script lang="ts">
  import type { App } from '../lib/app.svelte';
  let { app, testBuild }: { app: App; testBuild: boolean } = $props();
  import { migrationFileKind, type MigrationFileKind } from '../lib/migration';
  type Kind = MigrationFileKind | 'unknown';
  // Files are picked one by one, never as a folder: the app never works in a folder with bank CSVs.
  let stateInput = $state<HTMLInputElement>();
  let statementInput = $state<HTMLInputElement>();
  let previousInput = $state<HTMLInputElement>();
  let picked = $state.raw<{ file: File; kind: Kind }[]>([]);
  const kindLabel: Record<Kind, string> = { state: 'Zustand', input: 'Auszug', previous: 'Älterer Auszug', unknown: 'Unbekannt' };
  function add(el: HTMLInputElement, kindOf: (name: string) => Kind) {
    const files = [...(el.files ?? [])];
    el.value = '';
    const next = picked.filter((p) => !files.some((f) => f.name === p.file.name));
    picked = [...next, ...files.map((file) => ({ file, kind: kindOf(file.name) }))];
  }
  async function check() {
    await app.readMigration(picked);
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
    <p class="muted">Die Dateien einzeln wählen, nie einen Ordner: alle Dateien aus state/ und workspace/category_results.csv der Python-App, dazu den Auszug, den sie geladen hatte. Nichts wird hochgeladen.</p>
    <div class="btns">
      <button class="btn" disabled={app.busy} onclick={() => stateInput?.click()}>Zustandsdateien</button>
      <button class="btn" disabled={app.busy} onclick={() => statementInput?.click()}>Auszug</button>
      <button class="btn" disabled={app.busy} onclick={() => previousInput?.click()}>Ältere Auszüge (optional)</button>
    </div>
    <input bind:this={stateInput} type="file" multiple accept=".csv,.toml,.json" hidden data-testid="migration-state"
      onchange={() => add(stateInput!, (n) => (migrationFileKind(n) === 'state' ? 'state' : 'unknown'))} />
    <input bind:this={statementInput} type="file" accept=".csv" hidden data-testid="migration-statement"
      onchange={() => add(statementInput!, () => 'input')} />
    <input bind:this={previousInput} type="file" multiple accept=".csv" hidden data-testid="migration-previous"
      onchange={() => add(previousInput!, () => 'previous')} />
    {#if picked.length}
      <ul class="picked" aria-label="Gewählte Dateien">
        {#each picked as p (p.file.name)}
          <li class="row" data-testid="migration-file"><span>{p.file.name}</span><span class="muted">{kindLabel[p.kind]}</span></li>
        {/each}
      </ul>
      <div class="btns">
        <button class="btn filled" disabled={app.busy} onclick={check}>Prüfen</button>
        <button class="btn" disabled={app.busy} onclick={() => (picked = [])}>Leeren</button>
      </div>
    {/if}
  {/if}
</section>
<section class="box">
  <h2>App</h2>
  <div class="row"><span>Version</span><span class="num" data-testid="version">{__APP_VERSION__}</span></div>
  <div class="row"><span>Commit</span><span class="num">{__APP_COMMIT__}</span></div>
</section>

<style>
  .picked {
    list-style: none;
    margin: 0;
    padding: 0;
  }
</style>
