/**
 * Leviathan Damage Trial: a daily score attack. One of three Leviathans rises each UTC day; it cannot be killed, and
 * the squad deals all the damage it can in 90 seconds (or until it is wiped out). Three attempts a day; once a
 * fight is on record, Quick Blitz files 95% of the day's best without a fight. Damage threshold chests pay out on
 * the day's best; the daily leaderboards (solo and Covenant) are kept by the game server.
 */
import type { Grant } from '../../monetization/catalog';
import { ExpBattle, type Tap, type UnitSpec } from '../expsim';
import { squadUnits } from '../sublevel';
import { applyGrants } from '../grants';
import { DAY, dayIndex, type GameState } from '../state';
import { ops, type TrialOps } from './state';

export const TRIAL_ATTEMPTS = 3;
export const BLITZ_SHARE = 0.95;
export interface TrialBoss { id: 'kraken' | 'dreadnought' | 'angler'; name: string; title: string; sprite: string; cls: UnitSpec['cls']; mechanic: string; counter: string }
export const TRIAL_BOSSES: TrialBoss[] = [
  { id: 'kraken', name: 'The Abyssal Kraken', title: 'Grasping Tide', sprite: 'guardian_colossus', cls: 'rally', mechanic: 'Every 8 s its tentacles grab and stun your frontline for 3 s.', counter: 'An AoE Ultimate (shockwave) in the 8 s before tears the tentacles away.' },
  { id: 'dreadnought', name: 'Magma-Shelled Dreadnought', title: 'Plated Colossus', sprite: 'boss_carrion_crab', cls: 'ironclad', mechanic: 'Heavy armor plates shrug off most fire.', counter: 'Spearheads deal +50% to it, and armor-piercing torpedo Ultimates +50%.' },
  { id: 'angler', name: 'Void-Maw Angler', title: 'Lure of the Deep', sprite: 'beast_angler', cls: 'rifleman', mechanic: 'Every 10 s a blinding sonar pulse drains 50 energy from your backline.', counter: 'A squad member behind a shield dome blocks the pulse.' },
];
export const bossOfDay = (day: number) => TRIAL_BOSSES[((day % 3) + 3) % 3];

/** Instant chests on the day's best damage. */
export const THRESHOLDS: { at: number; grants: Grant[] }[] = [
  { at: 25_000, grants: [{ type: 'combatManuals', amount: 6 }] },
  { at: 100_000, grants: [{ type: 'crystals', amount: 40 }, { type: 'expManuals', amount: 8 }] },
  { at: 500_000, grants: [{ type: 'crystals', amount: 80 }, { type: 'blueprints', amount: 10 }] },
  { at: 1_000_000, grants: [{ type: 'crystals', amount: 120 }, { type: 'expManuals', amount: 20 }, { type: 'silverKeys', amount: 1 }] },
  { at: 5_000_000, grants: [{ type: 'crystals', amount: 200 }, { type: 'bioSignatures', heroId: 'universal', amount: 10 }] },
  { at: 10_000_000, grants: [{ type: 'crystals', amount: 300 }, { type: 'goldKeys', amount: 1 }] },
];

export function trial(s: GameState): TrialOps {
  const o = ops(s).trial, day = dayIndex(s.now);
  if (o.day !== day) {
    if (o.day >= 0 && o.best > 0) o.history = [{ day: o.day, best: o.best }, ...o.history].slice(0, 14);
    Object.assign(o, { day, attempts: 0, best: 0, manual: false, chests: [] });
  }
  return o;
}

/** The Leviathan: unkillable, hits like a stage boss scaled to your squad, with its daily mechanic. */
export function bossUnit(s: GameState): UnitSpec {
  const b = bossOfDay(dayIndex(s.now));
  const mine = squadUnits(s);
  const hp = mine.reduce((a, u) => a + u.maxHp, 0) || 1000, atk = mine.reduce((a, u) => a + u.atk, 0) || 50;
  return {
    side: 'e', slot: 0, id: b.id, name: b.name, cls: b.cls, sprite: b.sprite, boss: 'boss', mech: b.id,
    maxHp: 1e12, atk: Math.round(atk * 0.42 + hp * 0.012), def: Math.round(b.id === 'dreadnought' ? 260 : 80),
    takenBy: b.id === 'dreadnought' ? { rifleman: 50 } : undefined,
  };
}
export const trialSeed = (s: GameState) => (Math.imul(dayIndex(s.now) + 7, 0x9e3779b1) ^ trial(s).attempts) | 0;
export const trialBattle = (s: GameState, taps: Tap[] = []) => new ExpBattle([...squadUnits(s), bossUnit(s)], trialSeed(s), { manual: true, taps, score: true });

type R<T = object> = ({ ok: true } & T) | { ok: false; reason: string };
function record(s: GameState, dmg: number): Grant[] {
  const o = trial(s);
  o.best = Math.max(o.best, Math.floor(dmg));
  const out: Grant[] = [];
  for (const t of THRESHOLDS) if (o.best >= t.at && !o.chests.includes(t.at)) { o.chests.push(t.at); out.push(...t.grants); }
  applyGrants(s, out);
  return out;
}
export function fightTrial(s: GameState, taps: Tap[]): R<{ damage: number; best: number; grants: Grant[] }> {
  const o = trial(s);
  if (o.attempts >= TRIAL_ATTEMPTS) return { ok: false, reason: 'No Trial attempts left today' };
  if (!squadUnits(s).length) return { ok: false, reason: 'Put at least one hero in your squad' };
  const b = trialBattle(s, taps);
  b.finish();
  o.attempts++; o.manual = true;
  const damage = Math.floor(b.dealt);
  const grants = record(s, damage);
  return { ok: true, damage, best: o.best, grants };
}
export function quickBlitz(s: GameState): R<{ damage: number; best: number; grants: Grant[] }> {
  const o = trial(s);
  if (!o.manual || o.best <= 0) return { ok: false, reason: 'Fight the Leviathan once today first' };
  if (o.attempts >= TRIAL_ATTEMPTS) return { ok: false, reason: 'No Trial attempts left today' };
  o.attempts++;
  const damage = Math.floor(o.best * BLITZ_SHARE);
  // A blitz never beats your best, but it counts toward the Covenant total on the server's board.
  return { ok: true, damage, best: o.best, grants: record(s, damage) };
}

// ---------------- Daily leaderboards (kept by the game server) ----------------
/** The solo and Covenant boards for a UTC day. */
export const trialBoard = (day: number) => `trial_${day}`;
export const SOLO_PAYOUT: { upTo: number; grants: Grant[] }[] = [
  { upTo: 1, grants: [{ type: 'crystals', amount: 500 }, { type: 'goldKeys', amount: 1 }] },
  { upTo: 3, grants: [{ type: 'crystals', amount: 300 }, { type: 'silverKeys', amount: 2 }] },
  { upTo: 10, grants: [{ type: 'crystals', amount: 200 }, { type: 'silverKeys', amount: 1 }] },
  { upTo: 50, grants: [{ type: 'crystals', amount: 100 }, { type: 'expManuals', amount: 15 }] },
  { upTo: Infinity, grants: [{ type: 'crystals', amount: 30 }, { type: 'expManuals', amount: 5 }] },
];
export const COVENANT_PAYOUT: { upTo: number; grants: Grant[] }[] = [
  { upTo: 1, grants: [{ type: 'crystals', amount: 300 }, { type: 'blueprints', amount: 20 }] },
  { upTo: 3, grants: [{ type: 'crystals', amount: 200 }, { type: 'blueprints', amount: 12 }] },
  { upTo: 10, grants: [{ type: 'crystals', amount: 100 }, { type: 'blueprints', amount: 6 }] },
];
export const payoutFor = (table: { upTo: number; grants: Grant[] }[], rank: number): Grant[] | null => (rank >= 1 ? table.find((t) => rank <= t.upTo)?.grants ?? null : null);
/** Covenant standings from the day's solo records: each Covenant scores the sum of its members' bests. */
export function covenantStandings(records: { score: number; cov?: string; tag?: string }[]): { cov: string; tag: string; total: number }[] {
  const by = new Map<string, { cov: string; tag: string; total: number }>();
  for (const r of records) { if (!r.cov) continue; const e = by.get(r.cov) ?? { cov: r.cov, tag: r.tag ?? '', total: 0 }; e.total += r.score; by.set(r.cov, e); }
  return [...by.values()].sort((a, b) => b.total - a.total);
}
/** Days that finished with a score on record and have not been paid yet. */
export function unpaidDays(s: GameState): number[] {
  const o = trial(s), paid = o.paid ?? [];
  return o.history.filter((h) => h.day < o.day && h.best > 0 && !paid.includes(h.day)).map((h) => h.day);
}
/** Post a day's payout mail: solo rank, and the Covenant's rank if it placed. */
export function mailTrialPayout(s: GameState, day: number, soloRank: number, covRank: number) {
  const o = trial(s);
  o.paid = [...(o.paid ?? []), day].slice(-14);
  const until = new Date(s.now + 7 * DAY).toISOString(), boss = bossOfDay(day).name;
  const solo = payoutFor(SOLO_PAYOUT, soloRank), cov = payoutFor(COVENANT_PAYOUT, covRank);
  const inbox = (s.inbox ??= []);
  if (solo) inbox.push({ id: `trial-solo-${day}`, title: `Leviathan Trial: rank #${soloRank}`, body: `Your squad placed #${soloRank} against ${boss}.`, grants: solo, until });
  if (cov) inbox.push({ id: `trial-cov-${day}`, title: `Leviathan Trial: Covenant #${covRank}`, body: `Your Covenant placed #${covRank} against ${boss}.`, grants: cov, until });
  if (inbox.length > 20) inbox.splice(0, inbox.length - 20);
}
