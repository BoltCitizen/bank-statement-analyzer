<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { datePick } from '../lib/datepick.svelte';
  /**
   * A date, always shown as TT.MM.JJJJ whatever the browser's language (Vincent, 2026-12-08: "Daten sollen mit Punkt
   * sein"); the browser's own date field shows its language's format. Typed (also "1.2.26", "01022026" or with ",") or
   * picked in the calendar behind the icon (Material's date input with a calendar; the app's own "Datum wählen", since
   * the browser's spoke its own language, Vincent 2026-12-08). min and max keep it inside, e.g. the dates with bookings
   * in Auswertung; first and last (the first and newest booking) give the calendar "Erster/Letzter verfügbarer Tag".
   * value is ISO ("2026-05-29"), "" for none.
   */
  let {
    label,
    value = $bindable(''),
    onchange,
    min,
    max,
    first,
    last,
    placeholder = 'TT.MM.JJJJ',
  }: {
    /** Grey in the empty field ("Verschiedene" when several differ). */
    placeholder?: string;
    label: string;
    value?: string;
    /** Called with each committed date: while typing once the year has four digits, else when the field is left. */
    onchange?: (iso: string) => void;
    min?: string;
    max?: string;
    first?: string;
    last?: string;
  } = $props();

  const uid = $props.id();
  const show = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '');
  let text = $state(untrack(() => show(value)));
  let editing = false;
  let bad = $state(false);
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
    commit(true);
    datePick.req = {
      label,
      value,
      min,
      max,
      first,
      last,
      pick: (iso) => {
        text = show(iso);
        commit(true);
      },
    };
  }
</script>

<!-- The label names the typed field only, not the calendar button beside it. -->
<div class="field">
  <label id="{uid}-label" for={uid}>{label}</label>
  <span class="date">
    <input
      id={uid}
      bind:value={text}
      inputmode="decimal"
      autocomplete="off"
      {placeholder}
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
    <button class="icon-btn" type="button" aria-label="Kalender öffnen" aria-describedby="{uid}-label" aria-haspopup="dialog" onclick={openPicker}><Icon name="calendar" /></button>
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
  small {
    color: var(--md-error) !important;
  }
</style>
