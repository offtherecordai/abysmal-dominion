import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Words players must never read, even where the code keeps an older internal name (save keys, identifiers). */
const VISIBLE_BANNED = [/\bgarrisons?\b/i, /\bessences?\b/i, /\bbear[- ]?traps?\b/i];

/** Every string and template literal in a source file (template `${…}` holes removed), skipping comments. */
function literals(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') j++; s += src[j++]; }
      out.push(s); i = j + 1; continue;
    }
    if (c === '`') { const r = template(src, i + 1); out.push(...r.parts); i = r.end; continue; }
    i++;
  }
  return out;
}
/** Read a template literal from just after its backtick: its text parts, and literals inside its holes. */
function template(src: string, i: number): { parts: string[]; end: number } {
  const parts: string[] = [];
  let s = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { s += src[i + 1]; i += 2; continue; }
    if (c === '`') { parts.push(s); return { parts, end: i + 1 }; }
    if (c === '$' && src[i + 1] === '{') {
      parts.push(s); s = '';
      let depth = 1, j = i + 2;
      const start = j;
      while (j < src.length && depth) {
        const d = src[j];
        if (d === '`') { const r = template(src, j + 1); j = r.end; continue; }
        if (d === '"' || d === "'") { const q = d; j++; while (j < src.length && src[j] !== q) { if (src[j] === '\\') j++; j++; } j++; continue; }
        if (d === '{') depth++;
        else if (d === '}') depth--;
        j++;
      }
      parts.push(...literals(src.slice(start, j - 1)));
      i = j; continue;
    }
    s += c; i++;
  }
  parts.push(s);
  return { parts, end: i };
}
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe('visible vocabulary', () => {
  it('no player-facing string uses a banned word', () => {
    const files = [...walk('src'), ...walk('server/src').filter(() => true)].filter((f) => f.endsWith('.ts'));
    const hits: string[] = [];
    for (const f of files) {
      for (const lit of literals(readFileSync(f, 'utf8'))) {
        if (VISIBLE_BANNED.some((w) => w.test(lit))) hits.push(`${f}: ${lit.trim().slice(0, 80)}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
