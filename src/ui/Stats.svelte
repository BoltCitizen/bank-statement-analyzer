<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { computeStats, period, rangePeriod, type Period, type PeriodKind, type StatRow } from '../lib/stats';
  import { CPI_SERIES, deflator, latestMonth, monthLabel } from '../lib/cpi';
  import { EXPORT_FORMATS, exportFile, statsSheet, type ExportFormat } from '../lib/export';
  import { counterparty } from '../lib/transactions';
  import SelectionBar from './SelectionBar.svelte';
  import { formatCents, formatDate } from '../lib/format';
  let { app }: { app: App } = $props();

  // Per-device view state; the browser may refuse storage, then it is just not remembered.
  const KEY = 'bsa.stats';
  function load(): { expanded?: string[]; real?: boolean } {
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
  /** Categories whose bookings are shown. */
  let open = $state<Set<string>>(new Set());
  let real = $state(!!saved.real);
  let help = $state(false);
  let exported = $state<ExportFormat | null>(null);
  let cpiInput = $state<HTMLInputElement>();

  $effect(() => {
    const value = JSON.stringify({ expanded: [...expanded], real });
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // not remembered
    }
  });

  // Periods count from the newest booking, so the first view is never empty because a month just began.
  const anchor = $derived(app.transactions[0]?.date ?? new Date().toISOString().slice(0, 10));
  const p = $derived<Period>(kind === 'range' ? rangePeriod(from || anchor, to || anchor, step) : period(kind, anchor, step));
  const ref = $derived(latestMonth(app.cpi));
  const stats = $derived(computeStats(app.transactions, app.effective, p, undefined, real && ref ? deflator(app.cpi, ref) : undefined));
  const approx = (estimated: boolean) => (real && estimated ? '≈ ' : '');
  const visible = $derived.by(() => {
    const out: StatRow[] = [];
    const walk = (rows: StatRow[]) => {
      for (const r of rows) {
        out.push(r);
        if (expanded.has(r.path)) walk(r.children);
      }
    };
    walk(stats.rows);
    return out;
  });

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
    if (which === 'from') from = value;
    else to = value;
    step = 0;
  }
  function toggle(set: Set<string>, path: string): Set<string> {
    const next = new Set(set);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  }
  function download(format: ExportFormat) {
    const mode = real && ref ? `Real, in Preisen von ${monthLabel(ref)}${stats.estimated ? ' (≈ teils geschätzt)' : ''}` : 'Nominal';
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
    ['range', 'Zeitraum'],
    ['all', 'Alles'],
  ];
</script>

<SelectionBar {app} />

<section class="box">
  <div class="btns" role="radiogroup" aria-label="Zeitraum">
    {#each kinds as [k, label] (k)}
      <button class="btn" class:filled={kind === k} role="radio" aria-checked={kind === k} data-testid={kind === k ? 'period' : undefined} onclick={() => choose(k)}>
        {kind === k && k !== 'all' ? `${label} · ${p.label}` : label}
      </button>
    {/each}
  </div>
  {#if kind === 'range'}
    <div class="dates">
      <label class="field"><span>Von</span><input type="date" value={p.from} onchange={(e) => setRange('from', e.currentTarget.value)} /></label>
      <label class="field"><span>Bis</span><input type="date" value={p.to} onchange={(e) => setRange('to', e.currentTarget.value)} /></label>
    </div>
  {/if}
  {#if kind !== 'all'}
    <div class="row">
      <button class="btn" aria-label="Zeitraum davor" onclick={() => step--}><Icon name="left" />Davor</button>
      <button class="btn" aria-label="Zeitraum danach" onclick={() => step++}>Danach<Icon name="right" /></button>
    </div>
  {/if}
  <div class="row"><span>Einnahmen</span><span class="num income" data-testid="income">{approx(stats.estimated)}{formatCents(stats.income)}</span></div>
  <div class="row"><span>Ausgaben</span><span class="num" data-testid="expense">{approx(stats.estimated)}{formatCents(stats.expense)}</span></div>
  <div class="row total"><span>Saldo</span><span class="num" class:income={stats.income + stats.expense > 0} data-testid="balance">{approx(stats.estimated)}{formatCents(stats.income + stats.expense)}</span></div>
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
      <p>Real: Beträge in Preisen von {ref ? monthLabel(ref) : '–'}, umgerechnet mit dem Verbraucherpreisindex (Destatis, 2020 = 100). Der Index reicht bis {ref ? monthLabel(ref) : '–'}; spätere Monate rechnen mit dem letzten Wert und sind mit „≈“ markiert.</p>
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
    <div class="head muted"><span></span><span>Kategorie</span><span>Summe</span><span>{kind === 'month' ? '' : 'Ø/Monat'}</span></div>
    <ul>
      {#each visible as r (r.path)}
        <li data-testid="stat-row" style="--depth: {r.depth}">
          <div class="cat">
            {#if r.children.length}
              <button class="icon-btn twist" aria-label="{expanded.has(r.path) ? 'Unterkategorien verbergen' : 'Unterkategorien zeigen'}: {r.name}" aria-expanded={expanded.has(r.path)} onclick={() => (expanded = toggle(expanded, r.path))}>
                <Icon name={expanded.has(r.path) ? 'expand' : 'right'} />
              </button>
            {:else}
              <span class="twist"></span>
            {/if}
            <button class="open" aria-expanded={open.has(r.path)} onclick={() => (open = toggle(open, r.path))}>
              <span class="name">{r.name}</span>
              <span class="num amount" class:income={r.cents > 0}>{approx(r.estimated)}{formatCents(r.cents)}</span>
              <span class="num status muted">{#if kind !== 'month'}<span class="phone">Ø&nbsp;</span>{approx(r.estimated)}{formatCents(r.perMonth)}<span class="phone">/Monat</span>{/if}</span>
            </button>
          </div>
          {#if open.has(r.path)}
            {#if app.categoryNotes.get(r.path)}
              <p class="detail note small" data-testid="category-note">{app.categoryNotes.get(r.path)}</p>
            {/if}
            <div class="detail muted small">{r.count} {r.count === 1 ? 'Umsatz' : 'Umsätze'}{r.children.length ? `, davon ${r.transactions.length} direkt` : ''}</div>
            {#if r.transactions.length}
              <ul class="txs">
                {#each r.transactions as t (t.id)}
                  <li>
                    <button class="tx" class:selected={app.selection?.has(t.id)} aria-pressed={app.selection ? app.selection.has(t.id) : undefined} onclick={() => app.toggleSelected(t.id)} aria-label="Auswählen: {counterparty(t)}">
                      <span class="name"><span>{counterparty(t)}</span><span class="muted small">{formatDate(t.date)}</span></span>
                      <span class="num" class:income={t.amountCents > 0}>{t.pending ? '≈ ' : ''}{formatCents(t.amountCents)}</span>
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          {/if}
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
  .phone {
    display: none;
  }
  .open .name {
    overflow-wrap: break-word;
    hyphens: auto;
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
  .note {
    white-space: pre-line;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: 1rem;
  }
  .total {
    font-weight: 600;
  }
  .list {
    padding: 8px 0;
    gap: 0;
  }
  .list > p {
    padding: 8px 16px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .head {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto minmax(5.5em, auto);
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
    grid-template-columns: minmax(0, 1fr) auto minmax(5.5em, auto);
    gap: 12px;
    align-items: center;
    min-height: 56px;
    padding: 0 16px 0 12px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .head {
    font-size: 1rem;
    padding-bottom: 4px;
  }
  .head span:nth-child(3),
  .head span:nth-child(4) {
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
    font-size: 1.125rem;
    text-align: right;
  }
  .status {
    text-align: right;
  }
  .detail {
    padding: 0 16px 4px 32px;
  }
  .txs {
    padding-left: 32px;
  }
  .tx.selected {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }
  .tx {
    width: 100%;
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: center;
    min-height: 48px;
    padding: 4px 16px 4px 0;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  /* Phone: Ø/Monat goes under the name, so names keep their width. Last, so it wins. */
  @media (max-width: 599px) {
    .phone {
      display: inline;
    }
    .head {
      grid-template-columns: 40px minmax(0, 1fr) auto;
    }
    .head span:nth-child(4) {
      display: none;
    }
    .open {
      grid-template-columns: minmax(0, 1fr) auto;
      row-gap: 0;
      padding-top: 6px;
      padding-bottom: 6px;
    }
    .open .status {
      grid-column: 1 / -1;
      text-align: left;
      font-size: 1rem;
    }
    .open .status:empty {
      display: none;
    }
  }
</style>
