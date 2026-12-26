<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import CategoryField from './CategoryField.svelte';
  import NoteField from './NoteField.svelte';
  import VirtualFields from './VirtualFields.svelte';
  import DateField from './DateField.svelte';
  import WrapInput from './WrapInput.svelte';
  import type { App, SplitInput, VirtualEdit } from '../lib/app.svelte';
  import { onMount, untrack } from 'svelte';
  import { formatCents, formatDate } from '../lib/format';
  import { nestedNew } from '../lib/vorgang';
  import { parseAmountInput } from '../lib/rules/chips';
  import { counterparty, isIncome, transferPurpose, virtualTransactions } from '../lib/transactions';
  /**
   * "Aufteilen" (Vincent, 2026-12-20): splits one transaction into parts, each listed as a transaction of its own, or
   * changes the split of the one a marked part belongs to ("Aufteilung bearbeiten"). One row per part with Betrag, %
   * (each typed one sets the other), Kategorie and Kommentar (both optional; no Geprüft, no Nachverfolgen). The last row
   * always holds what is left to the transaction's amount, until something is typed into it; then the sum must match or
   * "Speichern" stays greyed and the sum shows red. A Betrag without a sign has the transaction's (0 €: plus); a typed
   * "+" or "−" wins, so parts can have either sign (Vincent: 200 € as −100, +100, +100, +100). At least two parts; each
   * row's trash icon deletes it while there are more. "Löschen" ends the split: the transaction lists again as one.
   * A virtual one's own fields (Richtung, Betrag, Datum, Von/An, Verwendungszweck) stand here on top (Vincent,
   * 2026-12-20: a part behaves like any transaction in "Bearbeiten", so they can't be there); a new Betrag moves the
   * rest, and "Speichern" saves them with the split as one step.
   * An Umbuchung (Vincent, 2026-12-26) is made and changed here too: a virtual one of 0 € that only holds its parts, so
   * it is made with at least two. It has a Datum and one optional Verwendungszweck for all parts, no Richtung, Betrag,
   * Von/An and no %; every part needs a Kategorie. "Löschen" deletes it with all its parts.
   */
  let { app }: { app: App } = $props();

  const tx = untrack(() => app.splitting!.tx);
  /** "+ Umbuchung": a new one, with the category (or its level) of the screen it comes from. */
  const isNew = !tx;
  const from = untrack(() => app.splitting!);
  const st = untrack(() => app.folder!.state);
  const whole = untrack(() => st.transactions.get(tx) ?? virtualTransactions([st.virtual.get(tx)!].filter(Boolean))[0]);
  // A virtual one's own fields, as "Bearbeiten" has them for an unsplit one.
  const isVirtual = isNew || untrack(() => st.virtual.has(tx));
  const isTransfer = isNew || (isVirtual && whole?.amountCents === 0);
  const plain = (c: number) => (Math.abs(c) / 100).toFixed(2).replace('.', ',');
  const v0 = { income: !!whole && isIncome(whole), amount: plain(whole?.amountCents ?? 0), date: whole?.date ?? '', party: whole ? (whole.amountCents < 0 ? whole.payee : whole.payer) : '', purpose: whole ? (isTransfer ? transferPurpose(whole) : whole.purpose) : '' };
  let income = $state<boolean | undefined>(v0.income);
  let vAmount = $state(v0.amount);
  let vDate = $state(v0.date);
  let party = $state(v0.party);
  let purpose = $state(v0.purpose);
  const vValue = $derived(parseAmountInput(vAmount));
  const virtualEdit = $derived.by((): VirtualEdit | undefined => {
    if (!isVirtual) return undefined;
    // Saved, one from before 2026-12-26 loses its Von/An, which the Verwendungszweck shows (transferPurpose).
    if (isTransfer) return isNew || vDate !== v0.date || purpose !== v0.purpose ? { date: vDate, purpose, party: '' } : undefined;
    const out: VirtualEdit = {};
    if (income !== v0.income) out.income = income;
    if (vAmount !== v0.amount && vValue !== null) out.cents = Math.round(Math.abs(vValue) * 100);
    if (vDate !== v0.date && vDate) out.date = vDate;
    if (party !== v0.party) out.party = party;
    if (purpose !== v0.purpose) out.purpose = purpose;
    return Object.keys(out).length ? out : undefined;
  });
  const virtualProblem = $derived(
    !isVirtual ? null : isTransfer ? (vDate ? null : 'Datum fehlt.') : vValue === null ? 'Betrag fehlt oder ist keine Zahl.' : !vDate ? 'Datum fehlt.' : !party.trim() && !purpose.trim() ? 'Partei oder Verwendungszweck fehlt.' : null,
  );
  // The amount the parts must add up to: a virtual one's as its fields read now.
  const total = $derived(isVirtual && vValue !== null ? Math.round(Math.abs(vValue) * 100) * (income ? 1 : -1) : (whole?.amountCents ?? 0));
  // A rule's split (Vincent, 2026-12-20): its parts open here like a manual one; "Speichern" makes them a manual split
  // ("2 A": it stays when the rule goes), with what each part shows now as its own; "Löschen" stays with the rule (Frage 4 A).
  const ruleParts = untrack(() => (st.splits.has(tx) ? undefined : app.ruleParts.get(tx)));
  const fromRule = ruleParts?.[0]?.part?.rule?.rule;
  const ruleName = fromRule ? untrack(() => app.ruleNames.get(fromRule) ?? fromRule) : '';
  const before = st.splits.get(tx) ?? ruleParts?.slice().sort((a, b) => a.part!.n - b.part!.n).map((t) => ({ id: t.id, cents: t.amountCents }));
  const specOf = (id: string) => ruleParts?.find((t) => t.id === id)?.part?.rule;

  // Every Betrag with its sign, so a part against the transaction's sign is plain to see.
  const fmt = (c: number) => (c === 0 ? '0,00' : `${c < 0 ? '−' : '+'}${(Math.abs(c) / 100).toFixed(2).replace('.', ',')}`);
  const centsOf = (s: string): number | null => {
    const v = parseAmountInput(s);
    if (v === null) return null;
    const signed = /^\s*[-−+]/.test(s) ? v : total < 0 ? -Math.abs(v) : Math.abs(v);
    return Math.round(signed * 100);
  };
  const pctText = (c: number) => (total ? String(Math.round((c / total) * 10000) / 100).replace('.', ',').replace('-', '−') : '');

  interface Row {
    n: number;
    id?: string;
    amount: string;
    pct: string;
    /** The last row follows what is left until something is typed into it. */
    auto: boolean;
    category: string | null | undefined;
    category0: string | undefined;
    vorgang: boolean;
    comment: string;
    comment0: string;
    /** What a rule's part showed on opening: while its split stays the rule's, only a change from this is saved. */
    shownCategory?: string;
    shownComment?: string;
  }
  let made = 0;
  const row = (r: Partial<Row>): Row => ({ n: ++made, amount: '', pct: '', auto: false, category: undefined, category0: undefined, vorgang: false, comment: '', comment0: '', ...r });
  let rows = $state<Row[]>(
    before
      ? before.map((p, i) => {
          const own = st.tx.get(p.id)?.category ?? undefined;
          const ownComment = st.comments.get(p.id) ?? '';
          const spec = specOf(p.id);
          // A rule's part shows what it has now; saved, that becomes its own (its rule's category and Kommentar too).
          const category = own ?? spec?.category ?? undefined;
          const comment = ownComment || spec?.note || '';
          return row({ id: p.id, amount: fmt(p.cents), pct: pctText(p.cents), auto: i === before.length - 1, category, category0: own, comment, comment0: ownComment, shownCategory: category, shownComment: comment });
        })
      : [row({ category: from.category }), row({ auto: true })],
  );

  const fixedCents = $derived(rows.map((r) => (r.auto ? 0 : (centsOf(r.amount) ?? 0))));
  const rest = $derived(total - fixedCents.reduce((a, c) => a + c, 0));
  const centsAt = (i: number) => (rows[i]!.auto ? rest : centsOf(rows[i]!.amount));
  const sum = $derived(rows.reduce((a, _r, i) => a + (centsAt(i) ?? 0), 0));
  const mismatch = $derived(sum !== total);

  // Emptying the last row's Betrag or % makes it hold the rest again (Vincent, 2026-12-20). While that field keeps the
  // focus it stays empty and shows the rest grey, so typing starts afresh; left, it shows the rest as a real value.
  let blank = $state<string | null>(null);
  const isLastEmptied = (r: Row, value: string) => value.trim() === '' && r === rows.at(-1);
  function holdRest(r: Row, field: 'amount' | 'pct') {
    r.amount = '';
    r.pct = '';
    r.auto = true;
    blank = `${r.n}:${field}`;
  }
  function typeAmount(r: Row, value: string) {
    if (isLastEmptied(r, value)) return holdRest(r, 'amount');
    blank = null;
    r.amount = value;
    r.auto = false;
    const c = centsOf(value);
    r.pct = c === null ? '' : pctText(c);
  }
  function typePct(r: Row, value: string) {
    if (isLastEmptied(r, value)) return holdRest(r, 'pct');
    blank = null;
    r.pct = value;
    r.auto = false;
    const p = parseAmountInput(value);
    r.amount = p === null ? '' : fmt(Math.round((total * p) / 100));
  }
  // "+ Anteil": a new row before the one holding the rest; after a row typed by hand, a new last one holds it.
  function addPart() {
    const last = rows.at(-1)!;
    if (last.auto) rows.splice(rows.length - 1, 0, row({}));
    else rows.push(row({ auto: true }));
    queueMicrotask(() => document.querySelector<HTMLInputElement>(`[data-testid="split-amount-${rows.length - 1}"]`)?.focus());
  }
  function removePart(i: number) {
    rows.splice(i, 1);
    rows.at(-1)!.auto = true;
  }

  // What blocks "Speichern", the first one found, in the footer.
  const problem = $derived.by(() => {
    if (virtualProblem) return virtualProblem;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i]!.auto) continue;
      const c = centsOf(rows[i]!.amount);
      if (c === null) return `Anteil ${i + 1}: Betrag fehlt oder ist keine Zahl.`;
      if (c === 0) return `Anteil ${i + 1}: Betrag ist 0.`;
    }
    if (mismatch) return `Summe ${formatCents(sum)} statt ${formatCents(total)}.`;
    if (parts.length < 2) return 'Mindestens zwei Anteile.';
    // An Umbuchung moves money between categories, so each part needs one (Vincent, 2026-12-26).
    const none = isTransfer ? rows.findIndex((r) => !r.category) : -1;
    if (none >= 0) return `Anteil ${none + 1}: Kategorie fehlt.`;
    return nestedNew(rows.flatMap((r) => (r.vorgang && r.category ? [r.category] : [])));
  });
  // The parts as saved: the row holding the rest is left out while it is 0.
  // A rule's split stays the rule's while its amounts and rows do (Vincent, 2026-12-20, "2 A"): then only what was
  // changed on a part is saved on it, as by hand; a changed split copies what each part shows as its own.
  const amountsOf = () => rows.flatMap((r, i) => ((r.auto && (centsAt(i) ?? 0) === 0) ? [] : [[r.id ?? '', centsAt(i) ?? 0]]));
  const splitChanged = $derived(!fromRule || JSON.stringify(amountsOf()) !== JSON.stringify(before!.map((p) => [p.id, p.cents])));
  const parts = $derived.by((): SplitInput[] =>
    rows.flatMap((r, i) => {
      const cents = centsAt(i) ?? 0;
      if (r.auto && cents === 0) return [];
      const out: SplitInput = { cents };
      if (r.id) out.id = r.id;
      const keep = !splitChanged;
      if (keep ? r.category !== r.shownCategory : r.category !== r.category0) out.category = r.category ?? null;
      if (r.vorgang) out.vorgang = true;
      if (keep ? r.comment.trim() !== r.shownComment : r.comment.trim() !== r.comment0) out.comment = r.comment.trim();
      return [out];
    }),
  );
  const shown = () => JSON.stringify(rows.map((r) => [r.id ?? '', r.auto ? 'rest' : r.amount, r.category ?? null, r.comment.trim()]));
  const opened = untrack(shown);
  const changed = $derived(
    !!virtualEdit ||
    (fromRule
      ? shown() !== opened
      : !before || JSON.stringify(parts.map((p) => [p.id ?? '', p.cents])) !== JSON.stringify(before.map((p) => [p.id, p.cents])) || parts.some((p) => p.category !== undefined || p.comment !== undefined)),
  );
  const status = $derived(
    problem ??
      (fromRule
        ? splitChanged
          ? `Speichern macht die Aufteilung manuell: Sie bleibt, auch wenn die Regel „${ruleName}“ wegfällt.`
          : changed
            ? `Die Aufteilung bleibt die der Regel „${ruleName}“; was an den Anteilen von Hand gesetzt ist, fällt mit ihr weg.`
            : `Die Aufteilung kommt von der Regel „${ruleName}“: Löschen geht dort.`
        : before
          ? changed
            ? ''
            : isTransfer
              ? 'Löschen: Die Umbuchung mit allen Anteilen.'
              : 'Löschen: Der Umsatz steht wieder als einer da; was an den Anteilen gesetzt ist, fällt weg.'
          : ''),
  );
  function openRule() {
    app.splitting = null;
    app.selection = null;
    app.editingRule = fromRule!;
  }

  const close = () => (app.splitting = null);
  const save = () => changed && !problem && app.saveSplit(tx, parts, virtualEdit);
  // Tab stays in the window and goes round its fields, like "Bearbeiten".
  function ontab(e: KeyboardEvent) {
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button, input, textarea, select, [tabindex]')].filter(
      (x) => x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled && x.getClientRects().length > 0,
    );
    if (!all.length) return;
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = e.shiftKey ? (at <= 0 ? all.at(-1) : null) : at === -1 || at === all.length - 1 ? all[0] : null;
    if (!next) return;
    e.preventDefault();
    next.focus();
  }
  // A new Umbuchung starts at its first field, the Datum.
  let layer: HTMLElement;
  onMount(() => layer.querySelector<HTMLInputElement>(isNew ? 'input' : '[data-testid="split-amount-0"]')?.focus());
</script>

<div class="layer" bind:this={layer} role="dialog" aria-modal="true" aria-labelledby="split-title" tabindex="-1" onkeydown={ontab}>
  <header>
    <button class="icon-btn" aria-label="Schließen" tabindex="-1" onclick={close}><Icon name="close" /></button>
    <h1 id="split-title">{isNew ? 'Neue Umbuchung' : isTransfer ? 'Umbuchung bearbeiten' : before ? 'Aufteilung bearbeiten' : 'Aufteilen'}</h1>
  </header>
  <div class="content">
    {#if whole || isNew}
      <section class="box" aria-label={isTransfer ? 'Umbuchung' : 'Umsatz'}>
        {#if isTransfer}
          <DateField label="Datum" bind:value={vDate} />
          <label class="field"><span>Verwendungszweck</span><WrapInput bind:value={purpose} placeholder="optional" /></label>
        {:else if isVirtual}
          <VirtualFields bind:income bind:amount={vAmount} bind:date={vDate} bind:party bind:purpose />
        {:else if whole}
        <div class="row pair"><span>Datum</span><span class="num">{formatDate(whole.date)}</span></div>
        <div class="row pair"><span>{whole.amountCents < 0 ? 'An' : 'Von'}</span><span class="text">{counterparty(whole)}</span></div>
        <div class="row pair"><span>Betrag</span><span class="num" class:income={total > 0} data-testid="split-total">{formatCents(total)}</span></div>
        {/if}
        {#if fromRule}
          <div class="row pair"><span>Regel</span><button class="link" data-testid="split-rule" onclick={openRule}>{ruleName}<Icon name="right" /></button></div>
        {/if}
        <div class="row pair"><span>Summe der Anteile</span><span class="num" class:bad={mismatch} data-testid="split-sum">{formatCents(sum)}</span></div>
      </section>
    {/if}
    {#each rows as r, i (r.n)}
      <section class="box part" aria-label="Anteil {i + 1}" data-testid="split-part">
        <div class="head">
          <h2>Anteil <span class="num">{i + 1}</span>{#if r.auto}<span class="muted">&nbsp;· Rest</span>{/if}</h2>
          <button class="icon-btn" aria-label="Anteil {i + 1} löschen" title="Anteil löschen" disabled={rows.length <= 2} onclick={() => removePart(i)}><Icon name="delete" /></button>
        </div>
        <div class="fields" class:transfer={isTransfer}>
          <label class="field amount"
            ><span>Betrag in €</span><input
              class="num"
              class:income={(centsAt(i) ?? 0) > 0}
              class:bad={mismatch && i === rows.length - 1 && !r.auto}
              inputmode="decimal"
              autocomplete="off"
              data-testid="split-amount-{i}"
              placeholder={blank === `${r.n}:amount` ? fmt(rest) : undefined}
              value={r.auto ? (blank === `${r.n}:amount` ? '' : fmt(rest)) : r.amount}
              oninput={(e) => typeAmount(r, e.currentTarget.value)}
              onblur={() => {
                if (blank === `${r.n}:amount`) blank = null;
                // Typed "120" in an expense reads −120,00 once the field is left, so its sign shows.
                const c = r.auto ? null : centsOf(r.amount);
                if (c !== null) r.amount = fmt(c);
              }}
            /></label
          >
          {#if !isTransfer}<label class="field pct"
            ><span>%</span><input
              class="num"
              inputmode="decimal"
              autocomplete="off"
              data-testid="split-pct-{i}"
              disabled={!total}
              placeholder={total ? (blank === `${r.n}:pct` ? pctText(rest) : undefined) : '–'}
              value={r.auto ? (blank === `${r.n}:pct` ? '' : pctText(rest)) : r.pct}
              oninput={(e) => typePct(r, e.currentTarget.value)}
              onblur={() => {
                if (blank === `${r.n}:pct`) blank = null;
              }}
            /></label
          >{/if}
          <div class="category"><CategoryField {app} bind:category={r.category} bind:newVorgang={r.vorgang} key="" allowNone={!isTransfer} archived keep={isTransfer ? '' : 'Ohne Kategorie'} level={from.level && i === 0 ? { node: from.level, text: '' } : undefined} /></div>
          <div class="comment"><NoteField label="Kommentar" bind:value={r.comment} /></div>
        </div>
      </section>
    {/each}
    <div class="btns">
      <button class="btn" aria-keyshortcuts={KEY.addPart} data-testid="split-add" onclick={addPart}><Icon name="add" /><Mn text="Anteil" k={KEY.addPart} /></button>
    </div>
  </div>
  <DialogFooter {status} bad={!!problem && mismatch} testid="split-status" full>
    {#if before || (isTransfer && !isNew)}
      <button class="btn" aria-keyshortcuts={KEY.delete} disabled={app.busy || !!fromRule} onclick={() => app.deleteSplit(tx)}><Mn text="Löschen" k={KEY.delete} /></button>
    {/if}
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!changed || !!problem || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
  </DialogFooter>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    /* Like "Bearbeiten": below "Kategorie wählen", which opens from its rows. */
    z-index: 13;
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
  }
  .muted {
    color: var(--md-on-surface-variant);
  }
  /* Phone: Betrag and % side by side, Kategorie and Kommentar below; from 600 px all four in one line. */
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
  /* The rule a split comes from: a tap opens it (greyed "Löschen" says why, and its name leads there). */
  .link {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 0;
    border: none;
    background: none;
    color: var(--md-primary);
    font: inherit;
    cursor: pointer;
  }
  .bad {
    color: var(--md-error);
  }
  input.bad {
    border-color: var(--md-error);
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .layer {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(960px, 94vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
    .fields {
      grid-template-columns: 9rem 6rem minmax(0, 1fr) minmax(0, 1fr);
    }
    .fields.transfer {
      grid-template-columns: 9rem minmax(0, 1fr) minmax(0, 1fr);
    }
    .category,
    .comment {
      grid-column: auto;
    }
  }
</style>
