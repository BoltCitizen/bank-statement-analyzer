/**
 * The lines' colours (Vincent, 2027-01-02: "automatisch gewählt für max Kontrast, aber eine angewählte Kategorie behält
 * ihre Farbe bis abgewählt", and as many categories as one likes). A colour is a slot: the first eight are a palette
 * checked for colour blindness, in an order where neighbours differ most; each further one is the colour farthest from
 * all before it. The same slots in the light and the dark theme, each with its own steps.
 */
export interface SlotColor {
  light: string;
  dark: string;
}

const PALETTE: SlotColor[] = [
  { light: '#257de0', dark: '#338ced' },
  { light: '#f47230', dark: '#e76624' },
  { light: '#00b894', dark: '#00a888' },
  { light: '#f2a600', dark: '#d28e05' },
  { light: '#ee7fac', dark: '#e24d8b' },
  { light: '#008a17', dark: '#0aac23' },
  { light: '#6a4ce2', dark: '#9887ef' },
  { light: '#ec4647', dark: '#eb6263' },
];

type Lab = [number, number, number];
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** "#338ced" → OKLab, where distances match how different colours look. */
export function oklab(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Lab;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** OKLCH → hex, or null when a screen can't show it. */
function hex(L: number, C: number, h: number): string | null {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  if (rgb.some((v) => v < -0.001 || v > 1.001)) return null;
  return '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, toGamma(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('');
}
export const distance = (a: Lab, b: Lab): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Lightness per theme, each readable on its surface (3:1); chroma down to a muted colour. */
const LEVELS: [light: number, dark: number][] = [
  [0.34, 0.9],
  [0.44, 0.8],
  [0.54, 0.7],
  [0.63, 0.57],
];
interface Candidate extends SlotColor {
  l: Lab;
  d: Lab;
}
const candidate = (c: SlotColor): Candidate => ({ ...c, l: oklab(c.light), d: oklab(c.dark) });
const apart = (a: Candidate, b: Candidate) => Math.min(distance(a.l, b.l), distance(a.d, b.d));

let pool: Candidate[] | null = null;
const slots: Candidate[] = PALETTE.map(candidate);

/** The colour of a slot; the first ones are the palette, the rest are worked out once and always the same. */
export function slotColor(slot: number): SlotColor {
  if (slot >= slots.length && !pool) {
    pool = [];
    for (const [light, dark] of LEVELS)
      for (const c of [0.05, 0.1, 0.15, 0.2])
        for (let h = 0; h < 360; h += 12) {
          const l = hex(light, c, h);
          const d = hex(dark, c, h);
          if (l && d) pool.push(candidate({ light: l, dark: d }));
        }
  }
  while (slots.length <= slot && pool?.length) {
    const far = pool.map((c) => Math.min(...slots.map((s) => apart(c, s))));
    const i = far.indexOf(Math.max(...far));
    slots.push(pool.splice(i, 1)[0]!);
  }
  return slots[slot % slots.length]!;
}

/** The slot for one more line: of the palette's free ones the one farthest from every colour in use, then the next free. */
export function freeSlot(used: Iterable<number>): number {
  const taken = new Set(used);
  if (!taken.size) return 0;
  let best = -1;
  let far = -1;
  for (let i = 0; i < PALETTE.length; i++) {
    if (taken.has(i)) continue;
    const d = Math.min(...[...taken].map((t) => (slotColor(t), apart(slots[i]!, slots[t % slots.length]!))));
    if (d > far) [best, far] = [i, d];
  }
  if (best >= 0) return best;
  let i = PALETTE.length;
  while (taken.has(i)) i++;
  return i;
}
