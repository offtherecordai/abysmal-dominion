import { HERO_BY_ID } from '../data/heroes';
import { COUNTER_BONUS, TROOPS, TROOP_CLASSES, TROOP_TIERS, type Squad, type TroopClass } from '../data/troops';
import { heroStats } from './heroes';
import { randRange } from './rng';
import type { HeroState } from './state';

export interface ArmyModifiers {
  tier: number;
  attackPct: number;
  defensePct: number;
  hpPct: number;
  hero?: HeroState | null;
}

export interface UnitStats { attack: number; defense: number; hp: number }

export function unitStats(cls: TroopClass, mods: ArmyModifiers): UnitStats {
  const base = TROOPS[cls];
  const tier = TROOP_TIERS[Math.max(0, Math.min(TROOP_TIERS.length - 1, mods.tier - 1))];
  let atkPct = mods.attackPct, defPct = mods.defensePct, hpPct = mods.hpPct;
  if (mods.hero && mods.hero.stars > 0) {
    const hs = heroStats(mods.hero);
    // Flat commander aura: every 10 hero attack/defense = +1% army-wide.
    atkPct += hs.attack / 10;
    defPct += hs.defense / 10;
    // Gear percentages (Lethality, Piercing, Health) apply to the whole army the hero leads.
    atkPct += hs.gear.attackPct; hpPct += hs.gear.hpPct;
    if (HERO_BY_ID[mods.hero.id].specialty === cls) { atkPct += hs.specialty.attack; defPct += hs.specialty.defense; hpPct += hs.specialty.hp; }
  }
  return {
    attack: base.attack * tier.statMult * (1 + atkPct / 100),
    defense: base.defense * tier.statMult * (1 + defPct / 100),
    hp: base.hp * tier.statMult * (1 + hpPct / 100),
  };
}

export function armyPower(squad: Squad, mods: ArmyModifiers): number {
  let p = 0;
  for (const cls of TROOP_CLASSES) {
    const s = unitStats(cls, mods);
    p += squad[cls] * (s.attack + s.defense + s.hp / 4);
  }
  return Math.round(p);
}

/** Target priority: Ironclads hold the front; Riflemen shoot the front; Sappers flank to the backline. */
export const TARGET_PRIORITY: Record<TroopClass, TroopClass[]> = {
  ironclad: ['ironclad', 'sapper', 'rifleman'],
  rifleman: ['ironclad', 'rifleman', 'sapper'],
  sapper: ['rifleman', 'sapper', 'ironclad'],
};

export interface RoundLog { round: number; attackerLosses: Squad; defenderLosses: Squad }

export interface BattleReport {
  winner: 'attacker' | 'defender';
  rounds: RoundLog[];
  attackerStart: Squad;
  defenderStart: Squad;
  attackerEnd: Squad;
  defenderEnd: Squad;
  attackerPower: number;
  defenderPower: number;
}

const DAMAGE_SCALE = 0.35;
const MAX_ROUNDS = 10;

function pickTarget(cls: TroopClass, enemy: Record<TroopClass, number>): TroopClass | null {
  for (const t of TARGET_PRIORITY[cls]) if (enemy[t] > 0.0001) return t;
  return null;
}

function volley(
  rng: { rngSeed: number }, from: Record<TroopClass, number>, fromMods: ArmyModifiers,
  to: Record<TroopClass, number>, toMods: ArmyModifiers,
): Record<TroopClass, number> {
  const losses: Record<TroopClass, number> = { ironclad: 0, rifleman: 0, sapper: 0 };
  for (const cls of TROOP_CLASSES) {
    const n = from[cls];
    if (n <= 0) continue;
    const target = pickTarget(cls, to);
    if (!target) break;
    const a = unitStats(cls, fromMods);
    const d = unitStats(target, toMods);
    const counter = TROOPS[cls].strongVs === target ? 1 + COUNTER_BONUS : 1;
    const dmg = n * a.attack * counter * (a.attack / (a.attack + d.defense)) * DAMAGE_SCALE * randRange(rng, 0.92, 1.08);
    losses[target] += dmg / d.hp;
  }
  for (const cls of TROOP_CLASSES) losses[cls] = Math.min(to[cls], losses[cls]);
  return losses;
}

const toInt = (s: Record<TroopClass, number>): Squad => ({
  ironclad: Math.round(s.ironclad), rifleman: Math.round(s.rifleman), sapper: Math.round(s.sapper),
});

/** Deterministic (seeded) simultaneous-volley battle. */
export function simulateBattle(
  rng: { rngSeed: number }, attacker: Squad, attackerMods: ArmyModifiers, defender: Squad, defenderMods: ArmyModifiers,
): BattleReport {
  const A = { ...attacker }, D = { ...defender };
  const rounds: RoundLog[] = [];
  const alive = (s: Record<TroopClass, number>) => TROOP_CLASSES.some((c) => s[c] >= 0.5);
  for (let r = 1; r <= MAX_ROUNDS && alive(A) && alive(D); r++) {
    const dLoss = volley(rng, A, attackerMods, D, defenderMods);
    const aLoss = volley(rng, D, defenderMods, A, attackerMods);
    for (const c of TROOP_CLASSES) { A[c] -= aLoss[c]; D[c] -= dLoss[c]; }
    rounds.push({ round: r, attackerLosses: toInt(aLoss), defenderLosses: toInt(dLoss) });
  }
  const attackerEnd = toInt(A), defenderEnd = toInt(D);
  const ap = armyPower(attackerEnd, attackerMods), dp = armyPower(defenderEnd, defenderMods);
  const winner = !alive(D) && alive(A) ? 'attacker' : !alive(A) ? 'defender' : ap > dp * 1.0 ? 'attacker' : 'defender';
  return {
    winner, rounds, attackerStart: { ...attacker }, defenderStart: { ...defender }, attackerEnd, defenderEnd,
    attackerPower: armyPower(attacker, attackerMods), defenderPower: armyPower(defender, defenderMods),
  };
}
