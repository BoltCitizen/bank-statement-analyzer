<script lang="ts">
  import DateField from './DateField.svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { MEASURES, computeStats, lastMonthsPeriod, measureValue, period, rangePeriod, wholeYears, type Measure, type Period, type PeriodKind, type StatRow } from '../lib/stats';
  import { CPI_SERIES, deflator, latestMonth, monthLabel } from '../lib/cpi';
  import { EXPORT_FORMATS, exportFile, statsSheet, type ExportFormat } from '../lib/export';
  import SelectionBar from './SelectionBar.svelte';
  import StatCategory from './StatCategory.svelte';
  import { formatCents, formatDate, formatPercent } from '../lib/format';
  let { app }: { app: App } = $props();

  // Per-device view state; the browser may refuse storage, then it is just not remembered.
  const KEY = 'bsa.stats';
  function load(): { expanded?: string[]; real?: boolean; measure?: Measure; years?: number } {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '{}');
    } catch {
      return {};
    }
  }
  const saved = load();

  let kind = $state<PeriodKind>('month');
  let step = $state(0);
  let from = $state('');
  let to = $state('');
  /** Categories whose sub-categories are shown. */
  let expanded = $state<Set<string>>(new Set(saved.expanded ?? []));
  let real = $state(!!saved.real);
  // What the list shows per category (Vincent, 2026-12-08): Gesamt, per year, month, week or day, or a share.
  let measure = $state<Measure>(MEASURES.some(([m]) => m === saved.measure) ? saved.measure! : 'total');
  // "Letzte x Jahre" (Vincent, 2026-12-08): whole years, so every season counts once; 5 unless he typed another number.
  let years = $state(Number.isInteger(saved.years) && saved.years! >= 1 ? saved.years! : 5);
  let help = $state(false);
  let exported = $state<ExportFormat | null>(null);
  let cpiInput = $state<HTMLInputElement>();

  $effect(() => {
    const value = JSON.stringify({ expanded: [...expanded], real, measure, years });
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // not remembered
    }
  });

  // Periods count from the newest booking, so the first view is never empty because a month just began.
  const anchor = $derived(app.transactions[0]?.date ?? new Date().toISOString().slice(0, 10));
  // Only periods with bookings can be chosen (Vincent, 2026-12-08): the dates stay between the first and the last
  // booking, and Davor / Danach stop at the period holding the first or the last one.
  const first = $derived(app.transactions.at(-1)?.date ?? anchor);
  const last = $derived(anchor);
  const clamp = (d: string) => (d < first ? first : d > last ? last : d);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  // Full months up to the last full one (or the newest booking's month); with less data, the whole years there are.
  const haveYears = $derived(wholeYears(first, anchor, today));
  const usedYears = $derived(Math.min(Math.max(1, Math.floor(years) || 1), haveYears));
  const p = $derived<Period>(
    kind === 'range' ? rangePeriod(from || anchor, to || anchor, step) : kind === 'last' ? lastMonthsPeriod(12 * usedYears, anchor, today, step) : period(kind, anchor, step),
  );
  const dots = (iso: string | null) => (iso ? iso.split('-').reverse().join('.') : '');
  const ref = $derived(latestMonth(app.cpi));
  const stats = $derived(computeStats(app.transactions, app.effective, p, undefined, real && ref ? deflator(app.cpi, ref) : undefined));
  // Each shown row with the category above it (null at the top), for "% der Oberkategorie".
  const visible = $derived.by(() => {
    const out: { r: StatRow; parent: StatRow | null }[] = [];
    const walk = (rows: StatRow[], parent: StatRow | null) => {
      for (const r of rows) {
        out.push({ r, parent });
        if (expanded.has(r.path)) walk(r.children, r);
      }
    };
    walk(stats.rows, null);
    return out;
  });
  const measureLabel = $derived(MEASURES.find(([m]) => m === measure)![1]);
  function shown(r: StatRow, parent: StatRow | null): string {
    const v = measureValue(r, parent, stats, measure);
    if (v === null) return '–';
    return measure === 'parent' || measure === 'share' ? formatPercent(v) : formatCents(v);
  }

  function choose(k: PeriodKind) {
    if (k === 'range' && kind !== 'range') {
      // Starts from the period shown; "Alles" from the first to the last booking.
      const dates = app.transactions.map((t) => t.date);
      from = p.from ?? dates.at(-1) ?? anchor;
      to = p.to ?? dates[0] ?? anchor;
    }
    kind = k;
    step = 0;
  }
  function setRange(which: 'from' | 'to', value: string) {
    if (!value) return;
    // The dates typed count from the period shown now.
    from = p.from ?? from;
    to = p.to ?? to;
    if (which === 'from') from = clamp(value);
    else to = clamp(value);
    step = 0;
  }
  function toggle(set: Set<string>, path: string): Set<string> {
    const next = new Set(set);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  }
  function download(format: ExportFormat) {
    const mode = real && ref ? `Real, in Preisen von ${monthLabel(ref)}${stats.estimated ? ' (teils geschätzt)' : ''}` : 'Nominal';
    const blob = exportFile(statsSheet(stats, mode), format);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    // Chrome drops a file name with an en dash, so only letters, digits, dots and hyphens stay.
    a.download = `Statistik ${p.label.replace(/–/g, '-').replace(/[^\p{L}\p{N}.-]+/gu, ' ').trim()}.${format}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    exported = format;
    setTimeout(() => exported === format && (exported = null), 2000);
  }
  async function importCpi() {
    const file = cpiInput?.files?.[0];
    if (cpiInput) cpiInput.value = '';
    if (file) await app.importCpi(file);
  }
  const kinds: [PeriodKind, string][] = [
    ['month', 'Monat'],
    ['year', 'Jahr'],
    ['last', 'Letzte'],
    ['range', 'Zeitraum'],
    ['all', 'Alles'],
  ];

  // A category's bookings open on their own screen (app.statOpen holds the row's key, as in the list below).
  const rowKey = (r: StatRow) => (r.rest ? '\u0000' : '') + r.path;
  const opened = $derived.by(() => {
    if (!app.statOpen) return null;
    const find = (rows: StatRow[]): StatRow | null => {
      for (const r of rows) {
        if (rowKey(r) === app.statOpen) return r;
        const hit = find(r.children);
        if (hit) return hit;
      }
      return null;
    };
    return find(stats.rows);
  });
  $effect(() => () => (app.statOpen = null)); // leaving Statistik closes it
</script>

{#if !app.statOpen}<SelectionBar {app} />{/if}
{#if app.statOpen}
  <StatCategory {app} row={opened} path={app.statOpen.replace('\u0000', '')} period={p.label} />
{/if}

<section class="box">
  <div class="btns" role="radiogroup" aria-label="Zeitraum">
    {#each kinds as [k, label] (k)}
      <button class="btn" class:filled={kind === k} role="radio" aria-checked={kind === k} data-testid={kind === k ? 'period' : undefined} onclick={() => choose(k)}>
        {kind === k && k !== 'all' ? `${label} · ${p.label}` : label}
      </button>
    {/each}
  </div>
  {#if kind === 'last'}
    <!-- The months it really takes stand under the field (Vincent, 2026-12-08), also when there are fewer years of data. -->
    <label class="field years">
      <span>Jahre</span>
      <input type="number" min="1" step="1" inputmode="numeric" bind:value={years} oninput={() => (step = 0)} data-testid="years" />
      <small data-testid="years-hint">{dots(p.from)} – {dots(p.to)}{usedYears < years ? ` (${usedYears} ${usedYears === 1 ? 'Jahr' : 'Jahre'}, weniger Daten vorhanden)` : ''}</small>
    </label>
  {/if}
  {#if kind === 'range'}
    <div class="dates">
      <DateField label="Von" value={p.from ?? ''} min={first} max={last} onchange={(v) => setRange('from', v)} />
      <DateField label="Bis" value={p.to ?? ''} min={first} max={last} onchange={(v) => setRange('to', v)} />
    </div>
  {/if}
  {#if kind !== 'all'}
    <div class="row">
      <button class="btn" aria-label="Zeitraum davor" disabled={!!p.from && p.from <= first} onclick={() => step--}><Icon name="left" />Davor</button>
      <button class="btn" aria-label="Zeitraum danach" disabled={!!p.to && p.to >= last} onclick={() => step++}>Danach<Icon name="right" /></button>
    </div>
  {/if}
  <!-- No "≈" and no "Saldo" (Vincent, 2026-12-08). -->
  <div class="row"><span>Einnahmen</span><span class="num income" data-testid="income">{formatCents(stats.income)}</span></div>
  <div class="row"><span>Ausgaben</span><span class="num" data-testid="expense">{formatCents(stats.expense)}</span></div>
</section>

<section class="box" aria-label="Inflation">
  <div class="row">
    <div class="btns" role="radiogroup" aria-label="Beträge">
      <button class="btn" class:filled={!real} role="radio" aria-checked={!real} onclick={() => (real = false)}>Nominal</button>
      <button class="btn" class:filled={real} role="radio" aria-checked={real} disabled={!ref} data-testid="real" onclick={() => (real = true)}>
        {ref ? `Real · Preise ${monthLabel(ref)}` : 'Real'}
      </button>
    </div>
    <button class="icon-btn" aria-label="Hilfe zu Inflation" aria-expanded={help} onclick={() => (help = !help)}><Icon name="help" /></button>
  </div>
  {#if help}
    <div class="help small" data-testid="cpi-help">
      <p>Real: Beträge in Preisen von {ref ? monthLabel(ref) : '–'}, umgerechnet mit dem Verbraucherpreisindex (Destatis, 2020 = 100). Der Index reicht bis {ref ? monthLabel(ref) : '–'}; spätere Monate rechnen mit dem letzten Wert.</p>
      <p>Neuere Werte: bei der Bundesbank die Zeitreihe {CPI_SERIES} als CSV laden und hier importieren.</p>
      <button class="btn" disabled={app.busy} onclick={() => cpiInput?.click()}><Icon name="upload" />Index importieren</button>
      <input bind:this={cpiInput} type="file" accept=".csv,text/csv" hidden data-testid="cpi-input" onchange={importCpi} />
    </div>
  {/if}
</section>

<section class="box list" aria-label="Kategorien">
  {#if !stats.rows.length}
    <p class="muted">Keine Umsätze in diesem Zeitraum.</p>
  {:else}
    <div class="row">
      <label class="field">
        <span>Werte</span>
        <select bind:value={measure} data-testid="measure">
          {#each MEASURES as [m, label] (m)}<option value={m}>{label}</option>{/each}
        </select>
      </label>
    </div>
    <div class="head"><span></span><span>Kategorie</span><span>{measure === 'total' ? 'Summe' : measureLabel}</span></div>
    <ul>
      {#each visible as { r, parent } (rowKey(r))}
        <li data-testid="stat-row" style="--depth: {r.depth}" class:parent={r.children.length > 0}>
          <div class="cat">
            {#if r.children.length}
              <button class="icon-btn twist" aria-label="{expanded.has(r.path) ? 'Unterkategorien verbergen' : 'Unterkategorien zeigen'}: {r.name}" aria-expanded={expanded.has(r.path)} onclick={() => (expanded = toggle(expanded, r.path))}>
                <Icon name={expanded.has(r.path) ? 'expand' : 'right'} />
              </button>
            {:else}
              <span class="twist"></span>
            {/if}
            <button class="open" aria-haspopup="dialog" onclick={() => (app.statOpen = rowKey(r))}>
              <span class="name"><span>{#if !r.rest && app.categoryNumbers.get(r.path)}<span class="nr">{app.categoryNumbers.get(r.path)}</span>{' '}{/if}{r.name}</span></span>
              <span class="num amount" class:income={r.cents > 0} data-testid="stat-value">{shown(r, parent)}</span>
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="export">
    <span class="muted">Exportieren</span>
    <div class="btns">
      {#each EXPORT_FORMATS as f (f.format)}
        <button class="btn" disabled={!stats.rows.length} onclick={() => download(f.format)}>
          {#if exported === f.format}<Icon name="check" /><span class="hidden-label">{f.label}</span>{:else}<Icon name="download" />{f.label}{/if}
        </button>
      {/each}
    </div>
  </div>
</section>

<style>
  .open .name {
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .years input {
    width: 8rem;
  }
  .dates {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .help {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
  .export {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 16px 0;
  }
  .hidden-label {
    visibility: hidden;
    width: 0;
    overflow: hidden;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: var(--text-secondary);
  }
  .list {
    padding: 8px 0;
    gap: 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  .list > .row {
    padding: 0 16px 8px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .head {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    padding: 0 16px 0 8px;
  }
  .cat {
    display: flex;
    align-items: center;
    padding-left: 8px;
    border-left: calc(min(var(--depth), 1) * 2px) solid var(--md-outline-variant);
  }
  .twist {
    flex: none;
    width: 40px;
    height: 40px;
  }
  .open {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
    min-height: 56px;
    padding: 0 16px 0 12px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  /* The column heads look like the table's (TxTable): label type, a line under them. */
  .head {
    min-height: var(--md-touch);
    border-bottom: 1px solid var(--md-outline-variant);
    color: var(--md-on-surface-variant);
    font: var(--md-label-large);
  }
  /* A category with sub-categories is their heading (Vincent, 2026-12-08: "kaum von den Kategorien zu unterscheiden"). */
  li.parent > .cat .name,
  li.parent > .cat .amount {
    font-weight: 600;
  }
  .head span:nth-child(3) {
    text-align: right;
  }
  li {
    padding-left: calc(var(--depth) * 16px);
  }
  .name {
    min-width: 0;
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
  }
  .amount {
    font-size: var(--text-amount);
    text-align: right;
  }
  /* Wide windows: the value stands right after a name column of fixed width, not at the far edge (Vincent,
     2026-12-08: "schwer zuzuordnen"). Each row's name column is shorter by its indent, so the values line up at every
     depth; when the window is too narrow for that, they go to the right edge as on the phone. */
  @media (min-width: 600px) {
    .list {
      --name-w: 24rem;
      --value-w: 10rem;
    }
    li {
      --indent: calc(var(--depth) * 16px + min(var(--depth), 1) * 2px);
    }
    .head {
      grid-template-columns: 40px min(var(--name-w), 100% - 64px - var(--value-w)) var(--value-w);
    }
    .open {
      grid-template-columns: min(var(--name-w) - var(--indent), 100% - 12px - var(--value-w)) var(--value-w);
    }
  }
</style>
