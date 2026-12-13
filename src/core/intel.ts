/**
 * Sonar Intel: a batch of 6 to 8 bite-sized missions every 6 hours, near the commander's dome.
 * Locating a mission costs no Oxygen; the player dispatches a sub straight to it.
 *
 *  - Rogue Beast Ambush (combat)  → BioTags, Hero XP (Combat Manuals), Skill Manuals, Alloy
 *  - Distress Beacon (rescue)     → BioTags, rescued crew (troops), resources, Hydro-Accelerators
 *  - Sunken Supply Pod (cache)    → Hydro-Accelerators, Oxygen Canisters, Crystals, resources
 *
 * Every mission claimed today fills the daily Intel progress bar, with bonus chests at 2, 4 and 6.
 *  - Trench Kraken Sighting (rally, Mythic) → a Covenant Rally on a Trench Kraken
 *
 * Rescue and salvage need no battle: the sub arrives, the job is done and the reward waits to be claimed.
 * Every claimed dispatch adds Radar XP; the Radar Array levels itself from Lv 1 to Lv 20, which raises
 * contact count, rarity and rewards. Generation uses the save's seeded RNG so the game server agrees.
 */
import { badgePct } from './covorder';
import { SEA_MONSTERS, type SeaMonsterDef } from '../data/content';
import { leveledMonster, stageFor } from './stateage';
import { HERO_BY_ID } from '../data/heroes';
import type { Squad } from '../data/troops';
import type { Grant } from '../monetization/catalog';
import { checkFleet, takeFleet, type ActionResult } from './actions';
import { startRally } from './covenant';
import { marchTravel } from './economy';
import { applyGrants } from './grants';
import { nextRandom } from './rng';
import { HOUR, log, type GameState, type March } from './state';
import { homeTile, tileById, travelSeconds, type Tile } from './world';

export type IntelKind = 'hunt' | 'rescue' | 'salvage' | 'kraken';
export type IntelRarity = 'common' | 'rare' | 'epic' | 'mythic';
export type IntelStatus = 'new' | 'active' | 'ready' | 'done';
export interface IntelContact {
  id: string; kind: IntelKind; rarity: IntelRarity; name: string; blurb: string;
  /** The open-trench tile it sits on (the map draws it there). */
  tileId: string;
  /** Hunts and Kraken sightings: the Leviathan / Trench Kraken it is. */
  monsterId?: string;
  level: number; enemy: Squad; tier: number; reward: Grant[];
  status: IntelStatus; marchId?: string; seen: boolean;
}
export interface IntelState {
  level: number; xp: number; done: number;
  /** Index of the 6-hour window the current batch belongs to. */
  batch: number; serial: number; contacts: IntelContact[];
  /** Spare Sonar Beacons (force a fresh batch for free), and Crystal force-refreshes used today. */
  beacons: number; forced: { day: number; count: number };
  /** Today's Intel progress bar: missions claimed today and the bonus chests opened. */
  daily?: { day: number; n: number; got: number[] };
}

export const INTEL_MAX_LEVEL = 20;
export const INTEL_REFRESH_MS = 6 * HOUR;
export const INTEL_REFRESH_CRYSTALS = [100, 150, 200, 300, 400] as const; // Crystal force-refresh price, rising each time in a UTC day
export const intelXpNeed = (level: number) => 3 + level; // dispatches to the next Radar Array level
export const RARITY_NAME: Record<IntelRarity, string> = { common: 'Standard Ping', rare: 'Deep Echo', epic: 'Abyssal Anomaly', mythic: 'Trench Signature' };
export const KIND_NAME: Record<IntelKind, string> = { hunt: 'Rogue Beast Ambush', rescue: 'Distress Beacon', salvage: 'Sunken Supply Pod', kraken: 'Trench Kraken Sighting' };

export const newIntel = (): IntelState => ({ level: 1, xp: 0, done: 0, batch: -1, serial: 0, contacts: [], beacons: 1, forced: { day: 0, count: 0 } });
export const intelWindow = (now: number) => Math.floor(now / INTEL_REFRESH_MS);
export const nextIntelRefresh = (s: GameState) => (intelWindow(s.now) + 1) * INTEL_REFRESH_MS;
export function forceRefreshCost(s: GameState): { beacon: boolean; crystals: number | null } {
  if (s.intel.beacons > 0) return { beacon: true, crystals: null };
  const used = s.intel.forced.day === Math.floor(s.now / 86_400_000) ? s.intel.forced.count : 0;
  return { beacon: false, crystals: used < INTEL_REFRESH_CRYSTALS.length ? INTEL_REFRESH_CRYSTALS[used] : null };
}
/** Contacts worth a red dot: not yet looked at, or rewards waiting. */
/** Missions on the scope right now that the commander can still act on (new, or back and ready to claim). */
export const intelAvailable = (s: GameState) => s.intel.contacts.filter((c) => c.status === 'new' || c.status === 'ready').length;
/** Daily Intel progress: bonus chests at 2, 4 and 6 missions claimed in a UTC day. */
export const INTEL_DAILY: { at: number; grants: Grant[] }[] = [
  { at: 2, grants: [{ type: 'batteryCells', amount: 2 }, { type: 'acceleratorMinutes', amount: 30 }] },
  { at: 4, grants: [{ type: 'bioSignatures', heroId: 'universal', amount: 3 }, { type: 'crystals', amount: 40 }] },
  { at: 6, grants: [{ type: 'batteryPacks', amount: 1 }, { type: 'acceleratorMinutes', amount: 120 }, { type: 'crystals', amount: 80 }] },
];
export function intelDaily(s: GameState): { day: number; n: number; got: number[] } {
  const day = Math.floor(s.now / 86_400_000);
  if (!s.intel.daily || s.intel.daily.day !== day) s.intel.daily = { day, n: 0, got: [] };
  return s.intel.daily;
}
export const intelChestsReady = (s: GameState) => INTEL_DAILY.filter((c, i) => intelDaily(s).n >= c.at && !intelDaily(s).got.includes(i)).length;
export function claimIntelChest(s: GameState, i: number): Grant[] | null {
  const d = intelDaily(s), c = INTEL_DAILY[i];
  if (!c || d.n < c.at || d.got.includes(i)) return null;
  d.got.push(i); applyGrants(s, c.grants);
  return c.grants;
}
export const intelAlerts = (s: GameState) => s.intel.contacts.filter((c) => (c.status === 'new' && !c.seen) || c.status === 'ready').length;

// ---------------- Generation ----------------
const pick = <T>(s: GameState, xs: readonly T[]): T => xs[Math.floor(nextRandom(s) * xs.length) % xs.length];
const MON = (id: string) => SEA_MONSTERS.find((m) => m.id === id)!;
const HUNT_POOL: Record<Exclude<IntelRarity, 'mythic'>, string[]> = { common: ['eel1', 'crab3'], rare: ['angler4', 'wyrm5'], epic: ['lev6'] };
const RESCUE_NAMES = ['Stranded Hard-Suit Divers', 'Sunken Escape Pod', 'Flooded Survey Pod', 'Drifting Rescue Bell'];
const SALVAGE_NAMES = { common: ['Pressurized Cargo Wreck', 'Collapsed Salvage Rig'], rare: ['Sunken Freighter Hold', 'Abandoned Ore Barge'], epic: ['Hydrothermal Fissure Cache', 'Black-Smoker Treasure Vent'] };
const SIGNATURE_HEROES = { common: ['rory', 'orin', 'bram'], rare: ['mara', 'silas', 'soren'], epic: ['gideon', 'mara', 'caspian', 'korrath'] };
const TIER_IX: Record<Exclude<IntelRarity, 'mythic'>, number> = { common: 0, rare: 1, epic: 2 };

function rollRarity(s: GameState, lv: number): IntelRarity {
  const r = nextRandom(s) * 100;
  const mythic = lv >= 3 ? 3 + lv * 0.5 : 0, epic = 8 + lv * 1.2, rare = 28 + lv * 0.6;
  if (r < mythic) return 'mythic';
  if (r < mythic + epic) return 'epic';
  if (r < mythic + epic + rare) return 'rare';
  return 'common';
}
/** Add universal signatures to a reward list, topping up an existing universal-signature grant instead of listing it twice. */
function withSignatures(gs: Grant[], n: number): Grant[] {
  const i = gs.findIndex((g) => g.type === 'bioSignatures' && g.heroId === 'universal');
  if (i < 0) return [...gs, { type: 'bioSignatures', heroId: 'universal', amount: n }];
  return gs.map((g, j) => (j === i && g.type === 'bioSignatures' ? { ...g, amount: g.amount + n } : g));
}
const scaleSquad = (q: Partial<Squad>, k: number): Squad => ({ ironclad: Math.round((q.ironclad ?? 0) * k), rifleman: Math.round((q.rifleman ?? 0) * k), sapper: Math.round((q.sapper ?? 0) * k), rally: Math.round((q.rally ?? 0) * k) });
const NONE: Squad = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };

function makeContact(s: GameState, tile: Tile, lv: number, force?: IntelKind): IntelContact {
  // Trench Kraken sightings come with the State Age (Week 3): before then a Kraken roll is an epic contact instead.
  const kraken = stageFor(s.now).kraken;
  if (force === 'kraken' && !kraken) force = 'hunt';
  const rolled = rollRarity(s, lv);
  // A forced Kraken is always a Trench Signature; a forced hunt / rescue / salvage is never one.
  const rarity: IntelRarity = force === 'kraken' ? 'mythic' : (force || !kraken) && rolled === 'mythic' ? 'epic' : rolled;
  const id = `intel_${s.intel.batch}_${s.intel.serial++}`;
  const k = 1 + 0.08 * (lv - 1); // rewards and foes grow with the Radar Array
  const base = { id, rarity, tileId: tile.id, status: 'new' as const, seen: false, tier: 1, enemy: NONE };
  if (rarity === 'mythic') {
    const m = MON(lv >= 10 ? 'colossus' : 'sentinel');
    return { ...base, kind: 'kraken', name: m.name, blurb: 'A Trench Kraken surfaced on long-range sonar. Launch a Covenant Rally with a Goliath before it sinks back into the deep.',
      monsterId: m.id, level: m.level, enemy: scaleSquad(m.enemy, k), tier: m.tier,
      reward: withSignatures([...m.reward, { type: 'crystals', amount: 100 }], 10) };
  }
  const t = TIER_IX[rarity as Exclude<IntelRarity, 'mythic'>], roll0 = nextRandom(s);
  const roll = force === 'hunt' ? 0.1 : force === 'rescue' ? 0.6 : force === 'salvage' ? 0.9 : roll0;
  if (roll < 0.45) {
    // The Leviathan at no more than the State Age's highest beast level today.
    const kind = MON(pick(s, HUNT_POOL[rarity]));
    const m: SeaMonsterDef = leveledMonster(kind.id, Math.min(kind.level, stageFor(s.now).beast.core[1]))!;
    return { ...base, kind: 'hunt', name: m.name, blurb: 'A rogue beast lies in ambush near your dome. A quick fight for BioTags and Hero XP.',
      monsterId: m.id, level: m.level, enemy: scaleSquad(m.enemy, k), tier: m.tier,
      reward: [{ type: 'bioSignatures', heroId: 'universal', amount: [1, 2, 3][t] }, { type: 'combatManuals', amount: [6, 12, 20][t] }, { type: 'skillManuals', amount: [1, 2, 4][t] }, { type: 'resources', bag: { orichalcum: Math.round([250, 600, 1400][t] * k) } }, { type: 'relicEssence', amount: Math.round([3, 6, 12][t] * k) }] };
  }
  if (roll < 0.75) {
    const hero = pick(s, SIGNATURE_HEROES[rarity]);
    const crew = Math.round([10, 20, 40][t] * k);
    return { ...base, kind: 'rescue', name: pick(s, RESCUE_NAMES), blurb: `A distress beacon is pinging from the deep. Rescue the crew and recover ${HERO_BY_ID[hero]?.name.replace(/ ".*"/, '') ?? 'a hero'}'s BioTags.`,
      level: lv,
      reward: [{ type: 'bioSignatures', heroId: rarity === 'common' && nextRandom(s) < 0.5 ? 'universal' : hero, amount: [1, 2, 3][t] },
        { type: 'troops', squad: { ironclad: Math.round(crew * 0.4), rifleman: Math.round(crew * 0.35), sapper: Math.round(crew * 0.25) } },
        { type: 'resources', bag: { rations: Math.round([1500, 3000, 6000][t] * k), obsidian: Math.round([1200, 2400, 4800][t] * k) } }, { type: 'acceleratorMinutes', amount: [15, 30, 60][t] }] };
  }
  const bag = { obsidian: Math.round([3000, 6000, 12000][t] * k), ventgas: Math.round([2500, 5000, 10000][t] * k), rations: Math.round([2500, 5000, 10000][t] * k) };
  return { ...base, kind: 'salvage', name: pick(s, SALVAGE_NAMES[rarity]), blurb: 'A sunken supply pod: Hydro-Accelerators and Oxygen Canisters. Send a crew to haul it up.',
    level: lv, reward: [{ type: 'acceleratorMinutes', amount: [15, 30, 60][t] }, { type: 'batteryCells', amount: [2, 3, 4][t] }, { type: 'crystals', amount: [20, 50, 120][t] }, { type: 'resources', bag }] };
}

/** Open-trench cells 1.5-7 cells from home that no other contact is using. */
function spots(s: GameState, taken: Set<string>): Tile[] {
  const h = homeTile(s.world);
  return s.world.cells.filter((t) => t.kind === 'trench' && !taken.has(t.id) && Math.hypot(t.x - h.x, t.y - h.y) >= 1.5 && Math.hypot(t.x - h.x, t.y - h.y) <= 7);
}

/**
 * Replace every contact not in progress with a fresh batch: 6 missions, 7 from Radar Lv 5, 8 from Lv 10. Every batch
 * carries one Rogue Beast Ambush, one Distress Beacon, one Sunken Supply Pod and (from Week 3) one Trench Kraken.
 */
export const intelBatchSize = (s: GameState) => (s.intel.level >= 10 ? 8 : s.intel.level >= 5 ? 7 : 6);
function rollBatch(s: GameState) {
  const keep = s.intel.contacts.filter((c) => c.status === 'active' || c.status === 'ready');
  const want = Math.max(0, intelBatchSize(s) - keep.length);
  const taken = new Set(keep.map((c) => c.tileId));
  const out = [...keep];
  for (let i = 0; i < want; i++) {
    const pool = spots(s, taken); if (!pool.length) break;
    const t = pool[Math.floor(nextRandom(s) * pool.length) % pool.length];
    taken.add(t.id);
    const have = new Set(out.map((c) => c.kind));
    const force = (['hunt', 'rescue', 'salvage', ...(stageFor(s.now).kraken ? ['kraken'] : [])] as IntelKind[]).find((k) => !have.has(k));
    out.push(makeContact(s, t, s.intel.level, force));
  }
  s.intel.contacts = out;
}

/** Called from advance(): a new 6-hour window brings a new batch. */
export function refreshIntel(s: GameState) {
  const w = intelWindow(s.now);
  if (s.intel.batch === w) return;
  s.intel.batch = w;
  rollBatch(s);
}

/** Force a fresh batch now: a Sonar Beacon, or Crystals (the price climbs with each force-refresh in a UTC day). */
export function forceRefresh(s: GameState): ActionResult {
  const c = forceRefreshCost(s);
  if (c.beacon) s.intel.beacons--;
  else if (c.crystals == null) return { ok: false, reason: 'No more force-refreshes today' };
  else if (s.crystals < c.crystals) return { ok: false, reason: `Need ${c.crystals} Crystals` };
  else {
    s.crystals -= c.crystals;
    const day = Math.floor(s.now / 86_400_000);
    s.intel.forced = { day, count: (s.intel.forced.day === day ? s.intel.forced.count : 0) + 1 };
  }
  rollBatch(s);
  log(s, 'Sonar Radar swept the trench: fresh contacts logged.');
  return { ok: true };
}

export function markIntelSeen(s: GameState) { for (const c of s.intel.contacts) c.seen = true; }

// ---------------- Dispatch, result, claim ----------------
export const contactById = (s: GameState, id: string) => s.intel.contacts.find((c) => c.id === id);
/** Seconds one way: hunts like a Leviathan march, rallies a little longer, rescue and salvage by distance. */
/** One-way travel to a contact before speed bonuses. */
export function intelBaseTravel(s: GameState, c: IntelContact): number {
  if (c.kind === 'hunt') return 20 + c.level * 6;
  if (c.kind === 'kraken') return 60 + c.level * 5;
  const t = tileById(s.world, c.tileId);
  return t ? travelSeconds(s.world, t) : 60;
}
export function intelTravel(s: GameState, c: IntelContact, squad?: Partial<Squad>, heroIds: string[] = []): number {
  // Sonar Contacts are scouting runs: the Silent Tide badge speeds them up.
  return Math.max(5, Math.round(marchTravel(s, intelBaseTravel(s, c), squad, heroIds) / (1 + badgePct(s, 'scout') / 100)));
}

/** Send a fleet to a contact (up to three heroes). Costs no Searchlight Charge. A Kraken sighting is a Covenant Rally instead. */
export function dispatchIntel(s: GameState, id: string, squad: Squad, heroArg: string | null | string[]): ActionResult {
  const heroIds = (Array.isArray(heroArg) ? heroArg : [heroArg]).filter((x): x is string => !!x).slice(0, 3);
  const c = contactById(s, id);
  if (!c) return { ok: false, reason: 'That contact has faded from the radar' };
  if (c.status !== 'new') return { ok: false, reason: 'Already dispatched' };
  if (c.kind === 'kraken') return startRally(s, { type: 'intel', id }, squad, heroIds);
  const chk = checkFleet(s, squad, heroIds, 'scout');
  if (!chk.ok) return chk;
  const travel = intelTravel(s, c, squad, heroIds);
  const m = takeFleet(s, { type: 'intel', id: c.id }, squad, heroIds, { arriveAt: s.now + travel * 1000, returnAt: s.now + travel * 2000 });
  m.targetName = c.name;
  c.status = 'active'; c.marchId = m.id; c.seen = true;
  log(s, `${KIND_NAME[c.kind]} dispatched: ${c.name}.`);
  return { ok: true };
}

/**
 * The sub reached the contact. Rescue and salvage simply succeed; hunts and rallies fight (the battle is run by
 * the caller, which owns the combat rules) and `won` says how it went. A lost fight puts the contact back up.
 */
export function settleIntel(s: GameState, m: March, won: boolean) {
  const c = contactById(s, m.target.id); if (!c) return;
  c.marchId = undefined;
  if (won) { c.status = 'ready'; log(s, `Sonar Contact complete: ${c.name}. Claim the reward on the Sonar Radar.`); }
  else { c.status = 'new'; log(s, `${c.name} drove off your dispatch. It is still on the radar.`); }
}

/** Claim a finished contact: rewards, Radar XP, and an automatic Radar Array level-up (+1 Sonar Beacon each). */
export function claimIntel(s: GameState, id: string): ActionResult & { levelUp?: number } {
  const c = contactById(s, id);
  if (!c || c.status !== 'ready') return { ok: false, reason: 'Nothing to claim' };
  applyGrants(s, c.reward);
  c.status = 'done';
  const it = s.intel;
  it.done++;
  intelDaily(s).n++;
  s.stats.intelDone = (s.stats.intelDone ?? 0) + 1;
  let levelUp: number | undefined;
  if (it.level < INTEL_MAX_LEVEL) {
    it.xp += c.rarity === 'mythic' ? 3 : c.rarity === 'epic' ? 2 : 1;
    while (it.level < INTEL_MAX_LEVEL && it.xp >= intelXpNeed(it.level)) {
      it.xp -= intelXpNeed(it.level); it.level++; it.beacons++; levelUp = it.level;
      log(s, `Radar Array upgraded to Lv ${it.level}. +1 Sonar Beacon.`);
    }
    if (it.level >= INTEL_MAX_LEVEL) it.xp = 0;
  }
  return { ok: true, levelUp };
}
