<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { caseView } from '../lib/cases';
  import { formatCents, formatDate } from '../lib/format';
  import { parseAmountInput } from '../lib/rules/chips';
  import { counterparty, type Transaction } from '../lib/transactions';
  import TxTable from './TxTable.svelte';
  let { app }: { app: App } = $props();

  // The form works on a copy taken when it opens; "Speichern" writes it as one step.
  const cid = untrack(() => app.editingCase ?? '');
  const cur = untrack(() => (cid ? app.folder?.state.cases.get(cid) : undefined));
  let name = $state(cur?.name ?? '');
  let expenses = $state<string[]>(cur ? [...cur.expenses] : []);
  let reimbursements = $state<string[]>(cur ? [...cur.reimbursements] : []);
  let expectedText = $state(cur?.expected != null ? (cur.expected / 100).toFixed(2).replace('.', ',') : '');
  let closed = $state(cur?.closed ?? false);
  let qExp = $state('');
  let qRef = $state('');
  let focus = $state<'exp' | 'ref' | null>(null);

  const byId = $derived(new Map(app.transactions.map((t) => [t.id, t])));
  const expectedValue = $derived(expectedText.trim() ? parseAmountInput(expectedText) : null);
  const view = $derived(
    caseView({ type: 'case', cid, name, expenses, reimbursements, expected: expectedValue === null ? null : Math.round(Math.abs(expectedValue) * 100), closed } as never, byId),
  );
  const problem = $derived(
    !name.trim() ? 'Name fehlt.' : expectedText.trim() && expectedValue === null ? 'Erwartete Erstattung ist keine Zahl.' : !expenses.length ? 'Mindestens eine Ausgabe hinzufügen.' : null,
  );

  /** Transactions of the right direction that are in no other case, matching the typed words. */
  function matches(q: string, sign: -1 | 1): Transaction[] {
    const taken = new Set([...expenses, ...reimbursements]);
    const words = q.toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean);
    return app.transactions
      .filter((t) => Math.sign(t.amountCents) === sign && !taken.has(t.id))
      .filter((t) => {
        const other = app.caseByTx.get(t.id);
        return !other || other.cid === cid;
      })
      .filter((t) => {
        const hay = `${t.payer} ${t.payee} ${t.purpose} ${formatCents(t.amountCents)} ${formatDate(t.date)}`.toLocaleLowerCase('de-DE');
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 8);
  }
  const expMatches = $derived(focus === 'exp' ? matches(qExp, -1) : []);
  const refMatches = $derived(focus === 'ref' ? matches(qRef, 1) : []);

  // The case's transactions in the shared table; a tap marks (Vincent, 2026-12-08). The footer acts on the marked ones of
  // both lists: "Details" shows one, "Löschen" takes them out of the case.
  let chosen = $state<Set<string> | null>(null);
  const listed = (ids: string[]) => ids.map((id) => byId.get(id)).filter((t): t is Transaction => !!t);
  function toggleChosen(id: string) {
    const next = new Set(chosen ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    chosen = next.size ? next : null; // the last one out ends the selection
  }
  // "Löschen" takes the marked ones out of the case (one word for deleting, Vincent 2026-12-08; it was "Entfernen"),
  // saved with "Speichern"; the footer says before what it does.
  function removeChosen() {
    const c = chosen;
    if (!c) return;
    expenses = expenses.filter((x) => !c.has(x));
    reimbursements = reimbursements.filter((x) => !c.has(x));
    chosen = null;
  }
  const removeText = $derived(chosen ? `Löschen nimmt ${chosen.size} ${chosen.size === 1 ? 'Umsatz' : 'Umsätze'} aus dem Fall.` : null);

  function add(kind: 'exp' | 'ref', t: Transaction) {
    if (kind === 'exp') {
      expenses = [...expenses, t.id];
      qExp = '';
    } else {
      reimbursements = [...reimbursements, t.id];
      qRef = '';
    }
  }
  function onKey(e: KeyboardEvent, kind: 'exp' | 'ref') {
    const q = kind === 'exp' ? qExp : qRef;
    const list = kind === 'exp' ? expMatches : refMatches;
    if (((e.key === 'Tab' && q.trim()) || e.key === 'Enter') && list[0]) {
      e.preventDefault();
      add(kind, list[0]);
    }
  }
  async function save() {
    if (problem) return;
    await app.saveCase({ cid, name, expenses, reimbursements, expected: view.entry.expected, closed });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="case-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => (app.editingCase = null)}><Icon name="close" /></button>
    <h1 id="case-title">{cid ? 'Fall' : 'Neuer Fall'}</h1>
  </header>
  <div class="content">
    <section class="box">
      <label class="field"><span>Name</span><input bind:value={name} autocomplete="off" placeholder="z. B. Dienstreise Mai" /></label>
      <div class="row"><span>Ausgaben</span><span class="num" data-testid="spent">{formatCents(view.spent)}</span></div>
      <label class="field">
        <span>Erwartete Erstattung in €</span>
        <input class="num" inputmode="decimal" bind:value={expectedText} placeholder={(view.spent / 100).toFixed(2).replace('.', ',')} autocomplete="off" />
      </label>
      <div class="row"><span>Erhalten</span><span class="num" data-testid="received">{formatCents(view.received)}</span></div>
      <div class="row strong"><span>Offen</span><span class="num" data-testid="open">{view.done ? formatCents(Math.max(view.open, 0)) : `≈ ${formatCents(view.open)}`}</span></div>
      <label class="check"><input type="checkbox" bind:checked={closed} /> Abgeschlossen</label>
    </section>

    {#each [['exp', 'Ausgaben', expenses, expMatches], ['ref', 'Erstattungen', reimbursements, refMatches]] as const as [kind, title, ids, list] (kind)}
      <section class="box" aria-label={title}>
        <h2>{title}</h2>
        {#if ids.length}
          {@const missing = ids.filter((id) => !byId.has(id)).length}
          <div class="txs" data-testid="{kind}-list">
            <TxTable {app} rows={listed(ids)} ctx={app.rowContext} sel={chosen} toggle={toggleChosen} setSel={(n) => (chosen = n)} testid="{kind}-tx" />
          </div>
          {#if missing}<p class="muted">{missing} nicht mehr vorhanden.</p>{/if}
        {/if}
        <label class="field">
          <span>{kind === 'exp' ? 'Ausgabe hinzufügen' : 'Erstattung hinzufügen'}</span>
          {#if kind === 'exp'}
            <input bind:value={qExp} autocomplete="off" placeholder="Suche" onfocus={() => (focus = 'exp')} onblur={() => (focus = null)} onkeydown={(e) => onKey(e, 'exp')} />
          {:else}
            <input bind:value={qRef} autocomplete="off" placeholder="Suche" onfocus={() => (focus = 'ref')} onblur={() => (focus = null)} onkeydown={(e) => onKey(e, 'ref')} />
          {/if}
        </label>
        {#if focus === kind}
          <ul class="suggest" role="listbox" aria-label="Vorschläge {title}">
            {#each list as t (t.id)}
              <li>
                <button class="item" role="option" aria-selected="false" onmousedown={(e) => e.preventDefault()} onclick={() => add(kind, t)}>
                  <span>{counterparty(t)} · {formatDate(t.date)}</span><span class="num" class:income={t.amountCents > 0}>{t.pending ? '≈ ' : ''}{formatCents(t.amountCents)}</span>
                </button>
              </li>
            {:else}
              <li class="muted empty">Nichts passt.</li>
            {/each}
          </ul>
        {/if}
      </section>
    {/each}
  </div>
  <DialogFooter status={removeText ?? problem ?? ''}>
    <button class="btn" aria-keyshortcuts={KEY.details} disabled={chosen?.size !== 1} onclick={() => chosen && (app.picking = [...chosen][0]!)}><Mn text="Details" k={KEY.details} /></button>
    <button class="btn" aria-keyshortcuts={KEY.delete} disabled={!chosen} onclick={removeChosen}><Mn text="Löschen" k={KEY.delete} /></button>
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!!problem || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
  </DialogFooter>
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
  .strong {
    font-weight: 600;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
  }
  .check input {
    width: 24px;
    height: 24px;
  }
  .txs {
    margin: 0 -16px;
  }
  .suggest {
    list-style: none;
    margin: 0;
    padding: 4px 0;
    border-radius: var(--md-shape-card);
    background: var(--md-surface-container-high);
  }
  .item {
    width: 100%;
    min-height: 48px;
    padding: 0 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: center;
  }
  .suggest li:first-child .item {
    background: var(--md-surface-container-highest);
  }
  .empty {
    padding: 12px 16px;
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
