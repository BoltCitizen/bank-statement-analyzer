<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import { GROUP_COLUMNS, groupColumnsOf, groupCondition, type GroupColumn } from '../lib/group';
  import { whenLabel } from '../lib/rules/chips';
  import CondText from './CondText.svelte';
  import { renderNode } from '../lib/rules/parse';
  import { SUGGESTION_OP } from '../lib/suggest';
  import type { TextField } from '../lib/rules/ast';
  // A "Nie vorschlagen" fragment as the condition it kept out of proposals (stored casefolded, as the Python app did).
  function excluded(key: string): string {
    const i = key.indexOf('\u001f');
    const field = key.slice(0, i);
    return renderNode({ kind: 'text', field: field as TextField, op: SUGGESTION_OP.get(field) ?? 'contains', value: key.slice(i + 1) });
  }
  let { app, testBuild }: { app: App; testBuild: boolean } = $props();
  let input = $state<HTMLInputElement>();
  async function read() {
    const files = [...(input!.files ?? [])];
    input!.value = '';
    await app.readMigration(files);
  }
  // At least one column stays on.
  function toggleColumn(column: GroupColumn) {
    const on = new Set(app.groupSettings.columns);
    if (on.has(column)) on.delete(column);
    else on.add(column);
    if (on.size) app.setGroupColumns(groupColumnsOf(on));
  }
</script>

<section class="box">
  <h2>Gerät</h2>
  <div class="row pair"><span>Name</span><span>{app.deviceName}</span></div>
  <div class="row pair"><span>Datei</span><span class="num">log/{app.device}.jsonl</span></div>
</section>
<section class="box">
  <h2>Datenordner</h2>
  <div class="row pair"><span>Ordner</span><span>{app.folderName}</span></div>
  {#if !testBuild}
    <button class="btn" onclick={() => app.pickFolder()}>Ordner wechseln</button>
  {/if}
</section>
<section class="box" aria-label="Gruppieren nach">
  <h2>Gruppieren nach</h2>
  <p class="muted">Kategorisieren bildet Gruppen nur aus diesen Spalten.</p>
  <div class="chips">
    {#each GROUP_COLUMNS as c (c.column)}
      {@const on = app.groupSettings.columns.includes(c.column)}
      <button
        class="chip toggle"
        class:on
        aria-pressed={on}
        disabled={app.busy || (on && app.groupSettings.columns.length === 1)}
        onclick={() => toggleColumn(c.column)}>{c.column}</button
      >
    {/each}
  </div>
</section>
<section class="box" aria-label="Neue Regel">
  <h2>Neue Regel</h2>
  <div class="switchrow">
    <span id="rule-umsatztyp">Umsatztyp vorschlagen</span>
    <button
      class="switch"
      role="switch"
      aria-checked={app.groupSettings.ruleUmsatztyp}
      aria-labelledby="rule-umsatztyp"
      disabled={app.busy}
      onclick={() => app.setRuleUmsatztyp(!app.groupSettings.ruleUmsatztyp)}><span class="handle"></span></button
    >
  </div>
  <p class="muted">Aus: Der Vorschlag lässt den Umsatztyp weg. In die Regel nehmen kannst du ihn immer selbst.</p>
</section>
{#if app.groupIgnored.size}
  <section class="box" aria-label="Nie gruppieren">
    <h2>Nie gruppieren</h2>
    <div class="chips">
      {#each [...app.groupIgnored.values()] as g (g.column + g.value)}
        {@const label = whenLabel(groupCondition(g.column as GroupColumn, g.value))}
        <span class="chip" data-testid="ignored">
          <CondText when={groupCondition(g.column as GroupColumn, g.value)} />
          <button class="icon-btn" aria-label="Löschen: {label}" disabled={app.busy} onclick={() => app.unignoreGroup(g.column, g.value)}><Icon name="delete" /></button>
        </span>
      {/each}
    </div>
  </section>
{/if}
{#if app.exclusions.size}
  <!-- "Nie vorschlagen" (Bereinigen, "Regel möglich"): never proposed again, also not in a new rule's condition. -->
  <section class="box" aria-label="Nie vorschlagen">
    <h2>Nie vorschlagen</h2>
    <div class="chips">
      {#each [...app.exclusions] as key (key)}
        {@const when = excluded(key)}
        <span class="chip" data-testid="excluded">
          <CondText {when} />
          <button class="icon-btn" aria-label="Löschen: {whenLabel(when)}" disabled={app.busy} onclick={() => app.deleteExclusion(key)}><Icon name="delete" /></button>
        </span>
      {/each}
    </div>
  </section>
{/if}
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
  <div class="row pair"><span>Version</span><span class="num" data-testid="version">{__APP_VERSION__}</span></div>
  <div class="row pair"><span>Erstellt</span><span class="num" data-testid="built">{__APP_BUILT__}</span></div>
  <div class="row pair"><span>Commit</span><span class="num">{__APP_COMMIT__}</span></div>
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
  .toggle {
    min-height: 32px;
    padding: 0 12px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .toggle.on {
    border-color: transparent;
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }
  .toggle:disabled {
    cursor: default;
  }
  p {
    margin: 0;
  }
  .steps {
    margin: 0;
    padding-left: 20px;
  }
</style>
