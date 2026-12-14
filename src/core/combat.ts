import { HERO_BY_ID } from '../data/heroes';
import { SUB_ABILITY, type SubAbilityId, type SubClass } from '../data/submarines';
import { COUNTER_BONUS, TROOPS, TROOP_CLASSES, TROOP_TIERS, fullSquad, type Squad, type TroopClass } from '../data/troops';
import { heroStats } from './heroes';
import { counterEdge, setBonusOfHeroes } from './factions';
import { randRange } from './rng';
import type { HeroState } from './state';

export interface ArmyModifiers {
  tier: number;
  attackPct: number;
  defensePct: number;
  hpPct: number;
  /** The defender is a Leviathan, a Kraken or a fortified position (garrison, Citadel, dome): the attacker's siege troops (TroopDef.siege, the Goliath) deal their bonus damage. Only read on the defending side. */
  fortified?: boolean;
  /** Lead hero (older call sites). */
  hero?: HeroState | null;
  /** Up to three heroes sailing with the fleet, lead first: the lead counts in full, the others at half. */
  heroes?: (HeroState | null | undefined)[];
  /** Per-crew percent bonuses from the Command Programs (core/systems/bonuses.ts). */
  classPct?: Partial<Record<TroopClass, { attack: number; defense: number; hp: number }>>;
  /** The squadron the fleet sails with (attacker only): its battle ability fires on set rounds (data/submarines.ts). */
  sub?: SubClass;
}

export interface UnitStats { attack: number; defense: number; hp: number }

/** Heroes that count for a fleet, each with its weight (lead 1, supports 0.5). */
export function fleetHeroes(mods: ArmyModifiers): { h: HeroState; w: number }[] {
  const list = (mods.heroes ?? (mods.hero ? [mods.hero] : [])).filter((h): h is HeroState => !!h && h.stars > 0 && !!HERO_BY_ID[h.id]);
  return list.slice(0, 3).map((h, i) => ({ h, w: i === 0 ? 1 : 0.5 }));
}

export function unitStats(cls: TroopClass, mods: ArmyModifiers): UnitStats {
  const base = TROOPS[cls];
  const tier = TROOP_TIERS[Math.max(0, Math.min(TROOP_TIERS.length - 1, mods.tier - 1))];
  let atkPct = mods.attackPct, defPct = mods.defensePct, hpPct = mods.hpPct;
  const cp = mods.classPct?.[cls];
  if (cp) { atkPct += cp.attack; defPct += cp.defense; hpPct += cp.hp; }
  for (const { h, w } of fleetHeroes(mods)) {
    const hs = heroStats(h);
    // Flat commander aura: every 10 hero attack/defense = +1% fleet-wide.
    atkPct += (hs.attack / 10) * w;
    defPct += (hs.defense / 10) * w;
    // Gear: Troop Attack and Troop Armor apply to the whole fleet the hero sails with.
    atkPct += hs.gear.attack * w; defPct += hs.gear.armor * w; hpPct += hs.gear.armor * 0.5 * w;
    if (HERO_BY_ID[h.id].specialty === cls) { atkPct += hs.specialty.attack * w; defPct += hs.specialty.defense * w; hpPct += hs.specialty.hp * w; }
  }
  // Faction sets: two or three heroes of one faction sailing together (data/factions.ts).
  const fs = setBonusOfHeroes(fleetHeroes(mods).map((x) => x.h));
  atkPct += fs.attack; defPct += fs.defense; hpPct += fs.hp;
  return {
    attack: base.attack * tier.statMult * (1 + atkPct / 100),
    defense: base.defense * tier.statMult * (1 + defPct / 100),
    hp: base.hp * tier.statMult * (1 + hpPct / 100),
  };
}

export function armyPower(squad: Partial<Squad>, mods: ArmyModifiers): number {
  let p = 0;
  for (const cls of TROOP_CLASSES) {
    const n = squad[cls] ?? 0;
    if (!n) continue;
    const s = unitStats(cls, mods);
    p += n * (s.attack + s.defense + s.hp / 4);
  }
  return Math.round(p);
}

/** Target priority: Hullguards hold the front; Spearheads and Goliaths hammer the front; Divers flank to the backline (Spearheads, then Goliaths). */
export const TARGET_PRIORITY: Record<TroopClass, TroopClass[]> = {
  ironclad: ['ironclad', 'sapper', 'rifleman', 'rally'],
  rifleman: ['ironclad', 'rifleman', 'sapper', 'rally'],
  sapper: ['rifleman', 'rally', 'sapper', 'ironclad'],
  rally: ['ironclad', 'rifleman', 'sapper', 'rally'],
};

/** Active skills fire on these rounds. */
export const BURST_ROUNDS = [1, 3, 5] as const;
export interface BurstLog { round: number; hero: string; skill: string; pct: number }

export interface RoundLog { round: number; attackerLosses: Squad; defenderLosses: Squad; attackerLeft: Squad; defenderLeft: Squad }

export interface BattleReport {
  winner: 'attacker' | 'defender';
  rounds: RoundLog[];
  attackerStart: Squad;
  defenderStart: Squad;
  attackerEnd: Squad;
  defenderEnd: Squad;
  attackerPower: number;
  defenderPower: number;
  /** Active hero skills that fired for the attacker. */
  bursts?: BurstLog[];
  /** Attacker hero ids, lead first. */
  heroes?: string[];
  /** The attacking squadron's ability, each round it fired. */
  subFx?: { round: number; id: SubAbilityId }[];
}

const DAMAGE_SCALE = 0.35;
const MAX_ROUNDS = 10;

function pickTarget(cls: TroopClass, enemy: Record<TroopClass, number>): TroopClass | null {
  for (const t of TARGET_PRIORITY[cls]) if (enemy[t] > 0.0001) return t;
  return null;
}

function volley(
  rng: { rngSeed: number }, from: Record<TroopClass, number>, fromMods: ArmyModifiers,
  to: Record<TroopClass, number>, toMods: ArmyModifiers, mult = 1,
): Record<TroopClass, number> {
  const losses: Record<TroopClass, number> = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };
  for (const cls of TROOP_CLASSES) {
    const n = from[cls];
    if (n <= 0) continue;
    const target = pickTarget(cls, to);
    if (!target) break;
    const a = unitStats(cls, fromMods);
    const d = unitStats(target, toMods);
    const counter = (TROOPS[cls].strongVs === target ? 1 + COUNTER_BONUS : 1) * (toMods.fortified ? 1 + (TROOPS[cls].siege ?? 0) : 1);
    const dmg = n * a.attack * counter * mult * (a.attack / (a.attack + d.defense)) * DAMAGE_SCALE * randRange(rng, 0.92, 1.08);
    losses[target] += dmg / d.hp;
  }
  for (const cls of TROOP_CLASSES) losses[cls] = Math.min(to[cls], losses[cls]);
  return losses;
}

const toInt = (s: Record<TroopClass, number>): Squad => ({
  ironclad: Math.round(s.ironclad), rifleman: Math.round(s.rifleman), sapper: Math.round(s.sapper), rally: Math.round(s.rally),
});

/** The active skills a fleet's heroes fire, with their strength (lead in full, supports at half). */
export function fleetBursts(mods: ArmyModifiers): { hero: string; skill: string; pct: number }[] {
  return fleetHeroes(mods).map(({ h, w }) => {
    const sk = HERO_BY_ID[h.id].skills[0];
    return { hero: h.id, skill: sk.name, pct: Math.round(sk.pctPerLevel * (h.skills[0] ?? 1) * (1 + 0.2 * (h.stars - 1)) * w * 10) / 10 };
  }).filter((b) => b.pct > 0);
}

/** Deterministic (seeded) simultaneous-volley battle. */
export function simulateBattle(
  rng: { rngSeed: number }, attacker: Partial<Squad>, attackerMods0: ArmyModifiers, defender: Partial<Squad>, defenderMods0: ArmyModifiers,
): BattleReport {
  // Hero fleets against hero fleets: the faction that counters the other's gets an edge (data/factions.ts).
  const edge = counterEdge(fleetHeroes(attackerMods0).map((x) => x.h), fleetHeroes(defenderMods0).map((x) => x.h));
  const attackerMods = edge.a ? { ...attackerMods0, attackPct: attackerMods0.attackPct + edge.a } : attackerMods0;
  const defenderMods = edge.d ? { ...defenderMods0, attackPct: defenderMods0.attackPct + edge.d } : defenderMods0;
  const A = fullSquad(attacker), D = fullSquad(defender);
  const startA = { ...A }, startD = { ...D };
  const rounds: RoundLog[] = [];
  const bursts: BurstLog[] = [];
  const aBursts = fleetBursts(attackerMods), dBursts = fleetBursts(defenderMods);
  const ab = attackerMods.sub ? SUB_ABILITY[attackerMods.sub] : null, subFx: { round: number; id: SubAbilityId }[] = [];
  const alive = (s: Record<TroopClass, number>) => TROOP_CLASSES.some((c) => s[c] >= 0.5);
  for (let r = 1; r <= MAX_ROUNDS && alive(A) && alive(D); r++) {
    const burstRound = (BURST_ROUNDS as readonly number[]).includes(r);
    const aMult = burstRound ? 1 + aBursts.reduce((x, b) => x + b.pct, 0) / 100 : 1;
    const dMult = burstRound ? 1 + dBursts.reduce((x, b) => x + b.pct, 0) / 100 : 1;
    if (burstRound) for (const b of aBursts) bursts.push({ round: r, ...b });
    const fire = ab && ab.rounds.includes(r) ? ab : null;
    if (fire) subFx.push({ round: r, id: fire.id });
    const dMods = fire?.exposePct ? { ...defenderMods, defensePct: defenderMods.defensePct - fire.exposePct } : defenderMods;
    const dLoss = volley(rng, A, attackerMods, D, dMods, aMult * (1 + (fire?.damagePct ?? 0) / 100));
    const aLoss = volley(rng, D, defenderMods, A, attackerMods, dMult * (1 - (fire?.shieldPct ?? 0) / 100));
    for (const c of TROOP_CLASSES) { A[c] -= aLoss[c]; D[c] -= dLoss[c]; }
    rounds.push({ round: r, attackerLosses: toInt(aLoss), defenderLosses: toInt(dLoss), attackerLeft: toInt(A), defenderLeft: toInt(D) });
  }
  const attackerEnd = toInt(A), defenderEnd = toInt(D);
  const ap = armyPower(attackerEnd, attackerMods), dp = armyPower(defenderEnd, defenderMods);
  const winner = !alive(D) && alive(A) ? 'attacker' : !alive(A) ? 'defender' : ap > dp * 1.0 ? 'attacker' : 'defender';
  return {
    winner, rounds, attackerStart: startA, defenderStart: startD, attackerEnd, defenderEnd,
    attackerPower: armyPower(startA, attackerMods), defenderPower: armyPower(startD, defenderMods),
    bursts, heroes: fleetHeroes(attackerMods).map((x) => x.h.id), ...(subFx.length ? { subFx } : {}),
  };
}
