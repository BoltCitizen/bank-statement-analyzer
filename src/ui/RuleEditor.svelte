<script lang="ts">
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
    suggestedName,
    toTokens,
    type Cond,
    type Suggestion,
    type Token,
  } from '../lib/rules/chips';
  import { fieldKind, type Field } from '../lib/rules/ast';
  import { parseCondition } from '../lib/rules/parse';
  import { evaluate } from '../lib/rules/evaluate';
  import TxTable from './TxTable.svelte';
  import type { RowContext } from '../lib/table';
  import { typedPath } from '../lib/catsearch';
  let { app }: { app: App } = $props();

  // The editor works on a copy taken when it opens.
  const id = untrack(() => app.editingRule ?? '');
  const existing = untrack(() => app.rules.find((r) => r.entry.rule === id)?.entry);
  const draft = untrack(() => app.ruleDraft);
  const initial = existing ? safeTokens(existing.when) : draft ? safeTokens(draft.when) : [];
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
  let catExact = $state<string | null>(existing?.category ?? (draft?.category ? typedPath(draft.category) : null) ?? null);
  const chooseCategory = () => (app.pickCategory = { current: catExact, onpick: (c) => (catExact = c) });
  // The rule's own Name (stored as "comment", the Python app's rule_comment) and its Kommentar (Vincent, 2026-12-07: two fields).
  let comment = $state(existing?.comment ?? draft?.comment ?? '');
  // A new rule suggests its Name from the other party (never the account holder), else the group's Kriterium; it
  // follows the condition until the Name is edited by hand (Vincent, 2026-12-07). It looks at the transactions the
  // rule was made from, else at the ones it matches.
  let nameTouched = $state(!!existing);
  $effect(() => {
    const ids = draft?.ids ? new Set(draft.ids) : null;
    const txs = ids ? app.transactions.filter((t) => ids.has(t.id)) : (matches ?? []);
    const name = suggestedName(tokens, txs) ?? draft?.comment ?? '';
    if (!untrack(() => nameTouched)) comment = name;
  });
  let note = $state(existing?.note ?? '');
  // Nachverfolgen for the transactions the rule takes out of Kategorisieren, saved with the rule (Vincent, 2026-12-07).
  let followUp = $state('');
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
  const matches = $derived.by(() => {
    if (!checked.when) return null;
    const node = parseCondition(checked.when);
    const st = app.folder?.state;
    return app.transactions.filter((t) => evaluate(node, { row: t.row, comment: st?.comments.get(t.id), followUp: st?.followUps.get(t.id) ?? null }));
  });

  // Of the matches, those a new rule would actually categorize: it goes last, so only those without any category yet.
  const fresh = $derived(existing ? null : (matches ?? []).filter((t) => !app.effective.get(t.id)));
  let showMatches = $state(false);
  // Collapsed by default (Vincent, 2026-12-07); open, the shared table lists every match in the stored order.
  const ctx: RowContext = {
    category: (t) => app.effective.get(t.id)?.category ?? '',
    comment: (t) => app.notes.get(t.id) ?? '',
  };

  const problem = $derived(checked.message ?? (!catExact ? 'Kategorie wählen.' : null));
  const problemBad = $derived(checked.states.includes('bad'));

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
    if (!checked.when || !catExact) return;
    const affected = (matches ?? []).filter((t) => !app.categories.get(t.id)?.category).map((t) => t.id);
    await app.saveRule({ rule: id, when: checked.when, category: catExact, comment: comment.trim(), note: note.trim(), followUp: { ids: affected, note: followUp } });
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="rule-title">
  <header>
    <button class="icon-btn" aria-label="Schließen" onclick={() => app.closeRuleEditor()}><Icon name="close" /></button>
    <h1 id="rule-title">{existing ? 'Regel' : 'Neue Regel'}</h1>
  </header>
  <div class="content">
    <section class="box">
      <h2 id="cond-label">Bedingung</h2>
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
            <button class="icon-btn" aria-label="Zurück" onclick={closeChip}>←</button>
            <h1>Bedingung</h1>
          </header>
          <div class="content chip-edit">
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
              <label class="field">
                <span>Datum</span>
                <input type="date" value={c.values[0] ?? ''} oninput={(e) => (c.values = [(e.currentTarget as HTMLInputElement).value])} />
              </label>
            {/if}
          {/if}
          <button class="btn filled" aria-keyshortcuts="Control+Enter F" title="Strg+Enter" onclick={closeChip}><Mn text="Fertig" k="F" /></button>
          </div>
        </div>
      {/if}
    </section>

    <section class="box" aria-label="Betroffene Umsätze">
      <button class="fold" aria-expanded={showMatches} aria-controls="rule-matches" onclick={() => (showMatches = !showMatches)}>
        <h2>Betroffene Umsätze <span class="num" data-testid="matches">{matches ? matches.length : '–'}</span></h2>
        <span class="arrow" class:open={showMatches}><Icon name="expand" /></span>
      </button>
      <p class="muted" role="status" data-testid="matches-note">
        {#if !matches}Bedingung noch unvollständig.{:else if fresh}<span class="num">{fresh.length}</span> davon ohne Kategorie.{/if}
      </p>
      <label class="field">
        <span>Nachverfolgen</span>
        <input bind:value={followUp} autocomplete="off" placeholder="Notiz für diese Umsätze, falls nötig" />
      </label>
      {#if showMatches && matches?.length}
        <div class="matches" id="rule-matches">
          <TxTable {app} rows={matches ?? []} {ctx} sel={null} toggle={() => {}} testid="rule-tx" />
        </div>
      {/if}
    </section>

    <section class="box" aria-label="Regel">
      <h2>Regel</h2>
      <div class="row">
        <span class="muted">Kategorie</span>
        <button class="btn" class:filled={!catExact} data-testid="rule-category" onclick={chooseCategory}>{catExact ?? 'Kategorie wählen'}</button>
      </div>
      <label class="field">
        <span>Name</span>
        <input bind:value={comment} oninput={() => (nameTouched = true)} autocomplete="off" placeholder="Name der Regel, falls nötig" />
      </label>
      <label class="field">
        <span>Kommentar</span>
        <input bind:value={note} autocomplete="off" placeholder="Zur Regel, falls nötig" />
      </label>
    </section>
  </div>
  <footer>
    <p class="problem" class:bad={problemBad} role="status" data-testid="rule-problem">{problem ?? ''}</p>
    <button class="btn filled" aria-keyshortcuts="Control+Enter S" title="Strg+Enter" disabled={!!problem || app.busy} onclick={save}><Mn text="Speichern" k="S" /></button>
  </footer>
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
  .btn.text {
    border: none;
  }
  footer {
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .problem {
    min-height: 1.5rem;
    color: var(--md-on-surface-variant);
  }
  .problem.bad {
    color: var(--md-error);
  }
  @media (min-width: 600px) and (min-height: 480px) {
    .content,
    header,
    footer {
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
</style>
