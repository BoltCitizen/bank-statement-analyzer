<script module lang="ts">
  // Back from a sub-page, Einstellungen stands where it was left, with the focus on the row that opened it.
  let back: { y: number; main: number; view: string } | null = null;
</script>

<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { App } from '../lib/app.svelte';
  import Icon from './Icon.svelte';
  import { GROUP_COLUMNS, groupColumnsOf, type GroupColumn } from '../lib/group';
  import { neverGroupItems } from '../lib/never';
  import { DATE_PATTERN, dates } from '../lib/dates.svelte';
  import { DEFAULT_SUGGEST_MIN, parseSuggestMin } from '../lib/suggest';
  import { showBuilt } from '../lib/format';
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
  // From how many transactions "Regel möglich" proposes a rule (Vincent, 2027-01-02: "in den Einstellungen einen
  // Mindestwert, Default 10"). Empty: the default, in grey. Saved on leaving the field or Enter, so typing is one step; what is
  // no number stays and says so.
  const storedMin = $derived(app.groupSettings.suggestMin?.toString() ?? '');
  let minText = $derived(storedMin);
  const min = $derived(parseSuggestMin(minText));
  function saveMin() {
    if (min === undefined) return;
    minText = min?.toString() ?? '';
    void app.setSuggestMin(min);
  }
  // The back gesture leaves the page without leaving the field first.
  onDestroy(saveMin);
  // "Nie gruppieren" and "Nie vorschlagen" are pages of their own (Vincent, 2026-12-11), each opened from a row at the
  // end of the box it belongs to; greyed out while it has no entries.
  const neverGroup = $derived(neverGroupItems(app.groupIgnored).length);
  function open(view: 'neverGroup' | 'neverSuggest') {
    // The phone scrolls the window, the PC main (Vincent, 2026-12-11): both come back.
    back = { y: window.scrollY, main: document.querySelector('main')?.scrollTop ?? 0, view };
    history.pushState({ view }, '');
    app.view = view;
  }
  onMount(() => {
    if (!back) return;
    const { y, main, view } = back;
    back = null;
    window.scrollTo(0, y);
    document.querySelector('main')?.scrollTo(0, main);
    document.querySelector<HTMLElement>(`[data-testid="${view}-link"]`)?.focus({ preventScroll: true });
  });
</script>

{#snippet link(view: 'neverGroup' | 'neverSuggest', label: string, count: number)}
  <div class="linkrow">
    <button class="row pair link" data-testid="{view}-link" disabled={!count} onclick={() => open(view)}>
      <span>{label}</span>
      <span class="value"><span class="num">{count}</span><Icon name="right" /></span>
    </button>
  </div>
{/snippet}

<!-- On top: switched back and forth, so it is two taps from every view (Vincent, 2026-12-27: "relativ schnell"). -->
<section class="box">
  <h2 id="date-format">Datumsformat</h2>
  <div class="btns" role="radiogroup" aria-labelledby="date-format">
    {#each [[false, DATE_PATTERN.dayFirst], [true, DATE_PATTERN.yearFirst]] as const as [v, label] (label)}
      <button class="btn" class:filled={dates.yearFirst === v} role="radio" aria-checked={dates.yearFirst === v} onclick={() => app.setYearFirst(v)}>{label}</button>
    {/each}
  </div>
</section>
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
  {@render link('neverGroup', 'Nie gruppieren', neverGroup)}
</section>
<section class="box" aria-label="Neue Regel">
  <h2>Neue Regel</h2>
  <!-- Label and switch together, like the switches "Vorgang" and "Abgeschlossen" (label and value stay together). -->
  <div class="row pair">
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
  <div class="amount">
    <label for="suggest-min">„Regel möglich“ ab</label>
    <input
      id="suggest-min"
      class="count num"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      placeholder={String(DEFAULT_SUGGEST_MIN)}
      aria-invalid={min === undefined}
      aria-describedby="suggest-unit suggest-help"
      bind:value={minText}
      onchange={saveMin}
      onkeydown={(e) => e.key === 'Enter' && saveMin()}
    />
    <span id="suggest-unit">Umsätzen</span>
  </div>
  <!-- Both stand in the same place, so nothing below moves when one takes the other's. -->
  <div class="swap" id="suggest-help" role="status">
    <p class="muted" class:gone={min === undefined}>So viele manuell kategorisierte Umsätze mit gleicher Kategorie muss eine Regel treffen, damit Bereinigen sie vorschlägt. Leer heißt: {DEFAULT_SUGGEST_MIN}.</p>
    <p class="wrong" class:gone={min !== undefined}>Keine ganze Zahl ab 1, wird nicht angewendet.</p>
  </div>
  {@render link('neverSuggest', 'Nie vorschlagen', app.exclusions.size)}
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
  <div class="row pair"><span>Version</span><span class="num" data-testid="version">{__APP_VERSION__}</span></div>
  <div class="row pair"><span>Erstellt</span><span class="num" data-testid="built">{showBuilt(__APP_BUILT__)}</span></div>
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
  /* A number within its sentence, as "Letzte 3 Monate" in Zeitraum. */
  .amount {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .count {
    width: 4.5rem;
    min-height: 48px;
    padding: 0 12px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    background: transparent;
    font: inherit;
    color: inherit;
  }
  .count[aria-invalid='true'] {
    border-color: var(--md-error);
  }
  .count:focus {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
  }
  .swap {
    display: grid;
  }
  .swap > p {
    grid-area: 1 / 1;
  }
  .gone {
    visibility: hidden;
  }
  .wrong {
    color: var(--md-error);
  }
  /* A row that opens a page of its own (Material list item with a chevron), at the end of its box. */
  .linkrow {
    margin: 0 -16px -16px;
    padding: 0 16px;
    border-top: 1px solid var(--md-outline-variant);
  }
  .link {
    width: 100%;
    min-height: 56px;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .link:disabled {
    cursor: default;
    opacity: 0.38;
  }
  .link:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: -2px;
  }
  .value {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--md-on-surface-variant);
  }
  .value :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  .steps {
    margin: 0;
    padding-left: 20px;
  }
</style>
