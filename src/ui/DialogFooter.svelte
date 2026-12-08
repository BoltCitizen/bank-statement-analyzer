<script lang="ts">
  import type { Snippet } from 'svelte';
  /**
   * The bottom row of every dialog, the same everywhere (Vincent, 2026-12-07: same purpose, same component): what is
   * still missing on the left, the buttons on the right with the primary one last (Material: the confirming action at
   * the end). status undefined: the dialog has nothing to report, so no status line.
   */
  let {
    status,
    bad = false,
    testid,
    full = false,
    children,
  }: {
    status?: string | null;
    /** The status is an error (red), not just what is missing. */
    bad?: boolean;
    testid?: string;
    /** The dialog fills the window (the rule editor): the row spans it instead of the 720 px column. */
    full?: boolean;
    children: Snippet;
  } = $props();
</script>

<footer class:full>
  {#if status !== undefined}
    <p class="status" class:bad role="status" data-testid={testid}>{status ?? ''}</p>
  {:else}
    <span class="status none"></span>
  {/if}
  <div class="btns">{@render children()}</div>
</footer>

<style>
  /* Narrow window with wide buttons: the status gets its own line above them instead of a thin column. The break
     depends on the basis, not the text, so a changing status never moves the buttons. */
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  footer.full {
    max-width: none;
  }
  .status {
    flex: 1 1 10rem;
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--md-on-surface-variant);
  }
  .status.none {
    flex-basis: 0;
  }
  .status.bad {
    color: var(--md-error);
  }
  .btns {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    margin-left: auto;
    gap: 8px;
  }
  @media (min-width: 600px) and (min-height: 480px) {
    footer.full {
      padding-left: 24px;
      padding-right: 24px;
    }
  }
</style>
