/**
 * State Age: how long this state (the game world everyone shares on play.abysmaldominion.com) has been running. The
 * sea monsters grow with it: in the first days the trench is full of low-level Leviathans new commanders can hunt;
 * week by week stronger beasts, Guardians, the Trench Colossus and finally the elite storm bosses and Trench Kraken
 * sightings come up from the deep.
 *
 * The launch date is part of the game code (not live-ops config), so the client and the game server always agree on
 * the day: every monster's level is part of the shared world.
 *
 * Within a stage, levels also go by depth ring: the Outer Shelf has the lowest, the Mid-Trench the middle, and the
 * Abysmal Core the highest the stage allows.
 */
import { SEA_MONSTERS, type SeaMonsterDef } from '../data/content';
import { armyPower } from './combat';
import type { Grant } from '../monetization/catalog';
import type { Zone } from './mapgeo';

const DAY_MS = 86_400_000;
/** The state opened at midnight US Eastern on 12 December 2026 (Day 1). */
export const STATE_LAUNCH = Date.UTC(2026, 11, 12, 5);
/** The state's day: Day 1 is its first 24 hours (and anything before launch). */
export const stateDay = (now: number) => Math.max(1, Math.floor((now - STATE_LAUNCH) / DAY_MS) + 1);

export type SpawnRole = 'solo' | 'elite' | 'boss';
export interface StateStage {
  /** First day of the stage. */ from: number;
  name: string;
  /** Leviathan levels by depth ring (solo hunts and elite packs), [lowest, highest]. */
  beast: Record<Zone, [number, number]>;
  /** Guardian levels (rally bosses: Abyssal Sentinel, Trench Colossus) by depth ring. */
  guardian: Record<Zone, [number, number]>;
  /** Which kinds each role may be. */
  kinds: Record<SpawnRole, string[]>;
  /** Storm bosses that surface with an Abyssal Pressure Storm. */
  storm: string[];
  /** Trench Kraken sightings on the Sonar Radar. */
  kraken: boolean;
}
export const STATE_STAGES: StateStage[] = [
  { from: 1, name: 'Early State',
    beast: { outer: [1, 3], mid: [2, 4], core: [3, 5] }, guardian: { outer: [1, 1], mid: [1, 2], core: [1, 2] },
    kinds: { solo: ['eel1', 'crab3', 'angler4'], elite: ['crab3', 'angler4'], boss: ['sentinel'] },
    storm: ['anemone', 'maw'], kraken: false },
  { from: 4, name: 'Rising State',
    beast: { outer: [1, 4], mid: [3, 6], core: [5, 8] }, guardian: { outer: [1, 2], mid: [2, 4], core: [3, 6] },
    kinds: { solo: ['eel1', 'crab3', 'angler4', 'wyrm5'], elite: ['wyrm5', 'lev6'], boss: ['sentinel'] },
    storm: ['anemone', 'maw', 'void'], kraken: false },
  { from: 8, name: 'Established State',
    beast: { outer: [1, 5], mid: [4, 9], core: [7, 12] }, guardian: { outer: [2, 4], mid: [4, 8], core: [6, 12] },
    kinds: { solo: ['eel1', 'crab3', 'angler4', 'wyrm5'], elite: ['wyrm5', 'lev6'], boss: ['sentinel', 'colossus'] },
    storm: ['anemone', 'maw', 'void', 'carrion'], kraken: false },
  { from: 15, name: 'Abyssal State',
    beast: { outer: [1, 6], mid: [5, 11], core: [9, 15] }, guardian: { outer: [3, 6], mid: [6, 12], core: [10, 16] },
    kinds: { solo: ['eel1', 'crab3', 'angler4', 'wyrm5'], elite: ['wyrm5', 'lev6'], boss: ['sentinel', 'colossus'] },
    storm: ['anemone', 'maw', 'void', 'carrion', 'synapse'], kraken: true },
];
export const stageFor = (now: number): StateStage => {
  const d = stateDay(now);
  let st = STATE_STAGES[0];
  for (const x of STATE_STAGES) if (d >= x.from) st = x;
  return st;
};
/** The highest monster level anywhere in the trench today. */
export const stateLevelCap = (now: number) => { const st = stageFor(now); return Math.max(st.beast.core[1], st.guardian.core[1]); };

/** The level range a monster of this kind may spawn at, in this ring, today (elite packs sit at the top of the beast range). */
export function levelRange(now: number, def: SeaMonsterDef, ring: Zone, role: SpawnRole): [number, number] {
  const st = stageFor(now);
  if (def.kind === 'guardian') return st.guardian[ring];
  const [lo, hi] = st.beast[ring];
  return role === 'elite' ? [Math.min(hi, lo + 1), hi] : [lo, hi];
}

const BASE = new Map(SEA_MONSTERS.map((d) => [d.id, d] as const));
/** Each level up makes a monster's fleet this much stronger (and each level down, weaker). */
export const LEVEL_STEP = 1.42;
const cache = new Map<string, SeaMonsterDef>();
/**
 * A kind of monster at a given level: its fleet scaled so its power grows LEVEL_STEP per level from the kind's own
 * level (a Lv 1 Abyssal Sentinel is a fraction of the Lv 8 one; a Lv 9 Abyssal Angler far tougher than the Lv 4),
 * fighting at troop tier 1 below Lv 5, and its rewards scaled to match. Keys and BioTags drop only from a monster at
 * (or one level short of) its kind's own level or above. Without a level, the kind as it is.
 */
export function leveledMonster(defId: string, lv?: number): SeaMonsterDef | undefined {
  const base = BASE.get(defId);
  if (!base || !lv || lv === base.level) return base;
  const key = `${defId}:${lv}`;
  const hit = cache.get(key); if (hit) return hit;
  const d = lv - base.level;
  const tier = lv < 5 ? 1 : lv >= 13 ? Math.max(3, base.tier) : d < 0 ? Math.min(base.tier, 2) : base.tier;
  const mods = (t: number) => ({ tier: t, attackPct: 0, defensePct: 0, hpPct: 0 });
  const target = armyPower(base.enemy, mods(base.tier)) * LEVEL_STEP ** d;
  const k = target / Math.max(1, armyPower(base.enemy, mods(tier)));
  const enemy = { ironclad: Math.round(base.enemy.ironclad * k), rifleman: Math.round(base.enemy.rifleman * k), sapper: Math.round(base.enemy.sapper * k), rally: 0 };
  const r = lv / base.level;
  const reward = base.reward.flatMap((g): Grant[] => {
    if (g.type === 'resources') return [{ ...g, bag: Object.fromEntries(Object.entries(g.bag).map(([res, n]) => [res, Math.max(1, Math.round((n ?? 0) * r ** 1.3))])) }];
    if (g.type === 'goldKeys' || g.type === 'silverKeys' || g.type === 'blankTags' || g.type === 'fuelCells') return lv >= base.level - 1 ? [g] : [];
    if ('amount' in g && typeof g.amount === 'number') return [{ ...g, amount: Math.max(1, Math.round(g.amount * r)) }];
    return [g];
  });
  const out: SeaMonsterDef = { ...base, level: lv, tier, enemy, reward };
  cache.set(key, out);
  return out;
}
