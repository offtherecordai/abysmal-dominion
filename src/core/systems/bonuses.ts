/**
 * Every lasting bonus the Command Programs give, gathered in one place so combat, production and travel read a
 * single source: per-crew stats (Symbionts on the march, the Pressure Rig, the Observation Vault), searchlight reach
 * and harvesting yield.
 */
import { TROOP_CLASSES, type TroopClass } from '../../data/troops';
import type { GameState } from '../state';
import * as Pb from './benthicProbes';
import * as Rg from './pressureRig';
import * as Vt from './pressureVault';

export interface ClassPct { attack: number; defense: number; hp: number }
export type ClassMods = Record<TroopClass, ClassPct>;
const zero = (): ClassMods => Object.fromEntries(TROOP_CLASSES.map((c) => [c, { attack: 0, defense: 0, hp: 0 }])) as unknown as ClassMods;
function add(out: ClassMods, part: Partial<Record<TroopClass, Partial<ClassPct>>>) {
  for (const c of TROOP_CLASSES) { const p = part[c]; if (!p) continue; out[c].attack += p.attack ?? 0; out[c].defense += p.defense ?? 0; out[c].hp += p.hp ?? 0; }
}
/** Per-crew percent bonuses for every fleet (the 5-hero squad gets its companion in battle instead). */
export function classMods(s: GameState): ClassMods {
  const out = zero();
  if (!s.systems) return out;
  add(out, Pb.marchClassPct(s));
  add(out, Rg.classPct(s));
  const vb = Vt.buffs(s);
  for (const c of TROOP_CLASSES) { out[c].attack += vb.attack; out[c].defense += vb.defense; }
  out.ironclad.hp += vb.hullguardHp;
  return out;
}
export const scanPct = (s: GameState) => (s.systems ? Pb.scanPct(s) : 0);
export const gatherPct = (s: GameState) => (s.systems ? Pb.gatherPct(s) + Vt.buffs(s).gather : 0);
/** Magma Core Output and Drydock repair speed (percent) from the Observation Vault. */
export const productionPct = (s: GameState) => (s.systems ? Vt.buffs(s).production : 0);
export const repairPct = (s: GameState) => (s.systems ? Vt.buffs(s).repair : 0);
/** Fleet cruise speed (percent): the Rig's six-piece Resonance. */
export const marchPct = (s: GameState) => (s.systems ? Rg.marchPct(s) + Vt.buffs(s).march : 0);
