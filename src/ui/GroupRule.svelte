<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import type { Group } from '../lib/group';
  import { suggestCondition } from '../lib/group';
  import { whenLabel } from '../lib/rules/chips';
  import { parseCondition } from '../lib/rules/parse';
  import { evaluate } from '../lib/rules/evaluate';
  import { counterparty, type Transaction } from '../lib/transactions';
  import { formatCents, formatDate } from '../lib/format';
  import CategoryInput from './CategoryInput.svelte';
  /** The group as a rule proposal (Python: "Selected group", then "New rule"): criterion, category, comment. */
  let { app, group, members }: { app: App; group: Group | null; members: Transaction[] } = $props();

  // The rule starts like the Python app's suggestion: everything the group's transactions share (Vincent, 2026-11-30).
  const when = $derived(suggestCondition(members, app.folder?.state.exclusions ?? [], app.groupSettings) ?? group?.when ?? '');
  let query = $state('');
  let chosen = $state<string | null>(null);
  let comment = $state('');

  // What the rule would hit (all transactions, like the editor), and which of them it would categorize:
  // a new rule goes last, so only those without any category so far.
  const hits = $derived.by(() => {
    if (!when) return [];
    const node = parseCondition(when);
    const st = app.folder?.state;
    return app.transactions.filter((t) => evaluate(node, { row: t.row, comment: st?.comments.get(t.id), followUp: st?.followUps.get(t.id) ?? null }));
  });
  const fresh = $derived(hits.filter((t) => !app.effective.get(t.id)));
  let showHits = $state(false);

  async function save() {
    if (!chosen || !when) return;
    await app.saveRule({ rule: '', when, category: chosen, comment: comment.trim() });
  }
</script>

{#if when}
  <section class="box rule" aria-label="Regel">
    <h2>Regel</h2>
    <div class="part">
      <span class="label muted">Kriterium</span>
      <span class="cond" data-testid="rule-when">{whenLabel(when)}</span>
      <button class="btn" disabled={app.busy} onclick={() => ((app.ruleDraft = { when, category: chosen ?? query, comment }), (app.editingRule = ''))}>Bedingung ändern</button>
    </div>
    <div class="row hits">
      <span data-testid="rule-hits">Trifft <span class="num">{hits.length}</span>, davon <span class="num">{fresh.length}</span> ohne Kategorie</span>
      {#if hits.length}<button class="btn text" aria-expanded={showHits} onclick={() => (showHits = !showHits)}>{showHits ? 'Zuklappen' : 'Treffer zeigen'}</button>{/if}
    </div>
    {#if showHits}
      <ul class="hitlist" aria-label="Treffer der Regel">
        {#each hits as t (t.id)}
          {@const eff = app.effective.get(t.id)}
          <li>
            <span class="name"><span>{counterparty(t)}</span><span class="muted">{formatDate(t.date)} · {eff?.category ?? 'ohne Kategorie'}</span></span>
            <span class="num" class:income={t.amountCents > 0}>{formatCents(t.amountCents)}</span>
          </li>
        {/each}
      </ul>
    {/if}
    <CategoryInput {app} bind:query bind:chosen />
    <label class="field">
      <span>Kommentar</span>
      <input bind:value={comment} autocomplete="off" />
    </label>
    <button class="btn filled" disabled={app.busy || !chosen} onclick={save}>Regel speichern</button>
  </section>
{/if}

<style>
  .part {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 1.125rem;
  }
  /* A full rule can be long: body size, not a title. */
  .cond {
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .hits {
    min-height: 48px;
    flex-wrap: wrap;
  }
  .btn.text {
    border: none;
  }
  .hitlist {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 40vh;
    overflow: auto;
  }
  .hitlist li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 4px 0;
  }
  .hitlist li + li {
    border-top: 1px solid var(--md-outline-variant);
  }
  .name {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
</style>
