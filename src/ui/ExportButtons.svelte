<script lang="ts">
  import type { Snippet } from 'svelte';
  import { EXPORT_FORMATS, exportFile, exportName, type DayRange, type ExportFormat, type Sheet } from '../lib/export';
  import { localDay } from '../lib/log/merge';
  import Icon from './Icon.svelte';
  /**
   * "Exportieren" with a button per format, the same in Auswertung (the tree) and on a category's screen (its bookings,
   * Vincent, 2026-12-27). The file is made on the tap, saved through the browser's download; the button then shows a
   * check for 2 s, as wide as before. Its name starts with the day of the export and ends with the days its data cover
   * (Vincent, 2027-01-01).
   */
  let {
    sheet,
    name,
    range,
    tab,
    disabled = false,
    children,
  }: {
    /** What the file holds, asked for on the tap. */
    sheet: () => Sheet;
    /** What the file holds, for its name. */
    name: string;
    /** The days its data cover, for its name, asked for on the tap. */
    range: () => DayRange | null;
    /** The name of the table inside ODS and XLSX. */
    tab: string;
    disabled?: boolean;
    /** Choices for the export, before the buttons. */
    children?: Snippet;
  } = $props();

  let exported = $state<ExportFormat | null>(null);
  function download(format: ExportFormat) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(exportFile(sheet(), format, tab));
    a.download = `${exportName(name, range(), localDay(new Date().toISOString()))}.${format}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    exported = format;
    setTimeout(() => exported === format && (exported = null), 2000);
  }
</script>

<div class="export">
  <span class="muted">Exportieren</span>
  <div class="btns">
    {@render children?.()}
    {#each EXPORT_FORMATS as f (f.format)}
      <button class="btn" {disabled} onclick={() => download(f.format)}>
        {#if exported === f.format}<Icon name="check" /><span class="hidden-label">{f.label}</span>{:else}<Icon name="download" />{f.label}{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .export {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .hidden-label {
    visibility: hidden;
    width: 0;
    overflow: hidden;
  }
</style>
