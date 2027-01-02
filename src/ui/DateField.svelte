<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { correctDate, isWhole, parseTyped } from '../lib/dateinput';
  import { datePattern, dates } from '../lib/dates.svelte';
  import { showDate } from '../lib/format';
  import { datePick } from '../lib/datepick.svelte';
  /**
   * A date, shown as TT.MM.JJJJ whatever the browser's language (Vincent, 2026-12-08: "Daten sollen mit Punkt
   * sein"), or as JJJJ-MM-TT when Einstellungen says year first (2026-12-27); the browser's own date field shows its language's format. Typed (also "1.2.26", "01022026" or with ",") or
   * picked in the calendar behind the icon (Material's date input with a calendar; the app's own "Datum wählen", since
   * the browser's spoke its own language, Vincent 2026-12-08). min and max keep it inside, e.g. the dates with bookings
   * in Kategorien; a day that doesn't exist becomes the month's last one while typing (correctDate).
   * first and last (the first and newest booking) give the calendar "Erster/Letzter verfügbarer Tag".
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
    placeholder = datePattern(),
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
  const show = (iso: string) => (iso ? showDate(iso) : '');
  let text = $state(untrack(() => show(value)));
  let editing = false;
  let bad = $state(false);
  $effect(() => {
    const v = value;
    if (!untrack(() => editing)) text = show(v);
  });

  /** A date that doesn't exist is corrected in place, the cursor stays. Never while deleting: 31.12. on its way to
   *  31.05. may pass through "31.2". */
  let typed = '';
  function typing(e: Event & { currentTarget: HTMLInputElement }) {
    const el = e.currentTarget;
    const right = el.value.length < typed.length ? el.value : correctDate(el.value, false, dates.yearFirst);
    if (right !== el.value) {
      const at = el.selectionStart;
      el.value = right;
      el.setSelectionRange(at, at);
      text = right;
    }
    typed = right;
    commit(false);
  }
  function commit(final: boolean) {
    if (final) text = correctDate(text, true, dates.yearFirst);
    let iso = parseTyped(text, dates.yearFirst);
    if (iso === null || (!final && iso && !isWhole(text))) {
      if (final) bad = iso === null;
      return;
    }
    if (iso && min && iso < min) iso = min;
    if (iso && max && iso > max) iso = max;
    bad = false;
    if (final) typed = text = show(iso);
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
      onfocus={() => {
        editing = true;
        typed = text;
      }}
      oninput={typing}
      onblur={() => {
        editing = false;
        commit(true);
      }}
      onkeydown={(e) => e.key === 'Enter' && commit(true)}
    />
    <button class="icon-btn" type="button" aria-label="Kalender öffnen" aria-describedby="{uid}-label" aria-haspopup="dialog" onclick={openPicker}><Icon name="calendar" /></button>
  </span>
  {#if bad}<small id="{uid}-error">Datum als {datePattern()}</small>{/if}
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
