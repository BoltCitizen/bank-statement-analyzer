<script lang="ts">
  import DateField from './DateField.svelte';
  import { onMount } from 'svelte';
  /**
   * The own fields of virtual transactions in "Bearbeiten" (Vincent, 2026-12-17: for one or several marked virtual ones,
   * and for a new one): Richtung, Betrag, Datum, Von/An, Verwendungszweck. A field their values differ in stays empty
   * with "Verschiedene" in grey and changes nothing until it is edited; the Richtung then has neither chosen. The Betrag
   * takes no minus (the Richtung says it) and shows its number green for Einnahme, red for Ausgabe (Vincent, 2026-12-17,
   * Frage 9 A: only the number, the field's outline stays as it is: a red outline means an error in Material 3).
   */
  let {
    income = $bindable(),
    amount = $bindable(''),
    amountMixed = false,
    date = $bindable(''),
    dateMixed = false,
    party = $bindable(''),
    partyMixed = false,
    purpose = $bindable(''),
    purposeMixed = false,
    focus = false,
  }: {
    /** undefined: theirs differ and none is chosen. */
    income?: boolean;
    amount?: string;
    amountMixed?: boolean;
    date?: string;
    dateMixed?: boolean;
    party?: string;
    partyMixed?: boolean;
    purpose?: string;
    purposeMixed?: boolean;
    /** The Betrag takes the keyboard when it opens (a new one). */
    focus?: boolean;
  } = $props();
  const id = $props.id();
  let amountEl = $state<HTMLInputElement>();
  // The Verwendungszweck is one line of text that wraps in the field (Vincent, 2026-12-26: a long one shows over several
  // lines and scrolls when space runs out; .field textarea in base.css): Enter makes no line break, a pasted one is a space.
  function noBreak(e: InputEvent) {
    if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') e.preventDefault();
  }
  function typePurpose(e: Event & { currentTarget: HTMLTextAreaElement }) {
    const el = e.currentTarget;
    if (el.value.includes('\n')) {
      const at = el.selectionStart;
      el.value = el.value.replaceAll('\n', ' ');
      el.setSelectionRange(at, at);
    }
    purpose = el.value;
  }
  onMount(() => {
    if (focus) amountEl?.focus();
  });
</script>

<div class="btns" role="radiogroup" aria-label="Richtung">
  <button class="btn" class:filled={income === false} role="radio" aria-checked={income === false} onclick={() => (income = false)}>Ausgabe</button>
  <button class="btn" class:filled={income === true} role="radio" aria-checked={income === true} onclick={() => (income = true)}>Einnahme</button>
</div>
<label class="field"
  ><span>Betrag in €</span><input
    bind:this={amountEl}
    id="{id}-amount"
    class="num"
    class:income={income === true}
    class:expense={income === false}
    inputmode="decimal"
    autocomplete="off"
    placeholder={amountMixed ? 'Verschiedene' : undefined}
    data-testid="virtual-amount"
    bind:value={amount}
    onkeydown={(e) => {
      // No minus (Vincent, 2026-12-17): the Richtung says whether it is spent or received.
      if (e.key === '-' || e.key === '−') e.preventDefault();
    }}
    oninput={() => {
      if (/[-−]/.test(amount)) amount = amount.replace(/[-−]/g, '');
    }}
  /></label
>
<DateField label="Datum" bind:value={date} placeholder={dateMixed ? 'Verschiedene' : undefined} />
<label class="field"><span>{income === true ? 'Von' : income === false ? 'An' : 'Von / An'}</span><input bind:value={party} autocomplete="off" placeholder={partyMixed ? 'Verschiedene' : undefined} /></label>
<label class="field"><span>Verwendungszweck</span><textarea rows="1" value={purpose} autocomplete="off" placeholder={purposeMixed ? 'Verschiedene' : undefined} onbeforeinput={noBreak} oninput={typePurpose}></textarea></label>
