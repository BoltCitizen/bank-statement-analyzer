<script lang="ts">
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import { formatCents, formatDate } from '../lib/format';
  import { COLUMN, MAIN_LIST } from '../lib/table';
  import type { ColumnKey, NoteSource } from '../lib/table';
  import { longpress } from '../lib/longpress';
  import CondText from './CondText.svelte';
  import CategoryName from './CategoryName.svelte';
  import { isTransfer } from '../lib/transactions';
  let { app }: { app: App } = $props();

  // Also a whole one a rule splits, from a rule's preview (Vincent, 2026-12-20: it lists the originals).
  const tx = $derived(app.picking ? app.txById(app.picking) : undefined);
  const splitBy = $derived(app.picking && app.ruleParts.has(app.picking) ? app.partRules.get(app.picking) : undefined);
  const splitRule = $derived(splitBy ? app.rules.find((r) => r.entry.rule === splitBy)?.entry : undefined);
  const cur = $derived(app.picking ? app.categories.get(app.picking) : undefined);
  // Read-only: every action (Kategorie, Kommentar, Nachverfolgen, Ändern, Löschen) starts from the selection (Vincent, 2026-12-07).
  const eff = $derived(app.picking ? app.effective.get(app.picking) : undefined);
  const ruleOf = $derived(eff?.rule ? app.rules.find((r) => r.entry.rule === eff.rule)?.entry : undefined);

  interface Field {
    label: string;
    value: string;
    /** A rule without a name shows its condition. */
    when?: string;
    num?: boolean;
    income?: boolean;
    testid?: string;
    warn?: boolean;
    /** A category: its value shown with its Vorgang marked (CategoryName). */
    category?: string;
    /** The list column its menu filters ("Filtern nach …", Vincent 2026-12-17); none: no menu. */
    key?: ColumnKey;
    /** Kommentar and Nachverfolgen: which notes of the column "Kommentar". */
    sources?: NoteSource[];
  }

  // One plain list, field name left and value right, no exceptions; empty fields are left out (Vincent, 2026-12-07).
  const BANK: ColumnKey[] = ['date', 'valuta', 'amount', 'party', 'payer', 'payee', 'purpose', 'type', 'status', 'iban', 'gid', 'mref', 'kref', 'source'];
  const fields = $derived.by<Field[]>(() => {
    if (!tx) return [];
    void app.notes; // refreshed together with the comments read below
    const st = app.folder?.state;
    const out: Field[] = [];
    for (const key of BANK) {
      const c = COLUMN.get(key)!;
      const v = c.get(tx, app.rowContext);
      if (key === 'amount') out.push({ label: c.label, value: `${tx.pending ? '≈ ' : ''}${formatCents(tx.amountCents)}`, num: true, income: tx.amountCents > 0, key });
      else if (c.kind === 'date') out.push({ label: c.label, value: v ? formatDate(String(v)) : '', num: true, key });
      // "Art" (Vincent, 2026-12-20): Bank, Virtuell or Anteil; a part also says which one and the split one's amount.
      else if (key === 'source') {
        out.push({ label: c.label, value: `${v}${tx.part ? ` · ${tx.part.n} von ${tx.part.count}` : ''}`, testid: 'kind', key });
        // An Umbuchung's is always 0 €.
        if (tx.part && !isTransfer(tx)) out.push({ label: 'Gesamtbetrag', value: formatCents(tx.part.total), num: true, income: tx.part.total > 0, testid: 'part-total' });
      }
      else out.push({ label: c.label, value: String(v ?? ''), num: key === 'iban', key });
    }
    // A whole one a rule splits: its parts carry the categories; the rule stands under "Regel".
    if (splitBy) {
      const n = app.ruleParts.get(tx.id)?.length ?? 0;
      out.push({ label: 'Kategorie', value: `aufgeteilt · ${n} Anteile`, testid: 'tx-category' });
      out.push({ label: 'Regel', value: splitRule?.comment || (splitRule ? '' : splitBy), when: splitRule && !splitRule.comment ? splitRule.when : undefined, key: 'rule' });
      return out.filter((f) => f.value || f.when);
    }
    out.push({ label: 'Kategorie', value: eff ? `${eff.category}${eff.rule ? '' : ' (manuell)'}` : 'ohne', category: eff?.category, testid: 'tx-category', key: 'category' });
    if (eff?.rule) out.push({ label: 'Regel', value: ruleOf?.comment || (ruleOf ? '' : eff.rule), when: ruleOf && !ruleOf.comment ? ruleOf.when : undefined, key: 'rule' });
    const comment = [tx.virtual ? st?.virtual.get(tx.id)?.comment?.trim() : '', eff && !eff.rule ? st?.comments.get(tx.id)?.trim() : ruleOf?.note?.trim()].filter(Boolean).join('\n');
    out.push({ label: 'Kommentar', value: comment, key: 'comment', sources: ['own', 'rule'] });
    const fu = app.followUps.get(tx.id);
    const due = app.followUpDue.get(tx.id);
    if (fu !== undefined) out.push({ label: 'Nachverfolgen', value: `${due ? `${formatDate(due)} · ` : ''}${fu}`, testid: 'followup', key: 'comment', sources: ['followUp'] });
    // "Geprüft" (Vincent, 2026-12-08): left out when not checked.
    if (app.checkState(tx.id) === 'yes') out.push({ label: 'Geprüft', value: 'ja', testid: 'checked', key: 'checked' });
    if (cur?.conflict)
      out.push({
        label: 'Konflikt',
        value: `Zwei Geräte haben das gleichzeitig geändert: ${deviceName(cur.conflict.loser)} „${cur.conflict.loserCategory ?? 'ohne'}“, ${deviceName(cur.conflict.winner)} „${cur.category ?? 'ohne'}“. Es gilt die spätere Änderung, bis eine neue Kategorie gesetzt wird.`,
        warn: true,
      });
    return out.filter((f) => f.value || f.when);
  });

  // A long press on a field (Vincent, 2026-12-17; a right-click with the mouse) opens its menu "Filtern nach …" for the
  // list the details came from; the menu opens where the finger was.
  let at = { x: 0, y: 0 };
  const down = (e: PointerEvent) => (at = { x: e.clientX, y: e.clientY });
  function menu(f: Field, x = at.x, y = at.y) {
    if (!f.key || !tx) return;
    const list = app.activeList ?? { list: MAIN_LIST, rows: app.transactions };
    app.openFieldMenu({ x, y, key: f.key, tx: tx.id, list, sources: f.sources, fromDetails: true });
  }
  function rightClick(e: MouseEvent, f: Field) {
    e.preventDefault();
    if (((e as PointerEvent).pointerType || 'mouse') === 'mouse') menu(f, e.clientX, e.clientY);
  }

  function deviceName(entryId: string) {
    const dev = entryId.slice(0, entryId.lastIndexOf(':'));
    return app.folder?.state.devices.get(dev) ?? dev;
  }
</script>

{#if tx}
  <div class="layer" role="dialog" aria-modal="true" aria-labelledby="pick-title">
    <header>
      <button class="icon-btn" aria-label="Schließen" onclick={() => (app.picking = null)}><Icon name="close" /></button>
      <h1 id="pick-title">Umsatz</h1>
    </header>
    <div class="content">
      <section class="box">
        <dl class="fields" data-testid="tx-fields">
          {#each fields as f (f.label)}
            <dt use:longpress={() => menu(f)} onpointerdown={down} oncontextmenu={(e) => rightClick(e, f)}>{f.label}</dt>
            <dd use:longpress={() => menu(f)} onpointerdown={down} oncontextmenu={(e) => rightClick(e, f)} class:num={f.num} class:income={f.income} class:warn={f.warn} data-testid={f.testid}>{#if f.when}<CondText when={f.when} />{:else if f.category}<CategoryName {app} path={f.category} />{f.value.slice(f.category.length)}{:else}{f.value}{/if}</dd>
          {/each}
        </dl>
      </section>
    </div>
  </div>
{/if}

<style>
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
  .fields {
    margin: 0;
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 8px 16px;
  }
  .fields dt {
    color: var(--md-on-surface-variant);
  }
  .fields dd {
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .warn {
    color: var(--md-error);
  }
  /* A long press opens the field's menu, so the finger selects no text there (the mouse still can). */
  @media (pointer: coarse) {
    .fields dt,
    .fields dd {
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
    }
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
