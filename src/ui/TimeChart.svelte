<script lang="ts">
  import { amountTicks, stack, timeTicks, type Bucket, type Step } from '../lib/chart';
  /**
   * Diagramme over time: a line per category, or one bar per unit with the categories piled up. A point is pointed at with the mouse, tapped, dragged to with a finger or reached with ← →;
   * its values stand in the legend, so nothing floats over them. A unit that is only partly there is dashed, its bar paler.
   */
  let {
    step,
    list,
    lines,
    bars = false,
    at,
    onat,
    text,
  }: {
    step: Step;
    list: Bucket[];
    lines: { key: string; light: string; dark: string; values: number[] }[];
    bars?: boolean;
    /** The pointed bucket. */
    at: number;
    onat: (i: number) => void;
    /** What the pointed bucket holds, for screen readers. */
    text: string;
  } = $props();

  let width = $state(0);
  let height = $state(0);
  const CHAR = 7.3; // Roboto Mono 12 px
  const TOP = 10;
  const BOTTOM = 28;
  const euro = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
  const axis = (v: number) => `${euro.format(v).replace('-', '−')} €`;

  const pieces = $derived(bars ? stack(lines.map((l) => l.values)) : []);
  const extent = $derived.by(() => {
    let min = 0;
    let max = 0;
    for (const row of bars ? pieces.map((p) => p.map(([, end]) => end)) : lines.map((l) => l.values))
      for (const v of row) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    return { min, max };
  });
  const ticks = $derived(amountTicks(extent.min, extent.max, height < 260 ? 4 : 5));
  const left = $derived(Math.ceil(Math.max(...ticks.map((t) => axis(t).length)) * CHAR) + 8);
  const right = 12;
  const band = $derived(Math.max(0, width - left - right) / Math.max(1, list.length));
  const thick = $derived(Math.max(1, Math.min(48, band * 0.72)));
  const x = (i: number) => left + band * (i + 0.5);
  const y = (cents: number) => {
    const lo = ticks[0]!;
    const hi = ticks.at(-1)!;
    return TOP + (1 - (cents / 100 - lo) / (hi - lo)) * Math.max(0, height - TOP - BOTTOM);
  };
  const names = $derived.by(() => {
    const w = Math.max(...list.map((b) => b.label.length)) * CHAR;
    return timeTicks(step, list, Math.floor((width - left - right) / (w + 16))).map((i) => {
      // A name at the edge moves inside, never cut.
      const half = (list[i]!.label.length * CHAR) / 2;
      return { i, x: Math.min(Math.max(x(i), half), width - half) };
    });
  });
  /** Solid between two whole units, dashed where one is only partly there. */
  function path(values: number[], dashed: boolean): string {
    let d = '';
    let open = false;
    for (let i = 1; i < values.length; i++) {
      const part = !!(list[i - 1]?.part || list[i]?.part);
      if (part !== dashed) {
        open = false;
        continue;
      }
      if (!open) d += `M${x(i - 1).toFixed(1)},${y(values[i - 1]!).toFixed(1)}`;
      d += `L${x(i).toFixed(1)},${y(values[i]!).toFixed(1)}`;
      open = true;
    }
    return d;
  }

  function point(e: PointerEvent) {
    // A finger or pen only while it touches; a mouse always.
    if (e.type === 'pointermove' && e.pointerType !== 'mouse' && !e.buttons) return;
    if (!band) return;
    const box = (e.currentTarget as Element).getBoundingClientRect();
    onat(Math.min(list.length - 1, Math.max(0, Math.floor((e.clientX - box.left - left) / band))));
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onat(Math.min(list.length - 1, Math.max(0, to)));
  }
</script>

<div class="chart" bind:clientWidth={width} bind:clientHeight={height}>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="face"
    role="slider"
    tabindex="0"
    aria-label="Zeitpunkt im Diagramm"
    aria-valuemin={0}
    aria-valuemax={list.length - 1}
    aria-valuenow={at}
    aria-valuetext={text}
    data-testid="chart"
    onpointerdown={point}
    onpointermove={point}
    {onkeydown}
  >
    {#if width && height}
      <svg {width} {height} aria-hidden="true">
        {#each ticks as t (t)}
          <line class="grid" class:zero={t === 0} x1={left} x2={width - right} y1={y(t * 100)} y2={y(t * 100)} />
          <text x={left - 8} y={y(t * 100) + 4} text-anchor="end">{axis(t)}</text>
        {/each}
        {#each names as n (n.i)}<text x={n.x} y={height - 8} text-anchor="middle">{list[n.i]!.label}</text>{/each}
        {#if bars}<rect class="band" x={left + band * at} y={TOP} width={band} height={Math.max(0, height - TOP - BOTTOM)} />{:else}<line class="at" x1={x(at)} x2={x(at)} y1={TOP} y2={height - BOTTOM} />{/if}
        {#each lines as l, k (l.key)}
          <g class="line" style:--light={l.light} style:--dark={l.dark} data-testid="chart-line">
            {#if bars}
              {#each pieces[k] ?? [] as [a, z], i (i)}
                {#if a !== z}<rect class:part={list[i]?.part} x={x(i) - thick / 2} width={thick} y={y(Math.max(a, z))} height={Math.max(1, Math.abs(y(a) - y(z)) - (band >= 8 ? 1 : 0))} />{/if}
              {/each}
            {:else}
            <path d={path(l.values, false)} />
            <path class="part" d={path(l.values, true)} />
            {#if band >= 20}
              {#each l.values as v, i (i)}<circle cx={x(i)} cy={y(v)} r="3" />{/each}
            {/if}
            <circle class="on" cx={x(at)} cy={y(l.values[at] ?? 0)} r="5" />
            {/if}
          </g>
        {/each}
      </svg>
    {/if}
  </div>
</div>

<style>
  .chart {
    position: relative;
    height: clamp(200px, 34dvh, 560px);
    min-width: 0;
  }
  /* A finger moves the point sideways and still scrolls the page up and down. */
  .face {
    position: absolute;
    inset: 0;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    border-radius: var(--md-shape-field);
  }
  .face:focus-visible {
    outline: 2px solid var(--md-primary);
  }
  svg {
    display: block;
  }
  text {
    font: 12px var(--md-font-number);
    fill: var(--md-on-surface-variant);
  }
  .grid {
    stroke: var(--md-outline-variant);
    opacity: 0.55;
  }
  .grid.zero {
    stroke: var(--md-outline);
    opacity: 1;
  }
  .at {
    stroke: var(--md-on-surface-variant);
  }
  .line {
    --c: var(--light);
  }
  @media (prefers-color-scheme: dark) {
    .line {
      --c: var(--dark);
    }
  }
  path {
    fill: none;
    stroke: var(--c);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  path.part {
    stroke-dasharray: 3 6;
  }
  .line rect {
    fill: var(--c);
  }
  .line rect.part {
    opacity: 0.55;
  }
  .band {
    fill: var(--md-on-surface);
    opacity: 0.12;
  }
  circle {
    fill: var(--c);
  }
  circle.on {
    stroke: var(--list-bg);
    stroke-width: 2;
  }
</style>
