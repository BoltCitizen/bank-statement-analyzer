import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEY } from '../../src/lib/shortcuts';

describe('shortcuts (Vincent, 2026-12-07: same function, same key, on every screen)', () => {
  it('give every key to one function only', () => {
    const keys = Object.values(KEY).map((k) => k.toLowerCase());
    expect(keys.length).toBe(new Set(keys).size);
  });

  it('are all taken from the one map: no component spells out a key itself', () => {
    const dir = new URL('../../src/ui/', import.meta.url);
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.svelte'))) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      expect(src, f).not.toMatch(/aria-keyshortcuts="[^"0-9]/);
      expect(src, f).not.toMatch(/<Mn [^>]*k="/);
    }
  });
});
