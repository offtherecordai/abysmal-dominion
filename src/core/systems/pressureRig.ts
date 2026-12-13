/**
 * The Commander Pressure Rig: six account-wide exosuit pieces that buff every crew and submarine whichever heroes
 * sail. Each piece climbs ten levels per classification (Mark I Standard to Mark V Abyssal Sovereign) with Rig
 * Plating, and steps up a Mark with Fabrication Schematics. Three or six pieces at the same Mark (or better) wake
 * the Rig Harmonic Resonance. From Mark II each piece opens Abyssal Lattice sockets for Trench Isotopes, refined
 * from level 1 to 10 with Isotope Slivers.
 */
import type { TroopClass } from '../../data/troops';
import type { GameState } from '../state';
import { RIG_SLOTS, systems, type IsotopeKind, type RigPiece, type RigSlot, type RigState } from './state';

export const MARKS = ['Mark I Standard', 'Mark II Reinforced', 'Mark III Deep-Tech', 'Mark IV Hadal-Forged', 'Mark V Abyssal Sovereign'];
export const MAX_MARK = 5, MAX_LV = 10, MAX_ISO_LV = 10;
type Stat = 'attack' | 'defense' | 'hp' | 'pen';
export interface RigDef { slot: RigSlot; name: string; crews: TroopClass[]; stats: Stat[]; text: string }
export const RIG: Record<RigSlot, RigDef> = {
  rebreather: { slot: 'rebreather', name: 'Hadal Rebreather', crews: ['sapper'], stats: ['attack'], text: 'Diver attack' },
  optics: { slot: 'optics', name: 'Sonar Optics', crews: ['sapper'], stats: ['defense'], text: 'Diver defense' },
  mantle: { slot: 'mantle', name: 'Titanium Mantle', crews: ['ironclad'], stats: ['hp'], text: 'Hullguard hull' },
  manifold: { slot: 'manifold', name: 'Thermal Manifold', crews: ['ironclad'], stats: ['defense'], text: 'Hullguard defense' },
  thrusters: { slot: 'thrusters', name: 'Vector Thrusters', crews: ['rifleman', 'rally'], stats: ['attack'], text: 'Spearhead & Goliath attack' },
  gauntlets: { slot: 'gauntlets', name: 'Arc Gauntlets', crews: ['rifleman', 'rally'], stats: ['pen'], text: 'Spearhead & Goliath armor-penetration' },
};
export const ISOTOPES: Record<IsotopeKind, { name: string; stat: Stat; color: string; text: string }> = {
  crimson: { name: 'Crimson Magma Isotope', stat: 'pen', color: '#e05a8a', text: 'armor-penetration' },
  cyan: { name: 'Cyan Sonar Isotope', stat: 'defense', color: '#38d6ff', text: 'defense' },
  violet: { name: 'Violet Abyss Isotope', stat: 'hp', color: '#a78bfa', text: 'max hull' },
};
export const FAB_COST = { plating: 20, schematics: 2 };
export const levelCost = (p: RigPiece) => p.mark * 10 + p.lv * 4;
export const MARK_SCHEMATICS = [0, 5, 12, 25, 45];
export const markCost = (p: RigPiece) => ({ plating: p.mark * 30, schematics: MARK_SCHEMATICS[p.mark] });
export const FORGE_SLIVERS = 15;
export const refineCost = (lv: number) => lv * 8;
/** Lattice sockets open at Mark II, III and IV. */
export const socketsOpen = (p: RigPiece) => Math.max(0, Math.min(3, p.mark - 1));
/** A piece's own bonus (percent) to each of its stats. */
export const pieceBonus = (p: RigPiece) => (p.mark ? p.mark * 3 + p.lv * 0.4 : 0);
export const isoBonus = (lv: number) => lv * 0.8;

export const rig = (s: GameState): RigState => systems(s).rig;
const mat = (s: GameState, id: 'rigPlating' | 'schematics' | 'isotopeSlivers') => s.materials[id] ?? 0;
const take = (s: GameState, id: 'rigPlating' | 'schematics' | 'isotopeSlivers', n: number) => { s.materials[id] = mat(s, id) - n; };
type R = { ok: true; name?: string } | { ok: false; reason: string };

/** Fabricate, level, or step up a Mark: whichever the piece needs next. */
export function upgrade(s: GameState, slot: RigSlot): R {
  const p = rig(s).pieces[slot];
  if (!p) return { ok: false, reason: 'Unknown piece' };
  if (!p.mark) {
    if (mat(s, 'rigPlating') < FAB_COST.plating || mat(s, 'schematics') < FAB_COST.schematics) return { ok: false, reason: `Needs ${FAB_COST.plating} Rig Plating and ${FAB_COST.schematics} Schematics` };
    take(s, 'rigPlating', FAB_COST.plating); take(s, 'schematics', FAB_COST.schematics);
    p.mark = 1; p.lv = 1;
    return { ok: true, name: 'fab' };
  }
  if (p.lv < MAX_LV) {
    const c = levelCost(p);
    if (mat(s, 'rigPlating') < c) return { ok: false, reason: `Needs ${c} Rig Plating` };
    take(s, 'rigPlating', c); p.lv++;
    return { ok: true, name: 'lv' };
  }
  if (p.mark >= MAX_MARK) return { ok: false, reason: 'Abyssal Sovereign: fully forged' };
  const c = markCost(p);
  if (mat(s, 'rigPlating') < c.plating || mat(s, 'schematics') < c.schematics) return { ok: false, reason: `Needs ${c.plating} Rig Plating and ${c.schematics} Schematics` };
  take(s, 'rigPlating', c.plating); take(s, 'schematics', c.schematics);
  p.mark++; p.lv = 1;
  return { ok: true, name: 'mark' };
}

/** Could upgrade() go ahead on this slot right now (same costs)? Drives the red ! on the rig. */
export function canUpgrade(s: GameState, slot: RigSlot): boolean {
  const p = rig(s).pieces[slot];
  if (!p) return false;
  if (!p.mark) return mat(s, 'rigPlating') >= FAB_COST.plating && mat(s, 'schematics') >= FAB_COST.schematics;
  if (p.lv < MAX_LV) return mat(s, 'rigPlating') >= levelCost(p);
  if (p.mark >= MAX_MARK) return false;
  const c = markCost(p);
  return mat(s, 'rigPlating') >= c.plating && mat(s, 'schematics') >= c.schematics;
}
export const upgradableSlots = (s: GameState) => (Object.keys(rig(s).pieces) as RigSlot[]).filter((k) => canUpgrade(s, k)).length;

export function forgeIsotope(s: GameState, kind: IsotopeKind): R {
  if (!ISOTOPES[kind]) return { ok: false, reason: 'Unknown isotope' };
  const r = rig(s);
  if (r.isotopes.length >= 60) return { ok: false, reason: 'The isotope locker is full' };
  if (mat(s, 'isotopeSlivers') < FORGE_SLIVERS) return { ok: false, reason: `Needs ${FORGE_SLIVERS} Isotope Slivers` };
  take(s, 'isotopeSlivers', FORGE_SLIVERS);
  r.isotopes.push({ id: r.nextIso++, kind, lv: 1 });
  return { ok: true, name: String(r.nextIso - 1) };
}
export function refineIsotope(s: GameState, id: number): R {
  const iso = rig(s).isotopes.find((x) => x.id === id);
  if (!iso) return { ok: false, reason: 'Unknown isotope' };
  if (iso.lv >= MAX_ISO_LV) return { ok: false, reason: 'Fully refined' };
  const c = refineCost(iso.lv);
  if (mat(s, 'isotopeSlivers') < c) return { ok: false, reason: `Needs ${c} Isotope Slivers` };
  take(s, 'isotopeSlivers', c); iso.lv++;
  return { ok: true, name: String(iso.lv) };
}
/** Slot an isotope (or clear the socket with null). An isotope already in another socket moves. */
export function socket(s: GameState, slot: RigSlot, idx: number, id: number | null): R {
  const r = rig(s), p = r.pieces[slot];
  if (!p || !Number.isInteger(idx) || idx < 0 || idx > 2) return { ok: false, reason: 'Unknown socket' };
  if (idx >= socketsOpen(p)) return { ok: false, reason: `Opens at ${MARKS[idx + 1]}` };
  if (id !== null && !r.isotopes.some((x) => x.id === id)) return { ok: false, reason: 'Unknown isotope' };
  if (id !== null) for (const q of Object.values(r.pieces)) q.sockets = q.sockets.map((v) => (v === id ? null : v));
  p.sockets[idx] = id;
  return { ok: true };
}

// ---------------- Bonuses ----------------
/** The highest Mark at which 3 (and 6) pieces stand. */
export function resonance(s: GameState): { three: number; six: number } {
  const marks = RIG_SLOTS.map((k) => rig(s).pieces[k].mark).sort((a, b) => b - a);
  return { three: marks[2] ?? 0, six: marks[5] ?? 0 };
}
export const resonanceHp = (m: number) => m * 2;
export const resonanceSpeed = (m: number) => m * 1.25;
export const resonanceAtk = (m: number) => m;
/** Per-crew bonus (percent): pieces, their isotopes, and the Resonance. Armor-penetration counts as attack. */
export function classPct(s: GameState): Partial<Record<TroopClass, { attack: number; defense: number; hp: number }>> {
  const out: Partial<Record<TroopClass, { attack: number; defense: number; hp: number }>> = {};
  const r = rig(s);
  const put = (c: TroopClass, st: Stat, v: number) => { const o = (out[c] ??= { attack: 0, defense: 0, hp: 0 }); if (st === 'pen' || st === 'attack') o.attack += v; else o[st] += v; };
  for (const k of RIG_SLOTS) {
    const p = r.pieces[k], d = RIG[k];
    if (!p.mark) continue;
    for (const c of d.crews) for (const st of d.stats) put(c, st, pieceBonus(p));
    for (const id of p.sockets.slice(0, socketsOpen(p))) {
      const iso = id === null ? null : r.isotopes.find((x) => x.id === id);
      if (iso) for (const c of d.crews) put(c, ISOTOPES[iso.kind].stat, isoBonus(iso.lv));
    }
  }
  const res = resonance(s);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as TroopClass[]) {
    if (res.three) put(c, 'hp', resonanceHp(res.three));
    if (res.six) put(c, 'attack', resonanceAtk(res.six));
  }
  return out;
}
export const marchPct = (s: GameState) => resonanceSpeed(resonance(s).six);
/** A single number for progress tracking (the Trench Directive): Marks, levels and isotope refinement. */
export function rigScore(s: GameState): { rig: number; iso: number } {
  const r = rig(s);
  return { rig: RIG_SLOTS.reduce((a, k) => a + (r.pieces[k].mark ? (r.pieces[k].mark - 1) * MAX_LV + r.pieces[k].lv : 0), 0), iso: r.isotopes.reduce((a, x) => a + x.lv, 0) };
}
