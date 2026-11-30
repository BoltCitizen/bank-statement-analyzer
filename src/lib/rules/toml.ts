import { RuleSyntaxError } from './parse';

export interface TomlRule {
  id: string;
  rule_comment?: string;
  when: string;
  category: string;
}

const ALLOWED = new Set(['id', 'rule_comment', 'when', 'category']);

/**
 * Reads the Python app's rules.toml. Only what that file uses: `version = 1`,
 * `[[rules]]` tables with string keys ("…", '…', '''…''' or """…""").
 * Unknown keys are refused, as in the Python app.
 */
export function parseRulesToml(src: string): TomlRule[] {
  const rules: Record<string, string>[] = [];
  let version: number | null = null;
  let cur: Record<string, string> | null = null;
  let i = 0;
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const fail = (msg: string): never => {
    throw new RuleSyntaxError(`rules.toml, Zeile ${i + 1}: ${msg}`);
  };
  for (; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line || line.startsWith('#')) continue;
    if (line === '[[rules]]') {
      cur = {};
      rules.push(cur);
      continue;
    }
    const m = /^([A-Za-z_][\w-]*)\s*=\s*(.*)$/.exec(line);
    if (!m) fail('nicht lesbar');
    const key = m![1]!;
    let rest = m![2]!;
    let value: string;
    const triple = rest.startsWith("'''") ? "'''" : rest.startsWith('"""') ? '"""' : null;
    if (triple) {
      rest = rest.slice(3);
      const parts: string[] = [];
      let end = rest.indexOf(triple);
      // A newline right after the opening quotes is dropped, as in TOML.
      if (end < 0) {
        if (rest) parts.push(rest);
        for (i++; i < lines.length; i++) {
          end = lines[i]!.indexOf(triple);
          if (end >= 0) {
            parts.push(lines[i]!.slice(0, end));
            break;
          }
          parts.push(lines[i]!);
        }
        if (end < 0) fail('mehrzeiliger Text nicht geschlossen');
        value = parts.join('\n');
      } else value = rest.slice(0, end);
      if (triple === '"""') value = unescape(value);
    } else if (rest.startsWith('"')) {
      const q = /^"((?:\\.|[^"\\])*)"\s*(#.*)?$/.exec(rest);
      if (!q) fail('Text nicht geschlossen');
      value = unescape(q![1]!);
    } else if (rest.startsWith("'")) {
      const q = /^'([^']*)'\s*(#.*)?$/.exec(rest);
      if (!q) fail('Text nicht geschlossen');
      value = q![1]!;
    } else if (/^\d+\s*(#.*)?$/.test(rest)) {
      value = rest.replace(/#.*$/, '').trim();
    } else {
      value = fail(`Wert für „${key}“ nicht lesbar`);
    }
    if (!cur) {
      if (key !== 'version') fail(`unbekannter Schlüssel „${key}“`);
      version = Number(value);
      continue;
    }
    if (!ALLOWED.has(key)) fail(`unbekannter Schlüssel „${key}“`);
    cur[key] = value;
  }
  if (version !== 1) throw new RuleSyntaxError('rules.toml: nur „version = 1“ wird unterstützt.');
  return rules.map((r, k) => {
    if (!r.id || r.when === undefined || !r.category) throw new RuleSyntaxError(`rules.toml: Regel ${k + 1} unvollständig.`);
    return { id: r.id, rule_comment: r.rule_comment, when: r.when.trim(), category: r.category };
  });
}

function unescape(s: string): string {
  return s.replace(/\\(["\\nt])/g, (_, c: string) => ({ n: '\n', t: '\t' })[c] ?? c);
}
