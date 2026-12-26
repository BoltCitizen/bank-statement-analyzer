<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import CategoryField from './CategoryField.svelte';
  import NoteField from './NoteField.svelte';
  import type { App } from '../lib/app.svelte';
  import type { RuleSplitPart } from '../lib/log/types';
  import type { Transaction } from '../lib/transactions';
  import { counterparty } from '../lib/transactions';
  import { onMount, untrack } from 'svelte';
  import { formatCents, formatDate } from '../lib/format';
  import { parseAmountInput } from '../lib/rules/chips';
  import { partCents } from '../lib/rules/split';
  import { nestedNew } from '../lib/vorgang';
  /**
   * "Aufteilung" of a rule (Vincent, 2026-12-20): the same rows as "Aufteilen" of one transaction (SplitDialog: Betrag,
   * %, Kategorie, Kommentar), plus Nachverfolgen, as the rule gives each part its own. A part has a fixed Betrag or a %
   * of each transaction's amount: typing one empties the other, which shows grey what it comes to for the example (the
   * newest transaction the rule matches). The last row is the rest, whatever is left of each transaction; its
   * Kategorie, Kommentar and Nachverfolgen are the rule's own, and with a split they are set only here (Frage 5 B).
   * "Fertig" keeps it for the editor, whose "Speichern" saves the rule. "Löschen" ends the split: the rule gives the
   * whole transaction the rest's category again.
   */
  let {
    app,
    parts,
    rest,
    vorgaenge,
    example,
    onfinish,
    onclose,
  }: {
    app: App;
    parts: RuleSplitPart[];
    rest: { category: string | undefined; note: string; followUp: string };
    /** The categories chosen with "Neuer Vorgang" and not saved yet, the rest's too. */
    vorgaenge: string[];
    /** The newest transaction the rule matches, to show what each part comes to; null without one. */
    example: Transaction | null;
    /** The parts (empty: no split), the rest's values and the new Vorgänge among their categories. */
    onfinish: (parts: RuleSplitPart[], rest: { category: string | undefined; note: string; followUp: string }, vorgaenge: string[]) => void;
    onclose: () => void;
  } = $props();

  const had = untrack(() => parts.length > 0);
  const total = untrack(() => example?.amountCents ?? 0);
  const fmt = (c: number) => (c === 0 ? '0,00' : `${c < 0 ? '−' : '+'}${(Math.abs(c) / 100).toFixed(2).replace('.', ',')}`);
  const pctOut = (p: number) => String(Math.round(p * 100) / 100).replace('.', ',').replace('-', '−');
  // A Betrag without a sign has the example's (none: plus), as in "Aufteilen"; a typed "+" or "−" wins.
  const centsOf = (s: string): number | null => {
    const v = parseAmountInput(s);
    if (v === null) return null;
    return Math.round((/^\s*[-−+]/.test(s) ? v : total < 0 ? -Math.abs(v) : Math.abs(v)) * 100);
  };
  const pctOf = (s: string): number | null => parseAmountInput(s);

  interface Row {
    n: number;
    /** The part's own number (RuleSplitPart.id); new rows get theirs on "Speichern" of the rule. */
    id?: number;
    amount: string;
    pct: string;
    category: string | null | undefined;
    vorgang: boolean;
    comment: string;
    followUp: string;
  }
  const isNew = untrack(() => new Set(vorgaenge));
  let made = 0;
  const row = (p: RuleSplitPart = {}): Row => ({
    n: ++made,
    id: p.id,
    amount: p.cents !== undefined ? fmt(p.cents) : '',
    pct: p.pct !== undefined ? pctOut(p.pct) : '',
    category: p.category || undefined,
    vorgang: !!p.category && isNew.has(p.category),
    comment: p.note ?? '',
    followUp: p.followUp ?? '',
  });
  let rows = $state<Row[]>(untrack(() => (parts.length ? parts.map((p, i) => row({ id: i + 1, ...p })) : [row()])));
  let restCategory = $state<string | null | undefined>(untrack(() => rest.category));
  let restVorgang = $state(untrack(() => !!rest.category && isNew.has(rest.category)));
  let restNote = $state(untrack(() => rest.note));
  let restFollowUp = $state(untrack(() => rest.followUp));

  function typeAmount(r: Row, value: string) {
    r.amount = value;
    if (value.trim()) r.pct = '';
  }
  function typePct(r: Row, value: string) {
    r.pct = value;
    if (value.trim()) r.amount = '';
  }
  const asPart = (r: Row): RuleSplitPart | null => {
    const c = r.amount.trim() ? centsOf(r.amount) : null;
    const p = !r.amount.trim() && r.pct.trim() ? pctOf(r.pct) : null;
    if (c === null && p === null) return null;
    return {
      ...(r.id !== undefined ? { id: r.id } : {}),
      ...(c !== null ? { cents: c } : { pct: p! }),
      ...(r.category ? { category: r.category } : {}),
      ...(r.comment.trim() ? { note: r.comment.trim() } : {}),
      ...(r.followUp.trim() ? { followUp: r.followUp.trim() } : {}),
    };
  };
  // The categories chosen with "Neuer Vorgang"; "Speichern" of the rule makes them Vorgänge.
  const newOnes = () => [...rows.map((r) => (r.vorgang ? r.category : null)), restVorgang ? restCategory : null].filter((c): c is string => !!c);
  const out = $derived(rows.map(asPart));
  // What each part comes to for the example; the rest last.
  const preview = $derived(example && out.every(Boolean) ? partCents(out as RuleSplitPart[], total) : null);

  const problem = $derived.by(() => {
    for (let i = 0; i < rows.length; i++) if (!out[i]) return `Anteil ${i + 1}: Betrag oder % fehlt oder ist keine Zahl.`;
    return nestedNew(newOnes());
  });
  const status = $derived(problem ?? 'Betrag: fest je Umsatz. %: Anteil je Umsatz. Der Rest bekommt, was übrig bleibt.');

  function addPart() {
    rows.push(row());
    queueMicrotask(() => document.querySelector<HTMLInputElement>(`[data-testid="rule-split-amount-${rows.length - 1}"]`)?.focus());
  }
  const finish = () => !problem && onfinish(out as RuleSplitPart[], { category: restCategory ?? undefined, note: restNote, followUp: restFollowUp }, newOnes());
  const end = () => onfinish([], { category: restCategory ?? undefined, note: restNote, followUp: restFollowUp }, restVorgang && restCategory ? [restCategory] : []);
  onMount(() => document.querySelector<HTMLInputElement>('[data-testid="rule-split-amount-0"]')?.focus());
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="rule-split-title" tabindex="-1">
  <header>
    <button class="icon-btn" aria-label="Schließen" tabindex="-1" onclick={onclose}><Icon name="close" /></button>
    <h1 id="rule-split-title">Aufteilung der Regel</h1>
  </header>
  <div class="content">
    <section class="box" aria-label="Beispiel">
      {#if example}
        <div class="row pair"><span>Beispiel</span><span><span class="num">{formatDate(example.date)}</span> · <span class="text">{counterparty(example)}</span></span></div>
        <div class="row pair"><span>Betrag</span><span class="num" class:income={total > 0} data-testid="rule-split-total">{formatCents(total)}</span></div>
      {:else}
        <p class="muted">Kein Umsatz trifft die Bedingung: die Beträge zeigen sich, sobald einer trifft.</p>
      {/if}
    </section>
    {#each rows as r, i (r.n)}
      <section class="box part" aria-label="Anteil {i + 1}" data-testid="rule-split-part">
        <div class="head">
          <h2>Anteil <span class="num">{i + 1}</span></h2>
          <button class="icon-btn" aria-label="Anteil {i + 1} löschen" title="Anteil löschen" disabled={rows.length <= 1} onclick={() => rows.splice(i, 1)}><Icon name="delete" /></button>
        </div>
        <div class="fields">
          <label class="field amount"
            ><span>Betrag in €</span><input
              class="num"
              inputmode="decimal"
              autocomplete="off"
              data-testid="rule-split-amount-{i}"
              value={r.amount}
              placeholder={preview && r.pct.trim() ? `≈ ${fmt(preview[i]!)}` : 'fest'}
              oninput={(e) => typeAmount(r, e.currentTarget.value)}
              onblur={() => {
                const c = r.amount.trim() ? centsOf(r.amount) : null;
                if (c !== null) r.amount = fmt(c);
              }}
            /></label
          >
          <label class="field pct"
            ><span>%</span><input
              class="num"
              inputmode="decimal"
              autocomplete="off"
              data-testid="rule-split-pct-{i}"
              value={r.pct}
              placeholder={preview && total && r.amount.trim() ? `≈ ${pctOut((preview[i]! / total) * 100)}` : 'Anteil'}
              oninput={(e) => typePct(r, e.currentTarget.value)}
            /></label
          >
          <div class="category"><CategoryField {app} bind:category={r.category} bind:newVorgang={r.vorgang} key="" allowNone keep="Ohne Kategorie" /></div>
          <div class="comment"><NoteField label="Kommentar" bind:value={r.comment} /></div>
          <div class="comment"><NoteField label="Nachverfolgen" bind:value={r.followUp} /></div>
        </div>
      </section>
    {/each}
    <section class="box part" aria-label="Anteil {rows.length + 1} · Rest" data-testid="rule-split-rest">
      <div class="head">
        <h2>Anteil <span class="num">{rows.length + 1}</span><span class="muted">&nbsp;· Rest</span></h2>
      </div>
      <div class="fields">
        <label class="field amount"><span>Betrag in €</span><input class="num" disabled value={preview ? `≈ ${fmt(preview.at(-1)!)}` : 'Rest'} data-testid="rule-split-rest-amount" /></label>
        <label class="field pct"><span>%</span><input class="num" disabled value={preview && total ? `≈ ${pctOut((preview.at(-1)! / total) * 100)}` : ''} /></label>
        <div class="category"><CategoryField {app} bind:category={restCategory} bind:newVorgang={restVorgang} key="" allowNone keep="Ohne Kategorie" /></div>
        <div class="comment"><NoteField label="Kommentar" bind:value={restNote} /></div>
        <div class="comment"><NoteField label="Nachverfolgen" bind:value={restFollowUp} /></div>
      </div>
    </section>
    <div class="btns">
      <button class="btn" aria-keyshortcuts={KEY.addPart} data-testid="rule-split-add" onclick={addPart}><Icon name="add" /><Mn text="Anteil" k={KEY.addPart} /></button>
    </div>
  </div>
  <DialogFooter {status} bad={!!problem} testid="rule-split-status" full>
    {#if had}
      <button class="btn" aria-keyshortcuts={KEY.delete} onclick={end}><Mn text="Löschen" k={KEY.delete} /></button>
    {/if}
    <button class="btn filled" aria-keyshortcuts={primary(KEY.finish)} title="Strg+Enter" disabled={!!problem} onclick={finish}><Mn text="Fertig" k={KEY.finish} /></button>
  </DialogFooter>
</div>

<style>
  /* The same window as "Aufteilen" (SplitDialog), above the rule editor and below "Kategorie wählen". */
  .layer {
    position: fixed;
    inset: 0;
    z-index: 12;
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
    font: var(--md-title-small);
  }
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 960px;
    width: 100%;
    margin: 0 auto;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: -8px -8px 0 0;
    min-height: 40px;
  }
  .muted {
    color: var(--md-on-surface-variant);
  }
  .fields {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: 12px;
  }
  .category,
  .comment {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: column;
  }
  .text {
    overflow-wrap: anywhere;
  }
  input:disabled {
    color: var(--md-on-surface-variant);
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(1120px, 96vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
    .fields {
      grid-template-columns: 9rem 7.5rem minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr);
    }
    .category,
    .comment {
      grid-column: auto;
    }
  }
</style>
