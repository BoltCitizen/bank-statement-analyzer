<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { categoryKey, normalizeCategory } from '../lib/names';
  import { counterparty } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  let { app }: { app: App } = $props();

  const tx = $derived(app.transactions.find((t) => t.id === app.picking));
  const cur = $derived(app.picking ? app.categories.get(app.picking) : undefined);
  let query = $state('');
  // Follow-up: editing it inline in the transaction box.
  let fuEditing = $state(false);
  let fuNote = $state('');
  let fuDue = $state('');
  const fu = $derived(app.picking ? app.followUps.get(app.picking) : undefined);
  function editFollowUp() {
    fuNote = fu ?? '';
    fuDue = (app.picking && app.followUpDue.get(app.picking)) || '';
    fuEditing = true;
  }
  async function saveFollowUp() {
    if (!tx || !fuNote.trim()) return;
    fuEditing = false;
    await app.setFollowUp(tx.id, fuNote, fuDue || null);
  }
  // Real bookings a virtual transaction may have become: same direction, closest amount and date.
  const linkCandidates = $derived.by(() => {
    if (!tx?.virtual || app.linkingVirtual !== tx.id) return [];
    const day = (d: string) => Date.parse(d) / 86_400_000;
    return app.transactions
      .filter((t) => !t.virtual && Math.sign(t.amountCents) === Math.sign(tx.amountCents) && Math.abs(day(t.date) - day(tx.date)) <= 60)
      .sort((a, b) => Math.abs(a.amountCents - tx.amountCents) - Math.abs(b.amountCents - tx.amountCents) || Math.abs(day(a.date) - day(tx.date)) - Math.abs(day(b.date) - day(tx.date)))
      .slice(0, 10);
  });

  // New categories only through their own row, which appears once "#" is typed.
  const isNew = $derived(query.trimStart().startsWith('#'));
  const typed = $derived(normalizeCategory(query.replace(/^\s*#/, '')));
  const matches = $derived.by(() => {
    const q = categoryKey(query.replace(/^\s*#/, ''));
    const words = q.split(/[\s·-]+/).filter(Boolean);
    return app.knownCategories.filter((c) => {
      const k = c.toLocaleLowerCase('de-DE');
      return words.every((w) => k.includes(w));
    });
  });
  const exists = $derived(app.knownCategories.some((c) => categoryKey(c) === categoryKey(typed)));
  const deviceName = (entryId: string) => {
    const dev = entryId.slice(0, entryId.lastIndexOf(':'));
    return app.folder?.state.devices.get(dev) ?? dev;
  };

  function first(): string | null {
    if (isNew && typed && !exists) return typed;
    return matches[0] ?? null;
  }
</script>

{#if tx}
  <div class="layer" role="dialog" aria-modal="true" aria-labelledby="pick-title">
    <header>
      <button class="icon-btn" aria-label="Schließen" onclick={() => ((app.picking = null), (app.linkingVirtual = null))}>✕</button>
      <h1 id="pick-title">Kategorie</h1>
    </header>
    <div class="content">
      <section class="box">
        <div class="row">
          <span>{counterparty(tx)}</span>
          <span class="num" class:income={tx.amountCents > 0}>{tx.pending ? '≈ ' : ''}{formatCents(tx.amountCents)}</span>
        </div>
        <span class="muted">{formatDate(tx.date)} · {tx.purpose}</span>
        {#if app.caseByTx.get(tx.id)}<span class="muted small" data-testid="tx-case">Erstattung: {app.caseByTx.get(tx.id)!.name}</span>{/if}
        {#if tx.virtual}<span class="muted small">Von Hand{tx.pending ? ' · erwartet' : ''}</span>{/if}
        {#if fuEditing}
          <div class="fu-edit">
            <label class="field"><span>Nachverfolgen</span><input bind:value={fuNote} autocomplete="off" onkeydown={(e) => e.key === 'Enter' && saveFollowUp()} /></label>
            <label class="field"><span>Bis</span><input type="date" bind:value={fuDue} /></label>
            <button class="btn filled" disabled={!fuNote.trim() || app.busy} onclick={saveFollowUp}>Speichern</button>
          </div>
        {:else if fu !== undefined}
          <p class="followup" data-testid="followup">⚑ {app.followUpDue.get(tx.id) ? `${formatDate(app.followUpDue.get(tx.id)!)} · ` : ''}{fu}</p>
        {/if}
        <div class="btns">
          {#if !fuEditing}
            <button class="btn" disabled={app.busy} onclick={editFollowUp}>{fu !== undefined ? 'Notiz ändern' : 'Nachverfolgen'}</button>
            {#if fu !== undefined}<button class="btn" disabled={app.busy} onclick={() => app.doneFollowUp(tx.id)}>Erledigt</button>{/if}
          {/if}
          {#if tx.virtual}
            <button class="btn" disabled={app.busy} onclick={() => (app.editingVirtual = tx.id)}>Ändern</button>
            <button class="btn" disabled={app.busy} onclick={() => (app.linkingVirtual = app.linkingVirtual === tx.id ? null : tx.id)}>Mit Buchung verknüpfen</button>
          {/if}
        </div>
        {#if tx.virtual && app.linkingVirtual === tx.id}
          <ul class="links" aria-label="Buchungen">
            {#each linkCandidates as c (c.id)}
              <li>
                <button class="item link" onclick={() => app.linkVirtual(tx.id, c.id)}>
                  <span>{counterparty(c)} · {formatDate(c.date)}</span><span class="num" class:income={c.amountCents > 0}>{formatCents(c.amountCents)}</span>
                </button>
              </li>
            {:else}
              <li class="muted empty">Keine Buchung in 60 Tagen um das Datum.</li>
            {/each}
          </ul>
        {/if}
        {#if cur?.conflict}
          <p class="conflict" role="note">
            ⚠ Zwei Geräte haben das gleichzeitig geändert: {deviceName(cur.conflict.loser)} „{cur.conflict.loserCategory ?? 'ohne'}“,
            {deviceName(cur.conflict.winner)} „{cur.category ?? 'ohne'}“. Es gilt die spätere Änderung, bis du hier wählst.
          </p>
        {/if}
      </section>
      <div class="search">
        <label class="field grow">
          <span>Suche</span>
          <input
            bind:value={query}
            placeholder="Kategorie, neu mit #"
            autocomplete="off"
            onkeydown={(e) => {
              const pick = first();
              if ((e.key === 'Tab' && query.trim()) || e.key === 'Enter') {
                if (pick) {
                  e.preventDefault();
                  void app.categorize(tx.id, pick);
                }
              }
            }}
          />
        </label>
        <button class="chip" class:selected={!cur?.category} onclick={() => app.categorize(tx.id, null)}>Ohne</button>
      </div>
      <ul class="box list" aria-label="Kategorien">
        {#if isNew && typed && !exists}
          <li><button class="item" onclick={() => app.categorize(tx.id, typed)}>Neu „{typed}“ anlegen</button></li>
        {/if}
        {#each matches as c (c)}
          <li>
            <button class="item" class:selected={cur?.category === c} onclick={() => app.categorize(tx.id, c)}>{c}</button>
          </li>
        {:else}
          {#if !isNew}<li class="muted empty">Keine Kategorie passt. Neu mit „#“ anlegen.</li>{/if}
        {/each}
      </ul>
    </div>
  </div>
{/if}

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
  .search {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  .grow {
    flex: 1;
  }
  .chip {
    min-height: var(--md-button-height);
    padding: 0 16px;
    border-radius: var(--md-shape-chip);
    border: 1px solid var(--md-outline);
    background: transparent;
    font: var(--md-label-large);
    cursor: pointer;
  }
  .chip.selected,
  .item.selected {
    background: var(--md-primary);
    color: var(--md-on-primary);
    border-color: transparent;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 8px 0;
    gap: 0;
  }
  .item {
    width: 100%;
    min-height: 56px;
    padding: 0 16px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .empty {
    padding: 16px;
  }
  .small {
    font-size: 0.875rem;
  }
  .followup {
    margin: 0;
    color: var(--md-primary);
  }
  .fu-edit {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .links {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .link {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: center;
    padding: 0;
  }
  .conflict {
    margin: 0;
    color: var(--md-error);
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
