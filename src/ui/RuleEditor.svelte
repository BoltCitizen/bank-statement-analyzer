<script lang="ts">
  import DateField from './DateField.svelte';
  import { CATEGORY_SEP } from '../lib/names';
  import DialogFooter from './DialogFooter.svelte';
  import { KEY, primary } from '../lib/shortcuts';
  import SplitHandle from './SplitHandle.svelte';
  import CategoryFields from './CategoryFields.svelte';
  import NoteField from './NoteField.svelte';
  import { sharedValue } from '../lib/followups';
  import Mn from './Mn.svelte';
  import { tick, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import type { App } from '../lib/app.svelte';
  import {
    FIELD_LABELS,
    FIELDS,
    WORD_LABELS,
    check,
    condLabel,
    expectsOperandAt,
    newCond,
    opsFor,
    suggest,
    ruleNameSuggestion,
    toTokens,
    whenLabel,
    type Cond,
    type Suggestion,
    type Token,
  } from '../lib/rules/chips';
  import { fieldKind, type Field } from '../lib/rules/ast';
  import { parseCondition } from '../lib/rules/parse';
  import { evaluate } from '../lib/rules/evaluate';
  import { decidedAt, placesFor, manualDeleteEffect, ruleDeleteEffect } from '../lib/rules/conflicts';
  import type { Transaction } from '../lib/transactions';
  import { mergeEffect, mergeWays } from '../lib/rules/cleanup';
  import TxTable from './TxTable.svelte';
  import RuleSplitDialog from './RuleSplitDialog.svelte';
  import CategoryName from './CategoryName.svelte';
  import type { RuleSplitPart } from '../lib/log/types';
  import { typedPath } from '../lib/catsearch';
  let { app }: { app: App } = $props();

  // The editor works on a copy taken when it opens.
  const id = untrack(() => app.editingRule ?? '');
  const existing = untrack(() => app.rules.find((r) => r.entry.rule === id)?.entry);
  const draft = untrack(() => app.ruleDraft);
  // "Zusammenführen" (Vincent, 2026-12-09): the editor opens on the first of the rules, with a box offering each way
  // to merge them and what it does; the chosen way sets the condition, so "Betroffene Umsätze" shows its transactions.
  const merging = untrack(() => (app.mergeDraft && app.mergeDraft[0] === id ? app.mergeDraft : null));
  const ways = untrack(() => (merging ? mergeWays(app.rules.filter((r) => merging.includes(r.entry.rule))) : []));
  const wayTokens = ways.map((w) => safeTokens(w.when));
  const wayKeys = wayTokens.map((t) => JSON.stringify(t));
  const initial = ways.length ? structuredClone(wayTokens[0]!) : existing ? safeTokens(existing.when) : draft ? safeTokens(draft.when) : [];
  // The condition the editor opened with (the suggestion, or the saved rule): "Zurücksetzen" brings it back (Vincent, 2026-12-08).
  // Merging, it is the chosen way's.
  let start = $state.raw(structuredClone(initial));
  const startKey = $derived(JSON.stringify(start));
  let tokens = $state<Token[]>(initial);
  let cursor = $state(initial.length);
  let typed = $state('');
  let focused = $state(false);
  let openChip = $state<number | null>(null);
  // "Bedingung ändern" is its own screen (Vincent, 2026-12-07); the back gesture closes it through app.editingChip.
  $effect(() => {
    app.editingChip = openChip !== null;
  });
  $effect(() => {
    if (!app.editingChip && openChip !== null) leaveChip();
  });
  // The category is chosen on its own screen (Vincent, 2026-12-07: sub-steps are full screens, not inline).
  // Kategorie, Kommentar, Nachverfolgen: the same fields in the same order as the "Manuell" dialog (CategoryFields, Vincent, 2026-12-07).
  let catExact = $state<string | null | undefined>(existing?.category ?? (draft?.category ? typedPath(draft.category) : null) ?? undefined);
  // Chosen with "Neuer Vorgang": saved, the rule's new category becomes an open Vorgang (Vincent, 2026-12-09).
  let newVorgang = $state(false);
  // The same for the parts of its split (RuleSplitDialog).
  let partVorgaenge = $state<string[]>([]);
  const vorgaenge = $derived([...partVorgaenge, ...(newVorgang && catExact ? [catExact] : [])]);
  // The rule's own Name (stored as "comment", the Python app's rule_comment) and its Kommentar (Vincent, 2026-12-07: two fields).
  let comment = $state(existing?.comment ?? draft?.comment ?? '');
  // A new rule suggests its Name from the other party (never the account holder), else the group's Kriterium, else
  // what its condition looks for: the same suggestion "Vorschlagen" gives a saved rule (Vincent, 2026-12-11: a rule
  // from transactions with different parties had none). It follows the condition until the Name is edited by hand
  // (Vincent, 2026-12-07). It looks at the transactions the rule was made from, else at the ones it matches.
  let nameTouched = $state(!!existing);
  const suggestion = $derived.by(() => {
    const ids = draft?.ids ? new Set(draft.ids) : null;
    const txs = ids ? app.transactions.filter((t) => ids.has(t.id)) : (matches ?? []);
    return ruleNameSuggestion(tokens, txs, draft?.comment) ?? '';
  });
  $effect(() => {
    const name = suggestion;
    if (!untrack(() => nameTouched)) comment = name;
  });
  // "Zurücksetzen" for the Name too (Vincent, 2026-12-08), like the condition's: a new rule's Name follows the
  // suggestion again, a saved rule's goes back to its saved Name.
  const startName = existing?.comment ?? '';
  const nameChanged = $derived(existing ? comment !== startName : nameTouched);
  function resetName() {
    if (existing) comment = startName;
    else {
      nameTouched = false;
      comment = suggestion;
    }
  }
  let note = $state(existing?.note ?? '');
  // "Aufteilung" (Vincent, 2026-12-20): the parts the rule splits each transaction into; the rest is the rule's own
  // Kategorie, Kommentar and Nachverfolgen, which with a split are set only in its window (Frage 5 B).
  let split = $state<RuleSplitPart[]>(structuredClone(existing?.split ?? []));
  let splitOpen = $state(false);
  $effect(() => {
    app.ruleSplitting = splitOpen;
  });
  $effect(() => {
    if (!app.ruleSplitting && untrack(() => splitOpen)) splitOpen = false;
  });
  // The rule's Nachverfolgen: every transaction it starts to categorize gets it, now and with later imports; it then
  // belongs to the transaction and stays when the rule changes (Vincent, 2026-12-07, "Variante 2").
  let followUp = $state(existing?.followUp ?? '');
  // "Nachverfolgen der Ausgewählten" (Vincent, 2026-12-09: "dann kann das Follow-up weg"; card: a field of its own): a
  // new rule made from transactions of which any has an open follow-up shows theirs below, like the field in "Manuell":
  // emptied, it closes them; changed, its text goes to all of them; "Verschiedene" keep their own.
  // Only those transactions and only now; the rule's own Nachverfolgen above is for every one it newly categorizes.
  const selectedIds = draft?.ids ?? [];
  const selectedOpen = untrack(() => !existing && !merging && selectedIds.some((tx) => app.followUps.has(tx)));
  const selectedShared = untrack(() => sharedValue(selectedIds.map((tx) => app.followUps.get(tx))));
  let selectedFollowUp = $state(selectedShared ?? '');
  let selectedMixed = $state(selectedShared === undefined);
  const selectedHint = selectedIds.length === 1 ? 'Nur für den ausgewählten Umsatz' : `Nur für die ${selectedIds.length} ausgewählten Umsätze`;
  let input = $state<HTMLInputElement>();

  function safeTokens(when: string): Token[] {
    try {
      return toTokens(when);
    } catch {
      return [];
    }
  }

  const checked = $derived(check(tokens));
  const suggestions = $derived<Suggestion[]>(suggest(typed, expectsOperandAt(tokens, cursor)));

  // Matches of the condition as it stands (ignoring other rules and manual choices).
  // Rules match whole transactions, and the preview lists those: one a rule splits as the original, not its parts
  // (Vincent, 2026-12-20).
  const matches = $derived.by(() => (checked.when ? app.conditionMatches(parseCondition(checked.when)) : null));

  // The example of the split's window: the newest whole transaction the condition matches.
  const example = $derived(matches?.[0] ?? null);
  const fmtPart = (p: RuleSplitPart) => (p.cents !== undefined ? `${p.cents < 0 ? '−' : '+'}${(Math.abs(p.cents) / 100).toFixed(2).replace('.', ',')} €` : `${String(p.pct).replace('.', ',').replace('-', '−')} %`);
  // Of the matches, those without any category yet.
  const fresh = $derived(existing ? null : (matches ?? []).filter((t) => !app.effective.get(t.id) && !app.partRules.has(t.id)));
  // "Vorschlagen" for a saved rule (Vincent, 2026-12-08: "für Regeln ohne Namen, Namen vorschlagen"): the same Name a
  // new rule would get, from what its condition matches. A new rule has none: its Name follows the suggestion, and
  // "Zurücksetzen" brings it back.
  const named = $derived(existing && checked.when ? ruleNameSuggestion(checked.when, matches ?? []) : null);
  // Its number: its place in the order (Vincent, 2026-12-08).
  const nr = $derived(app.ruleNumbers.get(id));
  // "Reihenfolge" (Vincent, 2026-12-08): when rules already decide some of the transactions a new rule is made from
  // (the chosen ones, else all it matches), it can go before any of them or at the end, each with what it decides
  // there. Preselected: before the first one, so it decides what it was made for; at the end it can't change them.
  const chosenIds = draft?.ids ? new Set(draft.ids) : null;
  const places = $derived(existing || !matches ? [] : placesFor(matches, chosenIds, app.effective, app.rules, app.partRules));
  let placeChoice = $state<string | null | undefined>(undefined);
  const place = $derived(places.some((p) => p.before === placeChoice) ? placeChoice! : (places[0]?.before ?? null));
  const ruleName = (id: string) => app.ruleNames.get(id) ?? id;
  // "Nur diese Regel" (Vincent, 2026-12-11: in every rule preview), on whenever the editor opens: of the matches, what
  // the rule would decide at its place (a saved one at its own, with what the rules it merges decide; a new one at the
  // place chosen under "Reihenfolge", else at the end). The count beside "Betroffene Umsätze" follows the chip.
  const ownPos = $derived(existing ? (nr ?? 1) - 1 : place ? app.rules.findIndex((r) => r.entry.rule === place) : app.rules.length);
  const own = $derived(matches ? decidedAt(matches, app.effective, app.rules, ownPos, existing ? new Set([id, ...(merging ?? [])]) : undefined, app.partRules) : new Set<string>());
  let onlyOwn = $state(true);
  const shownCount = $derived(matches ? (onlyOwn && own.size !== matches.length ? own.size : matches.length) : null);
  let showMatches = $state(false);
  // "Betroffene Umsätze" selects like every list (Alle Listen gleich; Vincent, 2026-12-08: a tap marks): "Details" in
  // the footer shows the one marked. What the condition no longer matches leaves the marks.
  let marked = $state<Set<string> | null>(null);
  function toggleMarked(tx: string) {
    const next = new Set(marked ?? []);
    if (next.has(tx)) next.delete(tx);
    else next.add(tx);
    marked = next.size ? next : null;
  }
  $effect(() => {
    const ids = new Set((matches ?? []).map((t) => t.id));
    const cur = untrack(() => marked);
    if (!cur || [...cur].every((tx) => ids.has(tx))) return;
    const rest = [...cur].filter((tx) => ids.has(tx));
    marked = rest.length ? new Set(rest) : null;
  });
  // Two panes from 1000 px, like Kategorisieren; the border between them is the same (SplitHandle).
  const wideQuery = window.matchMedia('(min-width: 1000px)');
  let wide = $state(wideQuery.matches);
  $effect(() => {
    const on = () => (wide = wideQuery.matches);
    wideQuery.addEventListener('change', on);
    return () => wideQuery.removeEventListener('change', on);
  });
  let layoutEl = $state<HTMLElement | null>(null);
  // Collapsed by default (Vincent, 2026-12-07); open, the shared table lists every match in the stored order.

  // No rule leads into a closed Vorgang (Vincent, 2026-12-08: "Regeln können nichts mehr in eine archivierte
  // Unterkategorie schieben"); "Kategorie wählen" doesn't offer them here, an older rule may still name one.
  const archivedCat = $derived(app.archivedLevel(catExact));
  const splitArchived = $derived(split.map((p) => (p.category ? app.archivedLevel(p.category) : null)).find(Boolean));
  const problem = $derived(checked.message ?? (!catExact && !split.length ? 'Kategorie wählen.' : splitArchived ? `„${splitArchived.split(CATEGORY_SEP).at(-1)}“ ist ein abgeschlossener Vorgang: keine Regel dorthin.` : archivedCat ? `„${archivedCat.split(CATEGORY_SEP).at(-1)}“ ist ein abgeschlossener Vorgang: keine Regel dorthin.` : null));
  const problemBad = $derived(checked.states.includes('bad'));
  // A saved rule can be deleted here too (Vincent, 2026-12-08: like a manual category in "Manuell"); the footer says
  // before what that does, unless something is missing for "Speichern".
  const deleteText = $derived.by(() => {
    if (!existing) return '';
    const notes = { comments: app.folder?.state.comments, followUps: app.folder?.state.followUps };
    // Its splits go with it (Vincent, 2026-12-20, Frage 3 B): each whole lists again, decided by the next rule or none.
    const own = (t: Transaction) => t.part?.rule?.rule === id;
    const splitWholes = new Set([...app.ruleParts].filter(([, ps]) => ps.some(own)).map(([w]) => w));
    const e = ruleDeleteEffect(app.transactions.filter((t) => !own(t)), app.effective, app.rules, new Set([id]), notes);
    const w = manualDeleteEffect(app.wholes.filter((t) => splitWholes.has(t.id)), app.rules.filter((r) => r.entry.rule !== id), notes);
    const none = e.none + w.none;
    const other = e.other + w.rule;
    const after = [none ? `${none} ohne Kategorie` : '', other ? `${other} mit anderer Regel` : ''].filter(Boolean).join(', ');
    const parts = splitWholes.size ? `${splitWholes.size === 1 ? 'eine Aufteilung fällt' : `${splitWholes.size} Aufteilungen fallen`} weg, samt allem, was an ihren Anteilen gesetzt ist` : '';
    const text = [parts, after ? `danach ${after}` : ''].filter(Boolean).join('; ');
    return text ? `Löschen: ${text}.` : 'Löschen ändert keinen Umsatz.';
  });
  async function remove() {
    app.closeRuleEditor();
    await app.deleteRules(new Set([id]), false);
  }

  async function focusLine() {
    await tick();
    input?.focus();
  }

  function insert(s: Suggestion) {
    const at = cursor;
    tokens = [...tokens.slice(0, at), ...structuredClone($state.snapshot(s.tokens) as Token[]), ...tokens.slice(at)];
    cursor = at + s.tokens.length;
    typed = '';
    if (s.edit) openChip = at;
    else void focusLine();
  }

  // Backspace in the empty line removes the token before the cursor. Phone keyboards (Gboard) send no
  // "Backspace" keydown for an empty field, so the field always holds a zero-width space as a sentinel:
  // deleting it is the Backspace (Vincent, 2026-12-07).
  const SENTINEL = '\u200b';
  function removeBefore() {
    if (cursor === 0) return;
    tokens = tokens.toSpliced(cursor - 1, 1);
    cursor--;
    openChip = null;
    input?.focus(); // the field stays the same element, so the phone keyboard stays open (Vincent, 2026-12-07)
  }
  function onInput(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    const raw = el.value;
    // The sentinel is gone and nothing is left: a Backspace on the empty line.
    if (raw === '' && !typed) removeBefore();
    typed = raw.replaceAll(SENTINEL, '');
    el.value = SENTINEL + typed;
    el.setSelectionRange(el.value.length, el.value.length);
  }
  function onKey(e: KeyboardEvent) {
    if ((e.key === 'Tab' && typed.trim()) || (e.key === 'Enter' && suggestions.length)) {
      e.preventDefault();
      if (suggestions[0]) insert(suggestions[0]);
    } else if (e.key === 'Backspace' && !typed && cursor > 0) {
      e.preventDefault();
      removeBefore();
    } else if (e.key === 'ArrowLeft' && !typed) {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'ArrowRight' && !typed) {
      e.preventDefault();
      move(1);
    }
  }

  function move(d: number) {
    cursor = Math.max(0, Math.min(tokens.length, cursor + d));
    void focusLine();
  }

  // A tap on a token's left half puts the cursor before it, on its right half after it.
  function cursorAt(e: MouseEvent, i: number) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    cursor = e.clientX < r.left + r.width / 2 ? i : i + 1;
  }
  function placeAt(e: MouseEvent, i: number) {
    cursorAt(e, i);
    void focusLine();
  }
  // A tap on the line's free space: the cursor goes to the nearest gap in that row (Vincent, 2026-12-07: placeable anywhere).
  function lineClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.closest('[data-idx], .caret')) return; // a token or the field handle their own taps
    const els = [...(target.closest('.line') as HTMLElement).querySelectorAll<HTMLElement>('[data-idx]')].map((el) => ({ i: Number(el.dataset.idx), r: el.getBoundingClientRect() }));
    if (!els.length) cursor = 0;
    else {
      // The row: the tokens whose vertical centre lies nearest the tap (tokens in one row differ in height).
      const mid = (r: DOMRect) => (r.top + r.bottom) / 2;
      const nearest = els.reduce((a, b) => (Math.abs(mid(b.r) - e.clientY) < Math.abs(mid(a.r) - e.clientY) ? b : a));
      const row = els.filter(({ r }) => Math.abs(mid(r) - mid(nearest.r)) < 16);
      const after = row.find(({ r }) => e.clientX < r.left + r.width / 2);
      cursor = after ? after.i : row[row.length - 1]!.i + 1;
    }
    void focusLine();
  }
  // Typing in the line leaves the chip editor; the cursor stays where it was placed.
  const tokensKey = $derived(JSON.stringify($state.snapshot(tokens)));
  const changed = $derived(tokensKey !== startKey || typed !== '');
  // The way whose condition the line holds (none once it is edited by hand).
  const wayAt = $derived(typed ? -1 : wayKeys.indexOf(tokensKey));
  function chooseWay(i: number) {
    start = structuredClone(wayTokens[i]!);
    resetCondition();
  }
  // What each way does, and what the condition as it stands does: the rules are replaced by one in the first one's
  // place (rules/cleanup.ts mergeEffect).
  const wayEffects = $derived(merging ? ways.map((w) => mergeEffect(app.cleanupInput(), merging, w.when)) : []);
  const nrs = merging ? untrack(() => merging.map((r) => app.ruleNumbers.get(r) ?? '?')) : [];
  const mergeText = $derived.by(() => {
    if (!merging) return '';
    const e = wayAt >= 0 ? wayEffects[wayAt]! : checked.when ? mergeEffect(app.cleanupInput(), merging, checked.when) : null;
    if (!e) return '';
    return `Speichern ersetzt ${merging.length} Regeln durch eine; sie entscheidet ${effectText(e)}.`;
  });
  function effectText(e: { decides: string[]; changed: string[] }): string {
    const n = e.decides.length;
    const c = e.changed.length;
    return `${n} ${n === 1 ? 'Umsatz' : 'Umsätze'}${c ? `, ${c} ${c === 1 ? 'ändert' : 'ändern'} die Kategorie` : ', keine Kategorie ändert sich'}`;
  }
  // "Vorschlagen" in the condition's head (Vincent, 2026-12-16: "von diesen die Bedingung vorschlagen lassen"): the
  // condition becomes what the marked ones of "Betroffene Umsätze" share, like a new rule from a selection; it only
  // replaces the line, "Zurücksetzen" brings back the one the editor opened with. Greyed out while nothing is marked,
  // they share nothing or it is the condition already.
  const markedWhen = $derived(marked ? app.conditionFrom(marked) : null);
  const markedTokens = $derived(markedWhen ? safeTokens(markedWhen) : null);
  const canSuggest = $derived(!!markedTokens?.length && JSON.stringify(markedTokens) !== tokensKey);
  function suggestFromMarked() {
    if (!markedTokens) return;
    openChip = null;
    tokens = structuredClone(markedTokens);
    cursor = tokens.length;
    typed = '';
  }
  function resetCondition() {
    tokens = structuredClone(start);
    cursor = start.length;
    typed = '';
  }

  function leaveChip() {
    if (openChip === null) return;
    const c = chip(openChip);
    if (c) c.values = c.values.filter((v) => v.trim() !== '');
    openChip = null;
  }

  // "Oder anderer Text": one more field, focused, for a text the condition may match instead.
  async function addValue(c: Cond) {
    c.values.push('');
    await tick();
    [...document.querySelectorAll<HTMLInputElement>('.chip-edit input.value')].at(-1)?.focus();
  }

  function chip(i: number): Cond | null {
    const t = tokens[i];
    return t?.t === 'cond' ? t.c : null;
  }

  function setField(i: number, field: Field) {
    const c = chip(i)!;
    const same = fieldKind(field) === fieldKind(c.field);
    const next = newCond(field);
    tokens[i] = { t: 'cond', c: { field, op: opsFor(field).some(([o]) => o === c.op) ? c.op : next.op, values: same ? c.values : [] } };
  }

  function closeChip() {
    leaveChip();
    void focusLine();
  }

  async function save() {
    // A rule that splits may leave every category open, the rest's too (Vincent, 2026-12-20): it only splits.
    if (!checked.when || (!catExact && !split.length)) return;
    await app.saveRule({ rule: id, when: checked.when, category: catExact ?? '', comment: comment.trim(), note: note.trim(), followUp, split, before: place, vorgaenge, ...(merging ? { merged: merging.slice(1) } : {}), ...(selectedOpen ? { selected: { ids: selectedIds, followUp: selectedMixed ? undefined : selectedFollowUp } } : {}) });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="rule-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => app.closeRuleEditor()}><Icon name="close" /></button>
    <h1 id="rule-title">{merging ? `Regeln ${nrs.join(', ')} zusammenführen` : existing ? `Regel ${nr ?? ''}`.trim() : 'Neue Regel'}</h1>
  </header>
  <div class="content">
    <!-- Wide windows: the fields left, "Betroffene Umsätze" right and always open, like Kategorisieren (Vincent, 2026-12-07). -->
    <div class="layout" class:merging={ways.length > 0} bind:this={layoutEl} style:--cols={app.tableView.split ? `${app.tableView.split}rem minmax(0, 1fr)` : undefined}>
    <SplitHandle {app} container={layoutEl} />
    {#if ways.length}
      <!-- Like "Reihenfolge": one choice per way, each with what it does (Vincent, 2026-12-09). -->
      <section class="box mergebox" aria-labelledby="merge-label">
        <h2 id="merge-label">Zusammenführen</h2>
        <div class="places" role="radiogroup" aria-labelledby="merge-label">
          {#each ways as w, i (w.key)}
            <label class="place" data-testid="merge-way">
              <input type="radio" name="merge-way" checked={wayAt === i} onchange={() => chooseWay(i)} />
              <span class="what">{w.label}</span>
              <span class="effect" data-testid="merge-effect">{effectText(wayEffects[i]!)}</span>
            </label>
          {/each}
        </div>
      </section>
    {/if}
    <section class="box cond">
      <!-- "Zurücksetzen" in the head: the suggestions under the line never cover it. -->
      <div class="row head">
        <h2 id="cond-label">Bedingung</h2>
        <span class="btns">
          <button class="btn" aria-label="Bedingung aus markierten Umsätzen vorschlagen" data-testid="cond-suggest" disabled={!canSuggest} onclick={suggestFromMarked}>Vorschlagen</button>
          {#if start.length}<button class="btn" aria-label="Bedingung zurücksetzen" disabled={!changed} onclick={resetCondition}>Zurücksetzen</button>{/if}
        </span>
      </div>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <!-- One input element for the whole line, placed between the tokens with flex "order": moving the cursor or deleting a chip never recreates it, so the phone keyboard stays open. -->
      <div class="linewrap">
      <div class="line" class:focus={focused} onclick={lineClick}>
        {#each tokens as tok, i (i)}
          {#if tok.t === 'cond'}
            <button
              class="chip {checked.states[i]}"
              class:editing={openChip === i}
              data-testid="cond-chip"
              data-idx={i}
              style:order={i * 2 + 1}
              onclick={(e) => {
                cursorAt(e, i);
                openChip = i;
              }}>{condLabel(tok.c)}</button
            >
          {:else}
            <button class="word {checked.states[i]}" data-testid="word" data-idx={i} style:order={i * 2 + 1} onclick={(e) => placeAt(e, i)}>{WORD_LABELS[tok.t]}</button>
          {/if}
        {/each}
        {@render caretInput()}
      </div>
      {#if focused && openChip === null && suggestions.length}
        <ul class="suggest" role="listbox" aria-label="Vorschläge">
          {#each suggestions as s, k (k)}
            <li>
              <button class="item" role="option" aria-selected={k === 0} onmousedown={(e) => e.preventDefault()} onclick={() => insert(s)}>{s.label}</button>
            </li>
          {/each}
        </ul>
      {/if}
      </div>
      <div class="cursor-btns">
        <button class="icon-btn" aria-label="Cursor nach links" disabled={cursor === 0} onclick={() => move(-1)}><Icon name="left" /></button>
        <button class="icon-btn" aria-label="Cursor nach rechts" disabled={cursor === tokens.length} onclick={() => move(1)}><Icon name="right" /></button>
      </div>
      {#if openChip !== null && chip(openChip)}
        {@const c = chip(openChip)!}
        {@const kind = fieldKind(c.field)}
        <div class="layer sub" role="dialog" aria-modal="true" aria-label="Bedingung ändern">
          <header>
            <button class="icon-btn" aria-label="Zurück" onclick={closeChip}><Icon name="back" /></button>
            <h1>Bedingung</h1>
          </header>
          <div class="content">
          <section class="box chip-edit">
          <label class="field">
            <span>Feld</span>
            <select value={c.field} onchange={(e) => setField(openChip!, (e.currentTarget as HTMLSelectElement).value as Field)}>
              {#each FIELDS as f (f)}<option value={f}>{FIELD_LABELS[f]}</option>{/each}
            </select>
          </label>
          <div class="btns" role="radiogroup" aria-label="Vergleich">
            {#each opsFor(c.field) as [op, label] (op)}
              <button class="btn" class:filled={c.op === op} role="radio" aria-checked={c.op === op} onclick={() => (c.op = op)}>{label}</button>
            {/each}
          </div>
          {#if c.op !== 'exists' && c.op !== '!exists'}
            {#if kind === 'text'}
              <!-- One text; more only on a tap (Vincent, 2026-12-07: no empty "oder" field standing there). -->
              {#each c.values.length ? c.values : [''] as v, k (k)}
                <label class="field">
                  <span>{k === 0 ? 'Text' : 'oder'}</span>
                  <input
                    class="value"
                    value={v}
                    autocomplete="off"
                    oninput={(e) => {
                      const val = (e.currentTarget as HTMLInputElement).value;
                      if (k < c.values.length) c.values[k] = val;
                      else c.values.push(val);
                    }}
                    onkeydown={(e) => e.key === 'Enter' && closeChip()}
                  />
                </label>
              {/each}
              <button class="btn add-value" disabled={!c.values.length || c.values.at(-1)!.trim() === ''} onclick={() => addValue(c)}><Icon name="add" />Oder anderer Text</button>
            {:else if kind === 'num'}
              <label class="field">
                <span>Betrag in €</span>
                <input class="num" inputmode="decimal" value={c.values[0] ?? ''} oninput={(e) => (c.values = [(e.currentTarget as HTMLInputElement).value])} onkeydown={(e) => e.key === 'Enter' && closeChip()} />
              </label>
            {:else}
              <DateField label="Datum" value={c.values[0] ?? ''} onchange={(v) => (c.values = [v])} />
            {/if}
          {/if}
          </section>
          </div>
          <DialogFooter>
            <button class="btn filled" aria-keyshortcuts={primary(KEY.finish)} title="Strg+Enter" onclick={closeChip}><Mn text="Fertig" k={KEY.finish} /></button>
          </DialogFooter>
        </div>
      {/if}
    </section>

    <section class="box affected" aria-label="Betroffene Umsätze">
      {#if wide}
        <h2>Betroffene Umsätze <span class="num" data-testid="matches">{shownCount ?? '–'}</span></h2>
      {:else}
        <button class="fold" aria-expanded={showMatches} aria-controls="rule-matches" onclick={() => (showMatches = !showMatches)}>
          <h2>Betroffene Umsätze <span class="num" data-testid="matches">{shownCount ?? '–'}</span></h2>
          <span class="arrow" class:open={showMatches}><Icon name="expand" /></span>
        </button>
      {/if}
      <p class="muted" role="status" data-testid="matches-note">
        {#if !matches}Bedingung noch unvollständig.{:else if fresh}<span class="num">{fresh.length}</span> davon ohne Kategorie.{/if}
      </p>
      {#if (wide || showMatches) && matches?.length}
        <div class="matches" id="rule-matches">
          <TxTable {app} rows={matches ?? []} ctx={app.rowContext} sel={marked} toggle={toggleMarked} setSel={(n) => (marked = n)} testid="rule-tx" scope={{ label: 'Nur diese Regel', ids: own, on: onlyOwn, set: (on) => (onlyOwn = on) }} />
        </div>
      {/if}
    </section>

    <section class="box rulebox" aria-label="Regel">
      <div class="row">
        <h2>Regel</h2>
        <span class="btns">
          {#if existing}<button class="btn" aria-label="Namen vorschlagen" aria-keyshortcuts={KEY.suggestName} disabled={!named || comment.trim() === named} onclick={() => (comment = named ?? comment)}><Mn text="Vorschlagen" k={KEY.suggestName} /></button>{/if}
          <button class="btn" aria-label="Name zurücksetzen" disabled={!nameChanged} onclick={resetName}>Zurücksetzen</button>
        </span>
      </div>
      <!-- Never needed, always optional (Vincent, 2026-12-08): empty, the rule goes by its condition, so that shows grey (App-Präferenzen). -->
      <label class="field">
        <span>Name</span>
        <input bind:value={comment} oninput={() => (nameTouched = true)} autocomplete="off" placeholder={checked.when ? whenLabel(checked.when) : 'optional'} data-testid="rule-name" />
      </label>
    </section>

    {#if split.length}
      <!-- With a split, its box takes the place of Kategorie, Kommentar and Nachverfolgen: one place for each (Frage 5 B). -->
      <section class="box splitbox" aria-labelledby="split-label" data-testid="rule-split-box">
        <div class="row">
          <h2 id="split-label">Aufteilung</h2>
          <button class="btn" aria-keyshortcuts={KEY.split} onclick={() => (splitOpen = true)}><Mn text="Aufteilen" k={KEY.split} /></button>
        </div>
        <div class="parts">
          {#each split as p, i (i)}
            <span>Anteil <span class="num">{i + 1}</span></span>
            <span class="cat">{#if p.category}<CategoryName {app} path={p.category} newVorgang={partVorgaenge.includes(p.category)} />{:else}<span class="muted">Ohne Kategorie</span>{/if}</span>
            <span class="num amt">{fmtPart(p)}</span>
          {/each}
          <span>Anteil <span class="num">{split.length + 1}</span><span class="muted">&nbsp;· Rest</span></span>
          <span class="cat">{#if catExact}<CategoryName {app} path={catExact} {newVorgang} />{:else}<span class="muted">Ohne Kategorie</span>{/if}</span>
          <span class="num amt muted">Rest</span>
        </div>
        <p class="muted small">Jeder Umsatz der Regel wird so aufgeteilt; jeder Anteil hat seine Kategorie, seinen Kommentar und sein Nachverfolgen.</p>
        {#if selectedOpen}<NoteField label="Nachverfolgen der Ausgewählten" bind:value={selectedFollowUp} bind:mixed={selectedMixed} hint={selectedHint} hintTestid="selected-followup-hint" />{/if}
      </section>
    {:else}
      <div class="catbox">
        <CategoryFields {app} bind:category={catExact} bind:newVorgang bind:comment={note} bind:followUp followUpHint="Für jeden Umsatz, den die Regel neu kategorisiert, auch künftige">
          {#if selectedOpen}<NoteField label="Nachverfolgen der Ausgewählten" bind:value={selectedFollowUp} bind:mixed={selectedMixed} hint={selectedHint} hintTestid="selected-followup-hint" />{/if}
        </CategoryFields>
      </div>
      <section class="box splitbox" aria-labelledby="split-label" data-testid="rule-split-box">
        <div class="row">
          <h2 id="split-label">Aufteilung</h2>
          <button class="btn" aria-keyshortcuts={KEY.split} onclick={() => (splitOpen = true)}><Mn text="Aufteilen" k={KEY.split} /></button>
        </div>
      </section>
    {/if}

    <!-- Last in the column: when it comes or goes with the condition, nothing above it moves. -->
    {#if places.length}
      <section class="box placebox" aria-labelledby="place-label">
        <h2 id="place-label">Reihenfolge</h2>
        <div class="places" role="radiogroup" aria-labelledby="place-label">
          {#each places as p (p.before ?? '')}
            <label class="place">
              <input type="radio" name="rule-place" checked={place === p.before} onchange={() => (placeChoice = p.before)} />
              <span class="what">{p.before ? `Vor Regel ${app.ruleNumbers.get(p.before) ?? ''} „${ruleName(p.before)}“` : 'Am Ende'}</span>
              <span class="effect" data-testid="place-effect">
                <span class="num">{p.decides}</span>
                {p.decides === 1 ? 'Umsatz' : 'Umsätze'}{#if p.unchosen}, davon <span class="num">{p.unchosen}</span> nicht ausgewählt{/if}
              </span>
            </label>
          {/each}
        </div>
      </section>
    {/if}
    </div>
  </div>
  <DialogFooter full sum={{ rows: matches ?? [], sel: marked }} status={problem ?? (merging ? mergeText : deleteText)} bad={!!problem && problemBad} testid="rule-problem">
    <button class="btn" aria-keyshortcuts={KEY.details} disabled={marked?.size !== 1} onclick={() => marked && (app.picking = [...marked][0]!)}><Mn text="Details" k={KEY.details} /></button>
    {#if existing && !merging}
      <button class="btn" aria-keyshortcuts={KEY.delete} disabled={app.busy} onclick={remove}><Mn text="Löschen" k={KEY.delete} /></button>
    {/if}
    <button class="btn filled" aria-keyshortcuts={primary(KEY.save)} title="Strg+Enter" disabled={!!problem || app.busy} onclick={save}><Mn text="Speichern" k={KEY.save} /></button>
  </DialogFooter>
</div>

{#snippet caretInput()}
  <input
    bind:this={input}
    value={SENTINEL + typed}
    oninput={onInput}
    class="caret"
    class:end={cursor === tokens.length}
    style:order={cursor * 2}
    aria-labelledby="cond-label"
    data-testid="cond-input"
    autocomplete="off"
    size={Math.max(2, typed.length + 1)}
    onkeydown={onKey}
    onfocus={() => {
      focused = true;
      leaveChip();
    }}
    onblur={() => (focused = false)}
  />
{/snippet}

<style>
  .splitbox .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .splitbox h2 {
    margin: 0;
  }
  .parts {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px 16px;
    margin-top: 12px;
    align-items: baseline;
  }
  .parts .amt {
    text-align: right;
  }
  .small {
    margin: 12px 0 0;
    font: var(--md-body-small);
  }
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
  p {
    margin: 0;
  }
  /* The rule editor is a full screen on every window, in the full width (Vincent, 2026-12-07); its sub-screen
     "Bedingung ändern" stays a dialog on wide windows. */
  .content {
    flex: 1;
    overflow: auto;
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
  }
  .sub .content {
    max-width: 720px;
    margin: 0 auto;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-height: var(--md-field-height);
    padding: 8px 12px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    cursor: text;
  }
  .line.focus {
    outline: 2px solid var(--md-primary);
    outline-offset: -1px;
  }
  .caret {
    border: none;
    outline: none;
    background: transparent;
    min-width: 2ch;
    padding: 4px 0;
    flex: 0 1 auto;
  }
  .caret.end {
    flex: 1 1 4ch;
  }
  .chip {
    min-height: var(--md-chip-height);
    padding: 0 12px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline);
    background: var(--md-surface-container-high);
    cursor: pointer;
    text-align: left;
  }
  .chip.editing {
    border-color: var(--md-primary);
    outline: 2px solid var(--md-primary);
  }
  .word {
    border: none;
    background: transparent;
    font-weight: 700;
    padding: 4px 2px;
    min-height: 40px;
    cursor: text;
  }
  .open {
    color: var(--md-on-surface-variant);
    border-style: dashed;
  }
  .word.open {
    opacity: 0.6;
  }
  .bad {
    color: var(--md-error);
    border-color: var(--md-error);
  }
  .cursor-btns {
    display: flex;
    gap: 8px;
  }
  .linewrap {
    position: relative;
  }
  /* Over the content, not in the flow: a tap elsewhere must not shift what is under the finger (phone, 2026-12-07). */
  .suggest {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: 2;
    list-style: none;
    margin: 0;
    padding: 4px 0;
    border-radius: var(--md-shape-card);
    background: var(--md-surface-container-high);
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.3);
    max-height: 40vh;
    overflow: auto;
  }
  .item {
    width: 100%;
    min-height: 48px;
    padding: 0 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .suggest li:first-child .item {
    background: var(--md-surface-container-highest);
  }
  .chip-edit {
    gap: 12px;
  }
  .add-value {
    align-self: flex-start;
  }
  .layer.sub {
    z-index: 11;
  }
  select {
    min-height: var(--md-button-height);
    padding: 0 12px;
    border: 1px solid var(--md-outline);
    border-radius: var(--md-shape-field);
    background: transparent;
    font: inherit;
    color: inherit;
  }
  .fold {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .fold h2 {
    margin: 0;
  }
  .arrow :global(svg) {
    width: 24px;
    height: 24px;
    fill: currentColor;
    transition: transform 0.15s;
  }
  .arrow.open :global(svg) {
    transform: rotate(180deg);
  }
  .matches {
    margin: 0 -16px;
    max-height: 50vh;
    overflow: auto;
  }
  /* The PC: the table shrinks to the box and scrolls its rows under its heads (TxTable), the box itself doesn't. */
  @media (min-width: 600px) and (min-height: 480px) {
    .matches {
      display: flex;
      flex-direction: column;
      overflow: visible;
    }
  }
  .layout {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .catbox {
    display: contents;
  }
  .btns {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  /* Two buttons beside "Bedingung": on a narrow phone they go below it side by side, never stacked. */
  .head {
    flex-wrap: wrap;
    row-gap: 8px;
  }
  .head .btns {
    flex-wrap: nowrap;
    margin-left: auto;
  }
  .places {
    display: flex;
    flex-direction: column;
  }
  /* Material radio list: the choice left, what it decides there right. */
  .place {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 12px;
    min-height: 48px;
    cursor: pointer;
  }
  .place input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--md-primary);
    cursor: pointer;
  }
  /* Too narrow for both in one line (the phone): the effect goes under the choice, in line with its text. */
  .place .what {
    flex: 1 1 10rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .place .effect {
    padding-left: 32px;
    color: var(--md-on-surface-variant);
    font-size: var(--text-secondary);
  }
  @media (min-width: 1000px) {
    .layout {
      display: grid;
      grid-template-columns: var(--cols, minmax(0, 2fr) minmax(0, 3fr));
      grid-template-areas: 'cond list' 'rule list' 'cat list' 'place list' '. list';
      grid-template-rows: auto auto auto auto 1fr;
      align-items: start;
      position: relative;
    }
    /* Merging: the ways first (an empty track would still add a gap, so only then). */
    .layout.merging {
      grid-template-areas: 'merge list' 'cond list' 'rule list' 'cat list' 'place list' '. list';
      grid-template-rows: auto auto auto auto auto 1fr;
    }
    .mergebox {
      grid-area: merge;
    }
    .cond {
      grid-area: cond;
    }
    .rulebox {
      grid-area: rule;
    }
    .catbox {
      display: block;
      grid-area: cat;
    }
    .placebox {
      grid-area: place;
    }
    /* Stays in view while the fields scroll. */
    .affected {
      grid-area: list;
      position: sticky;
      top: 0;
    }
    /* The list fills the window's height beside the fields. */
    .affected .matches {
      max-height: calc(100vh - 220px);
    }
  }
  @media (min-width: 1400px) {
    .layout {
      grid-template-columns: var(--cols, minmax(0, 1fr) minmax(0, 2fr));
    }
  }
  .btn.text {
    border: none;
  }
  /* The editor fills the window: wider margins. "Bedingung ändern" is a dialog like all others (16 px). */
  @media (min-width: 600px) and (min-height: 480px) {
    .layer:not(.sub) > .content,
    .layer:not(.sub) > header {
      padding-left: 24px;
      padding-right: 24px;
    }
    .layer.sub {
      inset: 5vh 50%;
      transform: translateX(-50%);
      width: min(720px, 90vw);
      border-radius: var(--md-shape-dialog);
      background: var(--md-surface-container-high);
      box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.32);
    }
  }
</style>  {#if splitOpen}
    <RuleSplitDialog
      {app}
      parts={split}
      rest={{ category: catExact ?? undefined, note, followUp }}
      {vorgaenge}
      {example}
      onclose={() => (splitOpen = false)}
      onfinish={(parts, rest, made) => {
        split = parts;
        catExact = rest.category;
        newVorgang = !!rest.category && made.includes(rest.category);
        partVorgaenge = made.filter((c) => parts.some((p) => p.category === c));
        note = rest.note;
        followUp = rest.followUp;
        splitOpen = false;
      }}
    />
  {/if}

