/**
 * Benthic Symbionts & Recon Probes: companions bonded to the Commander. One is linked at a time, to the 5-hero squad
 * (it fights in Sub-Level, Crucible, Trial and Freighter battles) or to the primary march (its bonus rides on the
 * fleet's crews). Level them with Nutrient Slurry, raise their mutation tier with Helix Samples, and fire a 2-hour
 * Tactical Field Pulse (+50% to the companion's effect) on a 20-hour cooldown.
 */
import type { TroopClass } from '../../data/troops';
import type { GameState } from '../state';
import { systems, type ProbesState, type SymbiontId, type SymbiontState } from './state';

export interface SymbiontDef {
  id: SymbiontId; name: string; kind: 'Symbiont' | 'Recon Probe'; rarity: 'rare' | 'epic' | 'mythic';
  text: string;
  /** Cost to bond (the Eel is the starter). */
  unlock: { catalysts: number; helix: number };
}
export const SYMBIONTS: Record<SymbiontId, SymbiontDef> = {
  eel: { id: 'eel', name: 'Voltaic Trench Eel', kind: 'Symbiont', rarity: 'rare', unlock: { catalysts: 0, helix: 0 },
    text: 'Every 10 s a bio-electric arc stuns enemy Divers for 2 s; Spearheads attack 10% faster.' },
  nautilus: { id: 'nautilus', name: 'Bathymetric Nautilus Drone', kind: 'Recon Probe', rarity: 'epic', unlock: { catalysts: 40, helix: 0 },
    text: 'Searchlight scans reach 20% further; its Field Pulse adds 15% harvesting yield for 2 hours.' },
  mantis: { id: 'mantis', name: 'Carapace Mantis Rig', kind: 'Recon Probe', rarity: 'epic', unlock: { catalysts: 80, helix: 0 },
    text: 'Fractures armor on critical hits: Goliaths and Striker escorts gain 12% armor-penetration.' },
  larva: { id: 'larva', name: 'Abyssal Leviathan Larva', kind: 'Symbiont', rarity: 'mythic', unlock: { catalysts: 120, helix: 40 },
    text: 'Every 12 s a spore cloud restores 8% max hull to all allies; Hullguards gain 15% hull integrity.' },
};
export const MAX_LV = 30, MAX_TIER = 5;
export const PULSE_MS = 2 * 3_600_000, PULSE_COOLDOWN_MS = 20 * 3_600_000;
export const PULSE_BOOST = 0.5;
export const feedCost = (lv: number) => 10 + lv * 6;
export const TIER_COST = [0, 12, 28, 55, 95];
/** Level needed before each mutation. */
export const tierNeedsLv = (tier: number) => tier * 6;

export const probes = (s: GameState): ProbesState => systems(s).probes;
export const owned = (s: GameState, id: SymbiontId): SymbiontState | undefined => probes(s).owned[id];
const mat = (s: GameState, id: 'nutrientSlurry' | 'helixSamples' | 'probeCatalysts') => s.materials[id] ?? 0;
const take = (s: GameState, id: 'nutrientSlurry' | 'helixSamples' | 'probeCatalysts', n: number) => { s.materials[id] = mat(s, id) - n; };

/** Effect multiplier from level and mutation tier. */
export function scale(st: SymbiontState): number { return (1 + 0.02 * (st.lv - 1)) * (1 + 0.12 * (st.tier - 1)); }
export const pulseOn = (s: GameState) => s.now - probes(s).pulseAt < PULSE_MS;
export const pulseReadyAt = (s: GameState) => probes(s).pulseAt + PULSE_COOLDOWN_MS;
/** The linked companion's strength right now (pulse included), or 0 when another one is linked. */
export function power(s: GameState, id: SymbiontId): number {
  const p = probes(s), st = p.owned[id];
  if (p.linked !== id || !st) return 0;
  return scale(st) * (pulseOn(s) ? 1 + PULSE_BOOST : 1);
}

type R = { ok: true; name?: string } | { ok: false; reason: string };
export function bond(s: GameState, id: SymbiontId): R {
  const d = SYMBIONTS[id];
  if (!d) return { ok: false, reason: 'Unknown companion' };
  if (owned(s, id)) return { ok: false, reason: 'Already bonded' };
  if (mat(s, 'probeCatalysts') < d.unlock.catalysts || mat(s, 'helixSamples') < d.unlock.helix) return { ok: false, reason: `Needs ${d.unlock.catalysts} Probe Catalysts${d.unlock.helix ? ` and ${d.unlock.helix} Helix Samples` : ''}` };
  take(s, 'probeCatalysts', d.unlock.catalysts); take(s, 'helixSamples', d.unlock.helix);
  probes(s).owned[id] = { lv: 1, tier: 1 };
  return { ok: true, name: d.name };
}
/** Feed Nutrient Slurry: up to `times` levels, as far as the slurry and the mutation cap allow. */
export function feed(s: GameState, id: SymbiontId, times = 1): R {
  const st = owned(s, id);
  if (!st) return { ok: false, reason: 'Bond it first' };
  let n = 0;
  while (n < times && st.lv < Math.min(MAX_LV, tierNeedsLv(st.tier) + 6) && mat(s, 'nutrientSlurry') >= feedCost(st.lv)) { take(s, 'nutrientSlurry', feedCost(st.lv)); st.lv++; n++; }
  if (!n) return { ok: false, reason: st.lv >= MAX_LV ? 'Fully grown' : st.lv >= tierNeedsLv(st.tier) + 6 ? 'Mutate it to grow further' : `Needs ${feedCost(st.lv)} Nutrient Slurry` };
  return { ok: true, name: String(st.lv) };
}
export function mutate(s: GameState, id: SymbiontId): R {
  const st = owned(s, id);
  if (!st) return { ok: false, reason: 'Bond it first' };
  if (st.tier >= MAX_TIER) return { ok: false, reason: 'Fully mutated' };
  if (st.lv < tierNeedsLv(st.tier)) return { ok: false, reason: `Reach level ${tierNeedsLv(st.tier)} first` };
  const cost = TIER_COST[st.tier];
  if (mat(s, 'helixSamples') < cost) return { ok: false, reason: `Needs ${cost} Helix Samples` };
  take(s, 'helixSamples', cost); st.tier++;
  return { ok: true, name: String(st.tier) };
}
export function link(s: GameState, id: SymbiontId | '', to: 'squad' | 'march'): R {
  const p = probes(s);
  if (id && !p.owned[id]) return { ok: false, reason: 'Bond it first' };
  p.linked = id || null; p.link = to;
  return { ok: true };
}
export function pulse(s: GameState): R {
  const p = probes(s);
  if (!p.linked) return { ok: false, reason: 'Link a companion first' };
  if (s.now < pulseReadyAt(s)) return { ok: false, reason: 'The Field Pulse is recharging' };
  p.pulseAt = s.now;
  return { ok: true };
}

// ---------------- What the companion does ----------------
/** Fleet-wide bonuses (percent) when linked to the primary march. */
export function marchClassPct(s: GameState): Partial<Record<TroopClass, { attack?: number; defense?: number; hp?: number }>> {
  const p = probes(s);
  if (p.link !== 'march' || !p.linked) return {};
  const k = power(s, p.linked);
  if (p.linked === 'eel') return { rifleman: { attack: 10 * k } };
  if (p.linked === 'mantis') return { rally: { attack: 12 * k } };
  if (p.linked === 'larva') return { ironclad: { hp: 15 * k } };
  return {};
}
/** Searchlight reach (percent): the Nautilus works wherever it is linked. */
export const scanPct = (s: GameState) => 20 * power(s, 'nautilus');
/** Harvesting yield (percent) while the Nautilus's Field Pulse runs. */
export const gatherPct = (s: GameState) => (pulseOn(s) ? 15 * scale(owned(s, 'nautilus') ?? { lv: 1, tier: 1 }) * (probes(s).linked === 'nautilus' ? 1 : 0) : 0);
/** Striker escort armor-penetration (percent) from the Mantis. */
export const strikerPct = (s: GameState) => 12 * power(s, 'mantis');
/** The companion that fights beside the 5-hero squad. */
export function squadCompanion(s: GameState): { kind: SymbiontId; k: number } | undefined {
  const p = probes(s);
  if (p.link !== 'squad' || !p.linked || p.linked === 'nautilus') return undefined;
  return { kind: p.linked, k: power(s, p.linked) };
}
