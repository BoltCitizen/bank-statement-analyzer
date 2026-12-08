<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  /**
   * A date, always shown as TT.MM.JJJJ whatever the browser's language (Vincent, 2026-12-08: "Daten sollen mit Punkt
   * sein"); the browser's own date field shows its language's format. Typed (also "1.2.26", "01022026" or with ",") or
   * picked in the calendar behind the icon (the browser's own picker; Material's date input with a calendar). min and
   * max keep it inside, e.g. the dates with bookings in Auswertung. value is ISO ("2026-05-29"), "" for none.
   */
  let {
    label,
    value = $bindable(''),
    onchange,
    min,
    max,
  }: {
    label: string;
    value?: string;
    /** Called with each committed date: while typing once the year has four digits, else when the field is left. */
    onchange?: (iso: string) => void;
    min?: string;
    max?: string;
  } = $props();

  const uid = $props.id();
  const show = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '');
  let text = $state(untrack(() => show(value)));
  let editing = false;
  let bad = $state(false);
  let picker = $state<HTMLInputElement>();
  $effect(() => {
    const v = value;
    if (!untrack(() => editing)) text = show(v);
  });

  /** "" for empty, null when it is no date. Two-digit years are 20xx. */
  function parse(t: string): string | null {
    const s = t.trim();
    if (!s) return '';
    const m = /^(\d{1,2})[.,/-](\d{1,2})[.,/-](\d{2}|\d{4})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(s);
    if (!m) return null;
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3]!.length === 2 ? `20${m[3]}` : m[3])];
    const date = new Date(Date.UTC(y, mo - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
    return date.toISOString().slice(0, 10);
  }
  function commit(final: boolean) {
    let iso = parse(text);
    if (iso === null || (!final && iso && !/\d{4}$/.test(text.trim()) && !/^\d{8}$/.test(text.trim()))) {
      if (final) bad = iso === null;
      return;
    }
    if (iso && min && iso < min) iso = min;
    if (iso && max && iso > max) iso = max;
    bad = false;
    if (final) text = show(iso);
    if (iso === value) return;
    value = iso;
    onchange?.(iso);
  }
  function openPicker() {
    try {
      picker?.showPicker();
    } catch {
      picker?.focus();
    }
  }
</script>

<!-- The label names the typed field only, not the calendar button beside it. -->
<div class="field">
  <label for={uid}>{label}</label>
  <span class="date">
    <input
      id={uid}
      bind:value={text}
      inputmode="decimal"
      autocomplete="off"
      placeholder="TT.MM.JJJJ"
      aria-invalid={bad}
      aria-describedby={bad ? `${uid}-error` : undefined}
      onfocus={() => (editing = true)}
      oninput={() => commit(false)}
      onblur={() => {
        editing = false;
        commit(true);
      }}
      onkeydown={(e) => e.key === 'Enter' && commit(true)}
    />
    <button class="icon-btn" type="button" aria-label="Kalender öffnen" onclick={openPicker}><Icon name="calendar" /></button>
    <input
      bind:this={picker}
      class="picker"
      type="date"
      tabindex="-1"
      aria-hidden="true"
      {value}
      {min}
      {max}
      onchange={(e) => {
        text = show(e.currentTarget.value);
        commit(true);
      }}
    />
  </span>
  {#if bad}<small id="{uid}-error">Datum als TT.MM.JJJJ</small>{/if}
</div>

<style>
  .date {
    position: relative;
    display: flex;
  }
  .date > input:first-child {
    flex: 1;
    min-width: 0;
    padding-right: 48px;
  }
  .date > input[aria-invalid='true'] {
    border-color: var(--md-error);
  }
  .icon-btn {
    position: absolute;
    right: 4px;
    top: 50%;
    transform: translateY(-50%);
  }
  /* The browser's picker opens from here; the field itself is never seen. */
  .picker {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 1px;
    height: 1px;
    min-height: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
  }
  small {
    color: var(--md-error) !important;
  }
</style>
