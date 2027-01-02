<script lang="ts">
  import CategoryName from './CategoryName.svelte';
  import { formatCents } from '../lib/format';
  import type { App } from '../lib/app.svelte';
  import { amountTicks, stack, timeTicks, type Bucket, type Step } from '../lib/chart';
  /**
   * Diagramme over time: a line per category, or one bar per unit with the categories piled up. A point is pointed at with the mouse, tapped, dragged to with a finger or reached with ← →;
   * its values stand in the legend. Exactly on a point or on a
   * piece of a bar, its category and value stand there too (Vincent, 2027-01-02). A unit that is only partly there is dashed, its bar paler. Means are dotted horizontal lines:
   * one per line, or one for the whole bars.
   */
  let {
    app,
    step,
    list,
    lines,
    bars = false,
    total = null,
    at,
    onat,
    text,
  }: {
    app: App;
    step: Step;
    list: Bucket[];
    lines: { key: string; path: string; rest: boolean; light: string; dark: string; values: number[]; mean: number | null }[];
    bars?: boolean;
    /** With bars: the mean of everything in a bar. */
    total?: number | null;
    /** The pointed bucket, or -1. */
    at: number;
    /** -1: the mouse left the chart. */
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

  /** The category whose point or piece of a bar is under the pointer. */
  let hit = $state<{ i: number; key: string } | null>(null);
  function find(i: number, px: number, py: number, reach: number): { i: number; key: string } | null {
    let best = -1;
    if (bars) {
      if (Math.abs(px - x(i)) <= Math.max(thick, 2 * (reach - 8)) / 2)
        best = pieces.findIndex((p) => p[i]![0] !== p[i]![1] && py >= y(Math.max(...p[i]!)) && py <= y(Math.min(...p[i]!)));
    } else {
      let near = reach;
      lines.forEach((l, k) => {
        const d = Math.hypot(px - x(i), py - y(l.values[i]!));
        if (d <= near) [near, best] = [d, k]; // where two are equal, the one drawn on top
      });
    }
    return best < 0 ? null : { i, key: lines[best]!.key };
  }
  /** What stands at it, and where: beside it, on the side with more room. */
  const tip = $derived.by(() => {
    const k = hit && hit.i === at ? lines.findIndex((l) => l.key === hit!.key) : -1;
    const l = lines[k];
    if (!l) return null;
    const v = l.values[at] ?? 0;
    const top = bars ? (y(pieces[k]![at]![0]) + y(pieces[k]![at]![1])) / 2 : y(v);
    const gap = (bars ? thick / 2 : 5) + 6;
    const before = x(at) > width / 2;
    return { l, v, room: (before ? x(at) : width - x(at)) - gap, top: Math.min(Math.max(top, 28), height - 28), left: before ? undefined : x(at) + gap, right: before ? width - x(at) + gap : undefined };
  });

  function point(e: PointerEvent) {
    // A finger or pen only while it touches; a mouse always.
    if (e.type === 'pointermove' && e.pointerType !== 'mouse' && !e.buttons) return;
    if (!band) return;
    const box = (e.currentTarget as Element).getBoundingClientRect();
    const px = e.clientX - box.left;
    const i = Math.min(list.length - 1, Math.max(0, Math.floor((px - left) / band)));
    onat(i);
    hit = find(i, px, e.clientY - box.top, e.pointerType === 'mouse' ? 8 : 20);
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // From nothing pointed at, the first key goes to the newest unit.
    const to = { ArrowLeft: at < 0 ? list.length - 1 : at - 1, ArrowRight: at < 0 ? list.length - 1 : at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    hit = null;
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
    aria-valuenow={at < 0 ? list.length - 1 : at}
    aria-valuetext={text}
    data-testid="chart"
    onpointerdown={point}
    onpointermove={point}
    onpointerleave={(e) => {
      if (e.pointerType !== 'mouse') return;
      hit = null;
      onat(-1);
    }}
    {onkeydown}
  >
    {#if width && height}
      <svg {width} {height} aria-hidden="true">
        {#each ticks as t (t)}
          <line class="grid" class:zero={t === 0} x1={left} x2={width - right} y1={y(t * 100)} y2={y(t * 100)} />
          <text x={left - 8} y={y(t * 100) + 4} text-anchor="end">{axis(t)}</text>
        {/each}
        {#each names as n (n.i)}<text x={n.x} y={height - 8} text-anchor="middle">{list[n.i]!.label}</text>{/each}
        {#if at < 0}<!-- nothing pointed at -->{:else if bars}<rect class="band" x={left + band * at} y={TOP} width={band} height={Math.max(0, height - TOP - BOTTOM)} />{:else}<line class="at" x1={x(at)} x2={x(at)} y1={TOP} y2={height - BOTTOM} />{/if}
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
            {#if at >= 0}<circle class="on" cx={x(at)} cy={y(l.values[at] ?? 0)} r="5" />{/if}
            {/if}
          </g>
        {/each}
        {#each lines as l (l.key)}
          {#if !bars && l.mean !== null}<line class="mean line" style:--light={l.light} style:--dark={l.dark} data-testid="chart-mean" x1={left} x2={width - right} y1={y(l.mean)} y2={y(l.mean)} />{/if}
        {/each}
        {#if bars && total !== null}<line class="mean" data-testid="chart-mean" x1={left} x2={width - right} y1={y(total)} y2={y(total)} />{/if}
      </svg>
    {/if}
  </div>
  {#if tip}
    <div class="tip" data-testid="chart-tip" aria-hidden="true" style:top="{tip.top}px" style:left={tip.left === undefined ? undefined : `${tip.left}px`} style:right={tip.right === undefined ? undefined : `${tip.right}px`} style:max-width="{tip.room}px">
      <span class="dot" style:--light={tip.l.light} style:--dark={tip.l.dark}></span>
      <span class="name"><CategoryName {app} path={tip.l.path} />{#if tip.l.rest}&nbsp;(Rest){/if}</span>
      <span class="num">{formatCents(tip.v)}</span>
    </div>
  {/if}
</div>

<style>
  .chart {
    position: relative;
    height: var(--chart-h, clamp(200px, 34dvh, 560px));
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
  /* Never under the pointer's way: it lets every move through to the chart. */
  .tip {
    position: absolute;
    transform: translateY(-50%);
    z-index: 1;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 2px 8px;
    box-sizing: border-box;
    width: max-content;
    padding: 4px 10px;
    border-radius: var(--md-shape-field);
    border: 1px solid var(--md-outline);
    background: var(--md-surface-container-high);
    pointer-events: none;
  }
  .tip .name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  /* Under the name, so the box stays narrow and covers little. */
  .tip .num {
    grid-column: 2;
    white-space: nowrap;
  }
  .dot {
    flex: none;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    background: var(--light);
  }
  @media (prefers-color-scheme: dark) {
    .dot {
      background: var(--dark);
    }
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
  .mean {
    stroke: var(--c, var(--md-on-surface));
    stroke-width: 2;
    stroke-linecap: round;
    stroke-dasharray: 0.1 5;
  }
  circle {
    fill: var(--c);
  }
  circle.on {
    stroke: var(--list-bg);
    stroke-width: 2;
  }
</style>
