<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  /**
   * The input of every field that can hold a long text: Von/An and Verwendungszweck of a virtual one, every Kommentar
   * and Nachverfolgen (Vincent, 2026-12-26). One line of text that wraps in the field: it grows up to six lines, then
   * scrolls (.field textarea in base.css). Enter makes no line break, a pasted one becomes a space.
   */
  let {
    value = $bindable(''),
    el = $bindable(),
    oninput,
    ...rest
  }: Omit<HTMLTextareaAttributes, 'value' | 'oninput'> & { value?: string; el?: HTMLTextAreaElement; oninput?: () => void } = $props();
  function noBreak(e: InputEvent) {
    if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') e.preventDefault();
  }
  function typed(e: Event & { currentTarget: HTMLTextAreaElement }) {
    const t = e.currentTarget;
    if (t.value.includes('\n')) {
      const at = t.selectionStart;
      t.value = t.value.replaceAll('\n', ' ');
      t.setSelectionRange(at, at);
    }
    value = t.value;
    oninput?.();
  }
</script>

<textarea {...rest} bind:this={el} rows="1" autocomplete="off" {value} onbeforeinput={noBreak} oninput={typed}></textarea>
