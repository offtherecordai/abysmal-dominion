/**
 * FORGOTTEN CIVILIZATIONS — delves into drowned temples. Each site is a run of three to five chambers:
 *  - Glyph Rings: a sealed door shows a key of glyphs; turn the concentric rings of an ancient lock until the key
 *    reads down the slot. At deeper sites some rings are geared to their neighbour (turning one drags the next the
 *    other way). Opening a lock within its par reveals a hidden chamber and a piece of ancient technology.
 *  - Glyph Memory: the seal's stones light a sequence; touch them back in order. A wrong stone gutters a torch.
 * Three torches; when the last goes out the delve retreats with what it has found. Twelve sites.
 *
 * Server-checked: chambers come from the seed; the action list is replayed on the server to confirm each chamber.
 */
import type { Grant } from '../../monetization/catalog';
import { applyGrants } from '../grants';
import { boostGrants } from '../themeweek';
import { dayIndex, type GameState } from '../state';
import { eraLock, eraLockText } from '../eras';

export const RU_SITES = 12, RU_RUNS_PER_DAY = 5, RU_TORCHES = 3, RU_MAX_ACTIONS = 800, GLYPHS = 8, SLOTS = 8, STONES = 6;

function rnd(h: { s: number }): number {
  let t = (h.s = (h.s + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export interface RingsChamber { kind: 'rings'; rings: number[][]; offset: number[]; key: number[]; links: boolean[]; par: number }
export interface MemoryChamber { kind: 'memory'; seq: number[] }
export type Chamber = RingsChamber | MemoryChamber;
export interface Site { level: number; chambers: Chamber[] }

/** The glyph a ring shows in the key slot (position 0) at its current turn. */
export const slotGlyph = (c: RingsChamber, i: number) => c.rings[i][((-c.offset[i] % SLOTS) + SLOTS) % SLOTS];
/** Turn ring i one step (dir +1 clockwise, -1 counter); a geared ring drags the next one the other way. */
export function turn(c: RingsChamber, i: number, dir: 1 | -1) {
  c.offset[i] = (c.offset[i] + dir + SLOTS) % SLOTS;
  if (c.links[i] && i + 1 < c.rings.length) c.offset[i + 1] = (c.offset[i + 1] - dir + SLOTS) % SLOTS;
}
export const ringsOpen = (c: RingsChamber) => c.key.every((g, i) => slotGlyph(c, i) === g);

export function buildSite(seed: number, level: number): Site {
  const rng = { s: seed | 0 }, n = Math.min(5, 3 + Math.floor((level - 1) / 4)), chambers: Chamber[] = [];
  for (let k = 0; k < n; k++) {
    if (k % 2 === 0) {
      const count = Math.min(5, 3 + Math.floor(level / 5));
      const rings = Array.from({ length: count }, () => { const g = Array.from({ length: SLOTS }, (_, i) => i % GLYPHS); for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(rnd(rng) * (i + 1)); [g[i], g[j]] = [g[j], g[i]]; } return g; });
      const links = rings.map((_, i) => level >= 4 && i < count - 1 && rnd(rng) < 0.25 + level * 0.04);
      const c: RingsChamber = { kind: 'rings', rings, offset: rings.map(() => 0), key: [], links, par: 0 };
      // The key is what the slot reads at the solved position; then scramble with random turns (always solvable).
      c.key = rings.map((_, i) => slotGlyph(c, i));
      const moves = 4 + Math.floor(level * 1.2) + Math.floor(rnd(rng) * 4);
      for (let m = 0; m < moves; m++) turn(c, Math.floor(rnd(rng) * count), rnd(rng) < 0.5 ? 1 : -1);
      if (ringsOpen(c)) turn(c, 0, 1);
      c.par = moves;
      chambers.push(c);
    } else {
      const len = Math.min(10, 4 + Math.floor(level / 2));
      chambers.push({ kind: 'memory', seq: Array.from({ length: len }, () => Math.floor(rnd(rng) * STONES)) });
    }
  }
  return { level, chambers };
}

/** Actions: ['t', ring, dir] turns a ring of the current lock; ['s', stone] touches a memory stone. */
export type RuAction = ['t', number, 1 | -1] | ['s', number];
export interface Delve { site: Site; at: number; torches: number; moves: number; recall: number; opened: number; hidden: number; done: 'cleared' | 'retreat' | null }
export function newDelve(seed: number, level: number): Delve { return { site: buildSite(seed, level), at: 0, torches: RU_TORCHES, moves: 0, recall: 0, opened: 0, hidden: 0, done: null }; }
/** Apply one action; returns what happened (or null when the action does not fit the chamber). */
export function act(e: Delve, a: RuAction): 'turn' | 'open' | 'hidden' | 'good' | 'wrong' | 'sealed' | 'retreat' | null {
  if (e.done) return null;
  const c = e.site.chambers[e.at];
  if (a[0] === 't') {
    if (c.kind !== 'rings' || !Number.isInteger(a[1]) || a[1] < 0 || a[1] >= c.rings.length || (a[2] !== 1 && a[2] !== -1)) return null;
    turn(c, a[1], a[2]); e.moves++;
    if (!ringsOpen(c)) return 'turn';
    const hid = e.moves <= c.par;
    e.opened++; if (hid) e.hidden++;
    next(e);
    return hid ? 'hidden' : 'open';
  }
  if (c.kind !== 'memory' || !Number.isInteger(a[1]) || a[1] < 0 || a[1] >= STONES) return null;
  if (c.seq[e.recall] === a[1]) {
    e.recall++;
    if (e.recall < c.seq.length) return 'good';
    e.opened++; next(e); return 'sealed';
  }
  e.torches--; e.recall = 0;
  if (e.torches <= 0) { e.done = 'retreat'; return 'retreat'; }
  return 'wrong';
}
function next(e: Delve) { e.at++; e.moves = 0; e.recall = 0; if (e.at >= e.site.chambers.length) e.done = 'cleared'; }

// ---------------- saved progress and rewards ----------------
export interface RuinsState { live?: { level: number; seed: number; rewarded: boolean } | null; cleared: number; day: number; runs: number; seed: number; tech: number; best: Record<number, number>; firstClears: number[] }
export function ruins(s: GameState): RuinsState { const m = (s.mini ??= {}); return (m.ruins ??= { cleared: 0, day: -1, runs: 0, seed: 1, tech: 0, best: {}, firstClears: [] }); }
export function ruinsRunsLeft(s: GameState): number { const r = ruins(s); return r.day === dayIndex(s.now) ? Math.max(0, RU_RUNS_PER_DAY - r.runs) : RU_RUNS_PER_DAY; }
export const ruinsScore = (e: Delve) => e.opened * 300 + e.hidden * 500 + e.torches * (e.done === 'cleared' ? 200 : 0) + (e.done === 'cleared' ? 400 * e.site.level : 0);
export function ruinsRewards(level: number, opened: number, hidden: number, firstClear: boolean): Grant[] {
  const g: Grant[] = [];
  if (opened) g.push({ type: 'resources', bag: { orichalcum: opened * (60 + level * 25), obsidian: opened * (1500 + level * 600) } });
  if (hidden) g.push({ type: 'blueprints', amount: hidden * (2 + Math.ceil(level / 3)) }, { type: 'relicEssence', amount: hidden * (3 + level) });
  if (firstClear) g.push({ type: 'crystals', amount: 40 + level * 15 }, { type: 'skillManuals', amount: 4 + level });
  return g;
}
export function startRuins(s: GameState, level: number): { ok: true; seed: number; rewarded: boolean } | { ok: false; reason: string } {
  const r = ruins(s);
  if (!Number.isInteger(level) || level < 1 || level > RU_SITES) return { ok: false, reason: 'Unknown site' };
  if (level > r.cleared + 1) return { ok: false, reason: `Open site ${level - 1} first` };
  { const el = eraLock('ruins', level, s.now); if (el) return { ok: false, reason: eraLockText(el) }; }
  const day = dayIndex(s.now);
  if (r.day !== day) { r.day = day; r.runs = 0; }
  const seed = (Math.imul(r.seed + 31, 0x9e3779b1) ^ Math.imul(level + 3, 0x27d4eb2d)) | 0, rewarded = r.runs < RU_RUNS_PER_DAY;
  r.runs++; r.seed++;
  r.live = { level, seed, rewarded };
  return { ok: true, seed, rewarded };
}
export interface RuinsResult { ok: true; done: Delve['done']; opened: number; chambers: number; hidden: number; torches: number; score: number; rewarded: boolean; firstClear: boolean; record: boolean; grants: Grant[] }
export function runRuins(s: GameState, level: number, raw: unknown): RuinsResult | { ok: false; reason: string } {
  const r = ruins(s), live = r.live;
  if (!live || live.level !== level) return { ok: false, reason: 'No delve under way' };
  if (!Array.isArray(raw) || raw.length > RU_MAX_ACTIONS) return { ok: false, reason: 'Invalid run' };
  const e = newDelve(live.seed, level);
  for (const a of raw) { if (!Array.isArray(a) || act(e, a as RuAction) === null) return { ok: false, reason: 'Invalid run' }; }
  r.live = null;
  const score = ruinsScore(e), firstClear = e.done === 'cleared' && !r.firstClears.includes(level);
  if (firstClear) r.firstClears.push(level);
  if (e.done === 'cleared') r.cleared = Math.max(r.cleared, level);
  r.tech += e.hidden;
  const record = score > (r.best[level] ?? 0);
  if (record) r.best[level] = score;
  const grants = live.rewarded || firstClear ? ruinsRewards(level, live.rewarded ? e.opened : 0, live.rewarded ? e.hidden : 0, firstClear) : [];
  boostGrants(s.now, 'ruins', grants, live.rewarded);
  applyGrants(s, grants);
  return { ok: true, done: e.done, opened: e.opened, chambers: e.site.chambers.length, hidden: e.hidden, torches: e.torches, score, rewarded: live.rewarded, firstClear, record, grants };
}
