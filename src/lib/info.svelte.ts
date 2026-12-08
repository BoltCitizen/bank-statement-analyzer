/**
 * An explanation behind an ⓘ (only where Vincent asks for one; the UI should explain itself). One at a time, shown by
 * src/ui/InfoLayer.svelte above every other layer; the back gesture and Escape close it like any layer (App.svelte).
 */
export interface InfoRequest {
  title: string;
  intro?: string;
  items: { term: string; text: string }[];
}

export const info = $state<{ req: InfoRequest | null }>({ req: null });
