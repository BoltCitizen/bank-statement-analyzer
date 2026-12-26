<script lang="ts">
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import Mn from './Mn.svelte';
  import Icon from './Icon.svelte';
  import type { App, VirtualEdit } from '../lib/app.svelte';
  import CategoryFields from './CategoryFields.svelte';
  import VirtualFields from './VirtualFields.svelte';
  import { untrack } from 'svelte';
  import { formatCents } from '../lib/format';
  import { manualDeleteEffect } from '../lib/rules/conflicts';
  import { sharedValue } from '../lib/followups';
  import { canCheck } from '../lib/checked';
  import { parseAmountInput } from '../lib/rules/chips';
  import { CATEGORY_SEP } from '../lib/names';
  import { isIncome } from '../lib/transactions';
  /**
   * "Bearbeiten" (Vincent, 2026-12-17: "ein Fenster, wo man Kategorie, Kommentar, Nachverfolgen, ggf. noch weiteres
   * setzt"): one window for the marked transactions, opened by the bar's "Bearbeiten" (B, no field focused:
   * L deletes, M, K and N go to the fields), "Manuell" (M, "Kategorie wählen" opens at once),
   * "Kommentar" (K) and "Nachverfolgen" (N), each with the focus in its field; "+ Virtuell" opens it for a new virtual one.
   * Kategorie, Kommentar and Nachverfolgen in the order of the rule editor (CategoryFields), then the switch "Geprüft";
   * when only virtual ones are marked, their own fields come first (VirtualFields). "Speichern" saves what changed as
   * one step (App.editMany); "Löschen" takes the manual category away, or deletes the virtual ones when only those are
   * marked. A field whose values differ reads "Verschiedene" and changes nothing until it is edited.
   */
  let { app }: { app: App } = $props();

  const open = untrack(() => app.editing!);
  const ids = open.ids;
  const isNew = !ids.length;
  const st = untrack(() => app.folder?.state);
  const txs = untrack(() => app.transactions.filter((t) => ids.includes(t.id)));
  const sum = txs.reduce((s, t) => s + t.amountCents, 0);
  // The own fields of virtual ones (Vincent, 2026-12-17: "Ist 1 oder mehrere Virtuelle markiert, kommen die VT felder"):
  // when all marked ones are virtual; with statement bookings among them only the fields they all have.
  // A part of a split virtual one has no own fields: they are the split one's.
  const virtualOnly = isNew || txs.every((t) => t.virtual && !t.part);
  const from = untrack(() => (isNew ? app.virtualFrom : null));

  // Kategorie: the manual category they share, null if none has one, undefined if they differ.
  const current = untrack(() => {
    const cats = new Set(ids.map((id) => app.categories.get(id)?.category ?? null));
    return cats.size === 1 ? [...cats][0]! : undefined;
  });
  // Choosing only marks the category; "Speichern" saves (Vincent, 2026-12-07). undefined: unchanged.
  let chosen = $state<string | null | undefined>(isNew ? from?.category : typeof current === 'string' ? current : undefined);
  let newVorgang = $state(false);
  const level = from?.level ? { node: from.level, text: '' } : undefined;
  // What applies while nothing is chosen, grey in the field (App-Präferenzen: an empty optional field shows what applies).
  const keep = untrack(() => {
    if (isNew) return '';
    const eff = ids.map((id) => app.effective.get(id));
    const cats = new Set(eff.map((e) => e?.category ?? ''));
    if (cats.size > 1) return 'Verschiedene';
    const e = eff[0];
    if (!e?.category) return 'Ohne Kategorie';
    const leaf = e.category.split(CATEGORY_SEP).at(-1)!;
    if (!e.rule) return leaf;
    const rules = new Set(eff.map((x) => x?.rule));
    if (rules.size > 1) return `${leaf} · Regeln`;
    // Its own Name, else its number: never the condition, which is no category (Vincent, 2026-12-17).
    const name = app.rules.find((r) => r.entry.rule === e.rule)?.entry.comment;
    return `${leaf} · Regel ${name ? `„${name}“` : app.ruleNumbers.get(e.rule)}`;
  });
  // The category they all have now, from a rule too: "Kategorie wählen" opens at its level (Vincent, 2026-12-26).
  const at = untrack(() => {
    const cats = new Set(ids.map((id) => app.effective.get(id)?.category));
    return cats.size === 1 ? [...cats][0] : undefined;
  });
  // "Manuell" opens "Kategorie wählen" at once, unless they share a category set by hand: then "Löschen" may be the aim
  // (as since 2026-12-08); the field has the focus then.
  const autoOpen = open.focus === 'category' && typeof current !== 'string';
  const categoryChanged = $derived(chosen !== undefined && chosen !== (isNew ? undefined : current));

  // Kommentar and Nachverfolgen: what they share, "Verschiedene" when theirs differ; emptied, they take theirs away.
  const sharedComment = untrack(() => (isNew ? '' : sharedValue(ids.map((id) => st?.comments.get(id)))));
  const sharedFollowUp = untrack(() => (isNew ? '' : sharedValue(ids.map((id) => st?.followUps.get(id)))));
  let comment = $state(sharedComment ?? '');
  let commentMixed = $state(sharedComment === undefined);
  let followUp = $state(sharedFollowUp ?? '');
  let followUpMixed = $state(sharedFollowUp === undefined);
  // Each counts only when edited, so an unchanged field writes nothing.
  const commentEdit = $derived(commentMixed ? undefined : comment.trim() !== (sharedComment ?? '') || sharedComment === undefined ? comment.trim() : undefined);
  const followUpEdit = $derived(followUpMixed ? undefined : followUp.trim() !== (sharedFollowUp ?? '') || sharedFollowUp === undefined ? followUp.trim() : undefined);

  // Geprüft (Vincent, 2026-12-17, Frage 5 B): a switch here too. On when all that can be checked are; a new category
  // ends a check (it stays gone), so the switch shows off then unless switched.
  const states = untrack(() => ids.map((id) => app.checkState(id)));
  const allChecked = states.some(canCheck) && states.every((s) => !canCheck(s) || s === 'yes');
  let checked = $state<boolean | undefined>(undefined);
  const followUpOpen = $derived(followUpMixed ? ids.some((id) => st?.followUps.has(id)) : !!followUp.trim());
  const noCategory = $derived(chosen === null || (chosen === undefined && (isNew || ids.every((id) => !app.effective.get(id)?.category))));
  const checkBlock = $derived(followUpOpen ? 'Gesperrt, solange Nachverfolgen offen ist.' : noCategory ? 'Erst mit einer Kategorie.' : '');
  const checkShown = $derived(checkBlock ? false : (checked ?? (categoryChanged ? false : allChecked)));

  // The own fields of virtual ones: what they share, else empty with "Verschiedene".
  const plain = (c: number) => (Math.abs(c) / 100).toFixed(2).replace('.', ',');
  const vShared = <T,>(f: (t: (typeof txs)[number]) => T): T | undefined => {
    const set = new Set(txs.map(f));
    return set.size === 1 ? [...set][0] : undefined;
  };
  const v0 = untrack(() => ({
    income: isNew ? false : vShared(isIncome),
    amount: isNew ? '' : (vShared((t) => plain(t.amountCents)) ?? ''),
    date: isNew ? '' : (vShared((t) => t.date) ?? ''),
    party: isNew ? '' : (vShared((t) => (t.amountCents < 0 ? t.payee : t.payer)) ?? ''),
    purpose: isNew ? '' : (vShared((t) => t.purpose) ?? ''),
  }));
  const vMixed = isNew
    ? { amount: false, date: false, party: false, purpose: false }
    : { amount: vShared((t) => plain(t.amountCents)) === undefined, date: vShared((t) => t.date) === undefined, party: vShared((t) => (t.amountCents < 0 ? t.payee : t.payer)) === undefined, purpose: vShared((t) => t.purpose) === undefined };
  let income = $state(v0.income);
  let amount = $state(v0.amount);
  let date = $state(v0.date);
  let party = $state(v0.party);
  let purpose = $state(v0.purpose);
  const value = $derived(parseAmountInput(amount));
  const virtualEdit = $derived.by((): VirtualEdit | undefined => {
    if (!virtualOnly) return undefined;
    const out: VirtualEdit = {};
    if (isNew || income !== v0.income) out.income = income;
    if ((isNew || amount !== v0.amount) && value !== null) out.cents = Math.round(Math.abs(value) * 100);
    if ((isNew || date !== v0.date) && date) out.date = date;
    if (isNew || party !== v0.party) out.party = party;
    if (isNew || purpose !== v0.purpose) out.purpose = purpose;
    return out;
  });
  const virtualChanged = $derived(!!virtualEdit && Object.keys(virtualEdit).length > 0 && !isNew);
  const virtualProblem = $derived.by(() => {
    if (!virtualOnly) return null;
    // 0 € is allowed (Vincent, 2026-12-20): split into a plus and a minus part, it moves money between categories.
    if (isNew) return !date ? 'Datum fehlt.' : value === null ? 'Betrag fehlt oder ist keine Zahl.' : !party.trim() && !purpose.trim() ? 'Partei oder Verwendungszweck fehlt.' : null;
    if (amount !== v0.amount && value === null) return 'Betrag ist keine Zahl.';
    return null;
  });

  const changed = $derived(isNew || categoryChanged || newVorgang || commentEdit !== undefined || followUpEdit !== undefined || (checked !== undefined && checked !== allChecked) || virtualChanged);

  // "Löschen": the virtual ones themselves when only those are marked, else the manual categories; the footer says it.
  const deletesVirtual = !isNew && virtualOnly;
  const manual = $derived(txs.filter((t) => !!app.categories.get(t.id)?.category));
  const after = $derived(manualDeleteEffect(manual, app.rules, { comments: st?.comments, followUps: st?.followUps }));
  const status = $derived.by(() => {
    if (virtualProblem) return virtualProblem;
    if (deletesVirtual) return `Löschen: ${ids.length} ${ids.length === 1 ? 'virtueller Umsatz' : 'virtuelle Umsätze'}.`;
    if (!manual.length) return changed ? '' : 'Nichts geändert.';
    const text = [after.rule ? `${after.rule} mit Regel` : '', after.none ? `${after.none} ohne Kategorie` : ''].filter(Boolean).join(', ');
    return `Löschen: ${manual.length} manuell, danach ${text}.`;
  });
  const canDelete = $derived(deletesVirtual || manual.length > 0);

  const close = () => {
    app.editing = null;
    app.virtualFrom = null;
  };
  const save = () =>
    changed &&
    !virtualProblem &&
    app.editMany({
      ids,
      category: categoryChanged || (isNew && chosen !== undefined) ? chosen : undefined,
      vorgang: newVorgang,
      comment: commentEdit,
      followUp: followUpEdit,
      checked: checked !== undefined && !checkBlock ? checked : undefined,
      virtual: virtualEdit,
    });
  // Tab stays in the window and goes round its fields (Vincent, 2026-12-17: Tab from field to field, never ✕ first).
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
  const remove = () => (deletesVirtual ? app.deleteVirtual(new Set(ids)) : app.deleteManual(manual.map((t) => t.id)));
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="edit-title" tabindex="-1" onkeydown={ontab}>
  <header>
    <!-- Not in the Tab order: Tab goes from field to field; Escape closes (Vincent, 2026-12-17). -->
    <button class="icon-btn" aria-label="Schließen" tabindex="-1" onclick={close}><Icon name="close" /></button>
    <h1 id="edit-title">{#if isNew}Neuer virtueller Umsatz{:else}Bearbeiten · <span class="num">{ids.length}</span> {ids.length === 1 ? 'Umsatz' : 'Umsätze'}{/if}</h1>
  </header>
  <div class="content">
    {#if !isNew}
      <section class="box">
        <div class="row pair">
          <span>Summe</span>
          <span class="num" class:income={sum > 0}>{formatCents(sum)}</span>
        </div>
      </section>
    {/if}
    {#if virtualOnly}
      <section class="box" aria-label="Virtuell">
        <VirtualFields bind:income bind:amount bind:date bind:party bind:purpose amountMixed={vMixed.amount} dateMixed={vMixed.date} partyMixed={vMixed.party} purposeMixed={vMixed.purpose} focus={open.focus === 'virtual'} />
      </section>
    {/if}
    <CategoryFields
      {app}
      bind:category={chosen}
      {at}
      bind:newVorgang
      bind:comment
      bind:commentMixed
      bind:followUp
      bind:followUpMixed
      {keep}
      {level}
      allowNone={!isNew}
      archived
      focus={open.focus}
      {autoOpen}
      backToPicker={open.focus === 'category'}
    >
      <div class="check">
        <div class="row pair">
          <span id="edit-checked"><Mn text="Geprüft" k={KEY.checked} /></span>
          <button
            class="switch"
            role="switch"
            aria-checked={checkShown}
            aria-labelledby="edit-checked"
            aria-describedby={checkBlock ? 'edit-checked-why' : undefined}
            aria-keyshortcuts={KEY.checked}
            data-testid="edit-checked"
            disabled={!!checkBlock}
            onclick={() => (checked = !checkShown)}><span class="handle"></span></button
          >
        </div>
        {#if checkBlock}<p class="why" id="edit-checked-why">{checkBlock}</p>{/if}
      </div>
    </CategoryFields>
  </div>
  <DialogFooter {status} testid="bulk-chosen">
    {#if !isNew}
      <button class="btn" aria-keyshortcuts={KEY.delete} disabled={!canDelete || app.busy} onclick={remove}><Mn text="Löschen" k={KEY.delete} /></button>
    {/if}
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!changed || !!virtualProblem || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
  </DialogFooter>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    /* Above a category's screen ("+ Virtuell" there), below "Kategorie wählen". */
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
  .why {
    margin: 4px 0 0;
    color: var(--md-on-surface-variant);
    font: var(--md-body-small);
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
