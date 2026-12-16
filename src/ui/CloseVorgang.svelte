<script lang="ts">
  import type { App } from '../lib/app.svelte';
  import { CATEGORY_SEP } from '../lib/names';
  import { KEY, primary } from '../lib/shortcuts';
  import DialogFooter from './DialogFooter.svelte';
  import Mn from './Mn.svelte';
  /**
   * The question before a Vorgang that rules lead to is closed (Vincent, 2026-12-08: "Ich kann abschließen, aber dann
   * greift die Regel nicht mehr, oder sie wird … gelöscht", his choice 2 "aber mit Frage nach Bestätigung zum Löschen").
   * It names the rules and what happens to their transactions; "Löschen und abschließen" does it as one step
   * (app.closeWithRules), "Abbrechen", the back gesture and Escape change nothing. A small question: a window over the
   * greyed, locked screen on every size (App-Präferenzen; Material basic dialog).
   */
  let { app, path }: { app: App; path: string } = $props();

  const name = $derived(path.split(CATEGORY_SEP).at(-1) ?? path);
  const rules = $derived(app.categoryUse(path).rules);
  const count = $derived(app.ruleTransactions(rules).length);
  // A rule as its editor names it, with its Name if it has one: "Regel 3 „HVV“".
  const label = (r: string) => {
    const n = app.rules.find((x) => x.entry.rule === r)?.entry.comment;
    return `Regel ${app.ruleNumbers.get(r) ?? ''}`.trim() + (n ? ` „${n}“` : '');
  };
  const text = $derived.by(() => {
    const n = rules.length;
    const which = n === 1 ? `${label(rules[0]!)} führt hierher.` : `Diese ${n} Regeln führen hierher: ${rules.map(label).join(', ')}.`;
    const txs =
      count === 0 ? '.' : count === 1 ? '; der eine Umsatz, den sie zuordnen, bleibt, wo er ist, manuell zugeordnet.' : `; die ${count} Umsätze, die sie zuordnen, bleiben, wo sie sind, manuell zugeordnet.`;
    return `${which} Abschließen löscht ${n === 1 ? 'sie' : 'sie alle'}${txs}`;
  });
</script>

<div class="scrim" aria-hidden="true"></div>
<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="closev-title" aria-describedby="closev-text" data-testid="close-vorgang-question">
  <h1 id="closev-title">„{name}“ abschließen?</h1>
  <p id="closev-text">{text}</p>
  <DialogFooter>
    <button class="btn" onclick={() => (app.confirmingClose = null)}>Abbrechen</button>
    <button class="btn filled" aria-keyshortcuts={primary(KEY.delete)} title="Strg+Enter" disabled={app.busy} onclick={() => app.closeWithRules(path)}>
      <Mn text="Löschen und abschließen" k={KEY.delete} />
    </button>
  </DialogFooter>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgb(0 0 0 / 0.32);
  }
  .dialog {
    position: fixed;
    z-index: 20;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: min(560px, calc(100vw - 48px));
    max-height: calc(100vh - 48px);
    overflow: auto;
    padding: 24px 8px 8px;
    border-radius: var(--md-shape-dialog);
    background: var(--md-surface-container-high);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  h1 {
    margin: 0;
    padding: 0 16px;
    font: var(--md-headline-small);
  }
  p {
    margin: 0;
    padding: 0 16px;
    color: var(--md-on-surface-variant);
  }
</style>
