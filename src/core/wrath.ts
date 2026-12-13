/**
 * WRATH OF THE KRAKEN — a cooperative Covenant boss, every weekend (Friday 00:00 to Monday 00:00 UTC).
 *
 * The Covenant shares one Trench Kraken: its hull is the sum of what every member strips from it. Each member flies
 * up to three 90-second sorties a day (the Leviathan Assault engine, replayed on the server) in one of two roles:
 *  - Striker: the damage dealt goes on the Kraken; every striker sortie also feeds its Wrath meter (+12).
 *  - Warden: holds the line; each hull plate kept through the sortie drains Wrath (−8 a plate) and the warden's own
 *    damage counts at half.
 * At 100 Wrath the Kraken enrages: striker damage is halved until wardens bring Wrath below 60. Its phase (and so its
 * attack patterns in every sortie) follows the shared hull: ⅔ and ⅓. When it falls, every member who flew is paid by
 * share: the top contributor, the top three, everyone else, with wardens credited for the Wrath they drained.
 *
 * The board lives on the game server (server/src/wrath.ts); this module holds the rules and the save's view of it.
 */
import type { Grant } from '../monetization/catalog';
import { DAY, HOUR, dayIndex, type GameState } from './state';
import { weekIdxOf, weekStart } from './calendar';
import * as As from './minigames/assault';
import { applyGrants } from './grants';

export const SORTIE_TICKS = 90 * As.AS_HZ, SORTIES_PER_DAY = 3, WRATH_MAX = 100, WRATH_CALM = 60, STRIKE_WRATH = 12, WARDEN_DRAIN = 8;

export interface WrathWindow { week: number; startAt: number; endAt: number; live: boolean }
/** Friday 00:00 UTC to Monday 00:00 UTC of each week. */
export function wrathWindow(t: number): WrathWindow {
  const week = weekIdxOf(t), start = weekStart(week) + 4 * DAY, end = start + 3 * DAY;
  if (t >= end) { const n = wrathWindow(weekStart(week) + 7 * DAY); return { ...n, live: false }; }
  return { week, startAt: start, endAt: end, live: t >= start && t < end };
}
/** The Kraken's hull grows with the Covenant (members who flew last time, at least 5). */
export const krakenHull = (members: number) => Math.round(15_000 * Math.max(5, members));

export interface Contribution { name: string; dmg: number; drained: number; sorties: number }
export interface WrathBoard { week: number; hpMax: number; hp: number; wrath: number; enraged: boolean; contrib: Record<string, Contribution>; applied: string[]; defeatedAt: number | null; paid: boolean; history: { week: number; won: boolean; members: number; top: string }[] }
export const newBoard = (week: number, members: number, history: WrathBoard['history'] = []): WrathBoard => ({ week, hpMax: krakenHull(members), hp: krakenHull(members), wrath: 0, enraged: false, contrib: {}, applied: [], defeatedAt: null, paid: false, history });
export const phaseOf = (b: Pick<WrathBoard, 'hp' | 'hpMax'>) => (b.hp <= b.hpMax / 3 ? 3 : b.hp <= (b.hpMax * 2) / 3 ? 2 : 1);

export type WrathRole = 'striker' | 'warden';
export interface SortieOut { id: string; role: WrathRole; dmg: number; hull: number }
/** Put one sortie on the board (once: applied ids are remembered). Returns what it changed. */
export function applySortie(b: WrathBoard, userId: string, name: string, o: SortieOut, now: number): { dmg: number; drained: number; defeated: boolean } | null {
  const key = `${userId}|${o.id}`; // sortie ids are unique per member, not across the Covenant
  if (b.applied.includes(key) || b.defeatedAt) return null;
  b.applied.push(key); b.applied = b.applied.slice(-500);
  const c = (b.contrib[userId] ??= { name, dmg: 0, drained: 0, sorties: 0 });
  c.name = name; c.sorties++;
  let dmg = o.role === 'warden' ? Math.round(o.dmg * 0.5) : o.dmg;
  if (o.role === 'striker' && b.enraged) dmg = Math.round(dmg * 0.5);
  dmg = Math.min(b.hp, Math.max(0, dmg));
  b.hp -= dmg; c.dmg += dmg;
  let drained = 0;
  if (o.role === 'striker') b.wrath = Math.min(WRATH_MAX, b.wrath + STRIKE_WRATH);
  else { drained = Math.min(b.wrath, o.hull * WARDEN_DRAIN); b.wrath -= drained; c.drained += drained; }
  if (b.wrath >= WRATH_MAX) b.enraged = true; else if (b.wrath <= WRATH_CALM) b.enraged = false;
  const defeated = b.hp <= 0;
  if (defeated) b.defeatedAt = now;
  return { dmg, drained, defeated };
}
/** A member's share: damage plus the Wrath they drained (each point worth 400 damage). */
export const shareOf = (c: Contribution) => c.dmg + c.drained * 400;
export function standings(b: WrathBoard): { userId: string; name: string; share: number; dmg: number; drained: number; sorties: number }[] {
  return Object.entries(b.contrib).map(([userId, c]) => ({ userId, name: c.name, share: shareOf(c), dmg: c.dmg, drained: c.drained, sorties: c.sorties })).sort((a, z) => z.share - a.share);
}
export const REWARD_TIERS: { label: string; grants: Grant[] }[] = [
  { label: 'Top contributor', grants: [{ type: 'crystals', amount: 400 }, { type: 'goldKeys', amount: 2 }, { type: 'combatManuals', amount: 30 }] },
  { label: 'Top three', grants: [{ type: 'crystals', amount: 250 }, { type: 'goldKeys', amount: 1 }, { type: 'combatManuals', amount: 20 }] },
  { label: 'Every crew who flew', grants: [{ type: 'crystals', amount: 120 }, { type: 'silverKeys', amount: 2 }, { type: 'combatManuals', amount: 10 }] },
];
export const tierFor = (rank: number) => (rank === 1 ? 0 : rank <= 3 ? 1 : 2);
/** Each sortie also pays its pilot a little, win or lose. */
export const SORTIE_REWARD: Grant[] = [{ type: 'resources', bag: { orichalcum: 300, obsidian: 8000 } }];

// ---------------- the save's side ----------------
export interface WrathSave {
  day: number; sorties: number; seed: number;
  live?: { id: string; seed: number; role: WrathRole; phase: number } | null;
  /** Sorties flown and not yet on the server's board. */
  out: SortieOut[];
  /** The board as the server last mirrored it. */
  view?: { week: number; hp: number; hpMax: number; wrath: number; enraged: boolean; phase: number; top: { name: string; share: number }[]; mine: number; rank: number; defeated: boolean; history: WrathBoard['history'] } | null;
  /** Weeks whose rewards this save has received. */
  paidWeeks: number[];
}
export function wrathSave(s: GameState): WrathSave { return (s.wrath ??= { day: -1, sorties: 0, seed: 1, out: [], paidWeeks: [] }); }
export function sortiesLeft(s: GameState): number { const w = wrathSave(s); return w.day === dayIndex(s.now) ? Math.max(0, SORTIES_PER_DAY - w.sorties) : SORTIES_PER_DAY; }

/** Start a sortie: needs a real Covenant and the weekend window; its phase is the shared Kraken's, as last mirrored. */
export function startSortie(s: GameState, role: WrathRole): { ok: true; seed: number; phase: number; id: string } | { ok: false; reason: string } {
  if (!s.pact?.id) return { ok: false, reason: 'Wrath of the Kraken is fought by a Covenant: join one first' };
  const w = wrathSave(s), win = wrathWindow(s.now);
  if (!win.live) return { ok: false, reason: 'The Kraken rises on Friday (00:00 UTC)' };
  if (w.view?.week === win.week && w.view.defeated) return { ok: false, reason: 'Your Covenant already felled the Kraken this weekend' };
  if (role !== 'striker' && role !== 'warden') return { ok: false, reason: 'Pick Striker or Warden' };
  const day = dayIndex(s.now);
  if (w.day !== day) { w.day = day; w.sorties = 0; }
  if (w.sorties >= SORTIES_PER_DAY) return { ok: false, reason: 'No sorties left today' };
  w.sorties++; w.seed++;
  const seed = (Math.imul(w.seed + 41, 0x9e3779b1) ^ Math.imul(day + 17, 0x27d4eb2d)) | 0, phase = w.view?.week === win.week ? w.view.phase : 1;
  const id = `${win.week}:${day}:${w.seed}`;
  w.live = { id, seed, role, phase };
  return { ok: true, seed, phase, id };
}
/** File the sortie: replay it; the damage and hull kept go to the server's board (outbox), the pilot's own pay at once. */
export function runSortie(s: GameState, raw: unknown): { ok: true; dmg: number; hull: number; role: WrathRole; grants: Grant[] } | { ok: false; reason: string } {
  const w = wrathSave(s), live = w.live;
  if (!live) return { ok: false, reason: 'No sortie under way' };
  const r = raw as Partial<As.AssaultInputs> | null;
  if (!r || !Array.isArray(r.move) || !Array.isArray(r.fire) || r.move.length + r.fire.length > As.AS_MAX_INPUTS) return { ok: false, reason: 'Invalid run' };
  const ok = (p: unknown, n: number) => Array.isArray(p) && p.length === n && p.every((v) => Number.isInteger(v) && v >= 0 && v <= SORTIE_TICKS);
  let last = -1;
  for (const p of r.move) { if (!ok(p, 2) || p[0] < last || p[1] > As.AS_W * 4) return { ok: false, reason: 'Invalid run' }; last = p[0]; }
  last = -1;
  for (const p of r.fire) { if (!ok(p, 3) || p[0] < last || p[1] > As.AS_W * 4 || p[2] > As.AS_H * 4) return { ok: false, reason: 'Invalid run' }; last = p[0]; }
  const sim = As.replayAssault(live.seed, 6, { move: r.move.map((p) => [p[0], p[1]]), fire: r.fire.map((p) => [p[0], p[1], p[2]]) }, { phase: live.phase, ticks: SORTIE_TICKS, beast: 'kraken' });
  w.live = null;
  w.out.push({ id: live.id, role: live.role, dmg: sim.dealt, hull: sim.hull });
  applyGrants(s, SORTIE_REWARD);
  return { ok: true, dmg: sim.dealt, hull: sim.hull, role: live.role, grants: SORTIE_REWARD };
}
/** The server pays a felled Kraken's rewards into each contributor's save (once per week). */
export function payWrath(s: GameState, week: number, rank: number): Grant[] | null {
  const w = wrathSave(s);
  if (w.paidWeeks.includes(week)) return null;
  w.paidWeeks.push(week); w.paidWeeks = w.paidWeeks.slice(-10);
  const g = REWARD_TIERS[tierFor(rank)].grants;
  applyGrants(s, g);
  return g;
}
export const WRATH_HOURS_LEFT = (t: number) => Math.max(0, Math.ceil((wrathWindow(t).endAt - t) / HOUR));
