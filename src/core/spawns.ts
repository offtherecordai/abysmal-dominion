/**
 * The live monster population on the Trench Map.
 *
 *  - Home ring: 9 monsters always inside one Searchlight SCAN (600) of your Home Dome (5 solo Leviathans,
 *    3 elite packs, 1 rally boss). If it ever drops below 8, it refills at once.
 *  - The rest of the trench: 57 more (66 in all), placed by depth ring. The Outer Shelf holds low-level solo
 *    Leviathans, the Mid-Trench the elite packs, and the Abysmal Core the top-tier bosses. Nothing ever spawns in
 *    the Dead Zone round The Sunken Citadel: that seabed stays clear for domes teleporting in.
 *  - Spacing: any two monsters stay at least 2.5 sprite widths apart (centre to centre, using the larger pair's
 *    mean width), so their pictures and level badges never touch. They also keep clear of locations and nodes.
 *  - A defeated monster comes back 15-30 seconds later at fresh random coordinates in the same zone: never on
 *    the spot it was cleared from (2.5 sprite widths clear of it), and as a different kind where the role allows,
 *    so every SCAN finds a changed map. Monsters nobody hunts roam off after 30-60 minutes and are replaced the
 *    same way. If the trench falls below 80% of capacity, everything pending respawns at once.
 *
 * Placement is seeded from the save (rngSeed + spawn number), so the game server lands on the same spots.
 */
import { SEA_MONSTERS, type SeaMonsterDef } from '../data/content';
import { PAD, R_CORE, R_DEAD, R_MID, TILE_WIDTH, centerDist, hash01, nodePos, tilePos, worldSize, zoneAt, CENTER, type Zone } from './mapgeo';
import type { GameState } from './state';
import { homeTile } from './world';

export type SpawnRole = 'solo' | 'elite' | 'boss';
export interface MonsterSpawn {
  id: string; def: string; role: SpawnRole; zone: 'home' | 'map'; x: number; y: number; bornAt: number;
  /** Open-trench monsters: the depth ring this slot belongs to (its replacement comes back in the same ring). */
  ring?: Zone;
  /** Set when it was defeated: it leaves the map and a replacement is due at `respawnAt`. */
  diedAt?: number; respawnAt?: number;
  /** Its replacement has spawned; the record stays only while a fleet still references it. */
  replaced?: boolean;
  /** It roamed off rather than being defeated. */
  expired?: boolean;
}
export interface MonsterPop { v: number; seq: number; spawns: MonsterSpawn[] }

const POP_VERSION = 2;
/** Inside this radius of the Home Dome (the SCAN radius, less a margin) sits the home ring. */
export const HOME_RING = 580;
const HOME_CLEAR = 135; // keep the dome itself clear
export const HOME_MIX: Record<SpawnRole, number> = { solo: 5, elite: 3, boss: 1 };
export const HOME_MIN = 8;
/** Open-trench slots per depth ring: bosses hold the Abysmal Core, elite packs the Mid-Trench, solo Leviathans the Outer Shelf. */
export const RING_MIX: Record<Zone, Record<SpawnRole, number>> = {
  core: { boss: 4, elite: 4, solo: 0 },
  mid: { boss: 1, elite: 10, solo: 3 },
  outer: { boss: 0, elite: 0, solo: 35 },
};
const sum = (m: Record<SpawnRole, number>) => m.solo + m.elite + m.boss;
/** Total population: kept a little under what the trench can hold at full spacing, so every respawn has fresh room. */
export const MAP_CAP = sum(HOME_MIX) + sum(RING_MIX.core) + sum(RING_MIX.mid) + sum(RING_MIX.outer);
/** Below this the trench refills at once (above 80% of capacity, and never under 60). */
export const MAP_FLOOR = Math.max(60, Math.ceil(MAP_CAP * 0.8));
export const RESPAWN_MIN_MS = 15_000, RESPAWN_MAX_MS = 30_000;
/** Centre-to-centre spacing between two monsters, in sprite widths. */
export const SPACING = 2.5;
/** How long a monster nobody hunts stays before roaming off (game time). */
export const LIFE_MIN_MS = 30 * 60_000, LIFE_MAX_MS = 60 * 60_000;

const ROLE_DEFS: Record<SpawnRole, string[]> = { solo: ['eel1', 'crab3', 'angler4'], elite: ['wyrm5', 'lev6'], boss: ['sentinel', 'colossus'] };
/** Which kinds each ring breeds (repeats weight the roll): stronger the deeper in. */
const RING_DEFS: Record<Zone, Record<SpawnRole, string[]>> = {
  outer: { solo: ['eel1', 'eel1', 'crab3'], elite: ['wyrm5'], boss: ['sentinel'] },
  mid: { solo: ['crab3', 'angler4', 'angler4'], elite: ['wyrm5', 'wyrm5', 'lev6'], boss: ['sentinel'] },
  core: { solo: ['angler4'], elite: ['lev6', 'lev6', 'wyrm5'], boss: ['colossus', 'sentinel'] },
};
/** Distance band from the Citadel for each ring (the Core starts outside the Dead Zone). */
const RING_BAND: Record<Zone, [number, number]> = { core: [R_DEAD + 60, R_CORE], mid: [R_CORE, R_MID], outer: [R_MID, Infinity] };
/** Where a full ring overflows to. */
const RING_NEXT: Record<Zone, Zone[]> = { core: ['mid'], mid: ['outer', 'core'], outer: ['mid'] };
const DEF = (id: string) => SEA_MONSTERS.find((d) => d.id === id)!;
/** Drawn width of a monster's picture, in world units (the map draws them at this size). */
export const monsterWidth = (d: SeaMonsterDef) => (d.rally && d.kind === 'guardian' && d.level >= 12 ? 200 : d.kind === 'guardian' ? 150 : 84 + d.level * 6);
export const minGap = (a: SeaMonsterDef, b: SeaMonsterDef) => (SPACING * (monsterWidth(a) + monsterWidth(b))) / 2;

const alive = (sp: MonsterSpawn) => sp.diedAt === undefined;
export const liveMonsters = (s: GameState) => (s.monsters?.spawns ?? []).filter(alive);
export const spawnById = (s: GameState, id: string | undefined) => (id ? s.monsters?.spawns.find((x) => x.id === id) : undefined);

/** Things monsters keep clear of: locations (not open trench) and resource nodes, with their drawn widths. */
function obstacles(s: GameState) {
  const out: { x: number; y: number; w: number }[] = [];
  for (const t of s.world.tiles) { const w = TILE_WIDTH[t.kind]; if (w) out.push({ ...tilePos(t), w }); }
  for (const n of s.gather?.nodes ?? []) { const p = nodePos(s.world, n); if (p) out.push({ ...p, w: 90 }); }
  return out;
}

/** Which monster this spawn will be: by role, and for the open trench by its depth ring (stronger the deeper in). */
function pickDef(s: GameState, id: string, role: SpawnRole, zone: 'home' | 'map', ring: Zone, notDef?: string, slot?: number): SeaMonsterDef {
  const pool = zone === 'home' ? (role === 'boss' ? ['sentinel'] : ROLE_DEFS[role]) : RING_DEFS[ring][role];
  // Seeding walks the pool in order so every kind is on the map from the start; later spawns roll.
  const d = DEF(slot !== undefined ? [...new Set(pool)][slot % new Set(pool).size] : pool[Math.floor(hash01(`${s.rngSeed}:${id}:def`, 7) * pool.length)]);
  if (!notDef || d.id !== notDef) return d;
  // Rotate: the replacement is a different kind where the ring breeds more than one.
  const other = pool.filter((x) => x !== notDef);
  return other.length ? DEF(other[Math.floor(hash01(`${s.rngSeed}:${id}:rot`, 8) * other.length)]) : d;
}

/**
 * Seeded placement: try many spots in the zone that keep the full spacing from every live monster and clear of
 * every location. The home ring packs tight (the snuggest valid spot, so all nine fit inside one SCAN);
 * the open trench takes the first valid spot (an even, natural scatter). Returns null if none fits.
 */
function place(s: GameState, id: string, def: SeaMonsterDef, zone: 'home' | 'map', ring: Zone, live: MonsterSpawn[], obs: { x: number; y: number; w: number }[], clear = 0.62, avoid?: { x: number; y: number }, avoidK = SPACING) {
  const home = tilePos(homeTile(s.world)), size = worldSize(s.world), w = monsterWidth(def);
  const lo = PAD * 0.55, hi = size - PAD * 0.55;
  const [bandLo, bandHi] = RING_BAND[ring], dead = R_DEAD + 40 + w / 2;
  let best: { x: number; y: number } | null = null, bestRoom = -Infinity;
  const tries = zone === 'home' ? 500 : 400;
  for (let i = 0; i < tries; i++) {
    let x: number, y: number;
    if (zone === 'home') {
      const a = hash01(`${s.rngSeed}:${id}:a${i}`, 11) * Math.PI * 2;
      const r = Math.sqrt(HOME_CLEAR ** 2 + hash01(`${s.rngSeed}:${id}:r${i}`, 12) * (HOME_RING ** 2 - HOME_CLEAR ** 2));
      x = home.x + Math.cos(a) * r; y = home.y + Math.sin(a) * r;
    } else if (i % 2 && live.length) {
      // Gap-finding (as in Poisson-disc sampling): try just outside a random monster's spacing ring.
      const o = live[Math.floor(hash01(`${s.rngSeed}:${id}:n${i}`, 15) * live.length)], g = minGap(def, DEF(o.def));
      const a = hash01(`${s.rngSeed}:${id}:a${i}`, 16) * Math.PI * 2, r = g * (1.01 + hash01(`${s.rngSeed}:${id}:r${i}`, 17) * 0.4);
      x = o.x + Math.cos(a) * r; y = o.y + Math.sin(a) * r;
    } else if (Number.isFinite(bandHi)) {
      // An even scatter across the ring's annulus.
      const a = hash01(`${s.rngSeed}:${id}:x${i}`, 13) * Math.PI * 2;
      const r = Math.sqrt(bandLo ** 2 + hash01(`${s.rngSeed}:${id}:y${i}`, 14) * (bandHi ** 2 - bandLo ** 2));
      x = CENTER + Math.cos(a) * r; y = CENTER + Math.sin(a) * r;
    } else {
      x = lo + hash01(`${s.rngSeed}:${id}:x${i}`, 13) * (hi - lo); y = lo + hash01(`${s.rngSeed}:${id}:y${i}`, 14) * (hi - lo);
    }
    if (x < lo || y < lo || x > hi || y > hi) continue;
    const rc = centerDist(x, y);
    if (rc < dead) continue; // the Dead Zone stays barren
    if (zone === 'map') {
      if (rc < bandLo || rc > bandHi) continue;
      if (Math.hypot(x - home.x, y - home.y) < HOME_RING + 140) continue; // the open trench leaves the home ring alone
    }
    if (avoid && Math.hypot(avoid.x - x, avoid.y - y) < avoidK * w) continue; // never back on the spot just cleared
    let room = Infinity;
    for (const o of live) room = Math.min(room, Math.hypot(o.x - x, o.y - y) - minGap(def, DEF(o.def)));
    for (const o of obs) room = Math.min(room, Math.hypot(o.x - x, o.y - y) - clear * (w + o.w));
    if (room < 0) continue;
    if (zone === 'map') return { x, y };
    if (-room > bestRoom) { bestRoom = -room; best = { x, y }; } // tightest fit wins
  }
  return best;
}

/** Add one monster of `role` in `zone` (and depth ring). Returns false when there is no room left that keeps the spacing. */
function spawnOne(s: GameState, pop: MonsterPop, role: SpawnRole, zone: 'home' | 'map', ring: Zone, obs = obstacles(s), prev?: MonsterSpawn, avoidK = SPACING, slot?: number): boolean {
  const live = pop.spawns.filter(alive);
  // The home ring must always fill: later attempts use the smallest monster of the role and let it sit closer
  // to locations (sprites still never touch). Monster-to-monster spacing is never relaxed.
  const plan = zone === 'home' ? [0.62, 0.62, 0.56, 0.5, 0.45, 0.45] : [0.62, 0.62, 0.56, 0.5];
  // A full ring overflows into its neighbour (the monster still belongs to its own ring and returns there later).
  for (const at of zone === 'home' ? [ring] : [ring, ...RING_NEXT[ring]]) {
    for (let attempt = 0; attempt < plan.length; attempt++) {
      const id = `sp${pop.seq++}`;
      const pool = zone === 'home' ? ROLE_DEFS[role] : RING_DEFS[ring][role];
      const small = pool.find((x) => x !== prev?.def) ?? pool[0];
      // Fallback (avoidK < SPACING): the smallest of the role, so it fits the gap the defeated one left.
      const def = avoidK < SPACING ? DEF(zone === 'home' && role === 'boss' ? 'sentinel' : pool[0])
        : zone === 'home' && attempt >= 2 ? DEF(role === 'boss' ? 'sentinel' : small) : pickDef(s, id, role, zone, ring, prev?.def, attempt === 0 && at === ring ? slot : undefined);
      const spot = place(s, id, def, zone, at, live, obs, plan[attempt], prev, avoidK);
      if (!spot) continue;
      pop.spawns.push({ id, def: def.id, role, zone, x: spot.x, y: spot.y, bornAt: s.now, ...(zone === 'map' ? { ring } : {}) });
      return true;
    }
  }
  return false;
}

const respawnDelay = (s: GameState, sp: MonsterSpawn) => RESPAWN_MIN_MS + Math.round(hash01(`${s.rngSeed}:${sp.id}:re`, 21) * (RESPAWN_MAX_MS - RESPAWN_MIN_MS));
const lifetime = (s: GameState, sp: MonsterSpawn) => LIFE_MIN_MS + Math.round(hash01(`${s.rngSeed}:${sp.id}:life`, 22) * (LIFE_MAX_MS - LIFE_MIN_MS));

function fresh(s: GameState): MonsterPop {
  const pop: MonsterPop = { v: POP_VERSION, seq: 0, spawns: [] };
  const obs = obstacles(s), homeRing = zoneAt(...xy(tilePos(homeTile(s.world))));
  // Bosses and elites first (they need the most room), then the solo Leviathans.
  if (homeRingFits(s)) for (const role of ['boss', 'elite', 'solo'] as SpawnRole[]) for (let i = 0; i < HOME_MIX[role]; i++) spawnOne(s, pop, role, 'home', homeRing, obs);
  for (const role of ['boss', 'elite', 'solo'] as SpawnRole[]) for (const ring of ['core', 'mid', 'outer'] as Zone[]) {
    for (let i = 0; i < RING_MIX[ring][role]; i++) spawnOne(s, pop, role, 'map', ring, obs, undefined, SPACING, i);
  }
  return pop;
}
const xy = (p: { x: number; y: number }): [number, number] => [p.x, p.y];
/** A dome staged by the Dead Zone has no room for a home ring (that seabed is kept barren). */
export const homeRingFits = (s: GameState) => centerDist(...xy(tilePos(homeTile(s.world)))) >= R_DEAD + HOME_RING * 0.75;

/** Called from advance(): seed the population, bring back the dead on time, and backfill a thin map at once. */
export function refreshMonsters(s: GameState) {
  if (!s.monsters || s.monsters.v !== POP_VERSION) s.monsters = fresh(s);
  const pop = s.monsters;
  const due = (sp: MonsterSpawn) => sp.diedAt !== undefined && !sp.replaced;
  // No room that keeps the spacing: stay pending and try again on the next tick.
  // Keep 2.5 sprite widths from the spot just cleared while there is time; at the 30-second mark, if the
  // crowded trench still has no such gap, step down to 1, ½ then ¼ sprite width (fresh coordinates, never the same spot).
  const respawn = (sp: MonsterSpawn) => {
    const late = s.now >= (sp.diedAt ?? 0) + RESPAWN_MAX_MS;
    const ring = sp.ring ?? zoneAt(sp.x, sp.y);
    if (spawnOne(s, pop, sp.role, sp.zone, ring, undefined, sp) || (late && [1, 0.5, 0.25].some((k) => spawnOne(s, pop, sp.role, sp.zone, ring, undefined, sp, k)))) sp.replaced = true;
  };
  // Roaming off: a monster past its lifetime that no fleet is heading for leaves, and its replacement is due as usual.
  for (const sp of pop.spawns) {
    if (!alive(sp) || s.now < sp.bornAt + lifetime(s, sp)) continue;
    if (s.marches.some((m) => m.spawn === sp.id && m.returnAt > s.now)) continue;
    sp.diedAt = s.now; sp.expired = true; sp.respawnAt = s.now + respawnDelay(s, sp);
  }
  for (const sp of pop.spawns.filter(due)) if ((sp.respawnAt ?? 0) <= s.now) respawn(sp);
  // Immediate backfill: the home ring never drops below HOME_MIN, the trench never below 80% of capacity.
  const pending = () => pop.spawns.filter(due).sort((a, b) => (a.respawnAt ?? 0) - (b.respawnAt ?? 0));
  for (const sp of pending()) if (sp.zone === 'home' && pop.spawns.filter((x) => alive(x) && x.zone === 'home').length < HOME_MIN) respawn(sp);
  for (const sp of pending()) if (pop.spawns.filter(alive).length < MAP_FLOOR) respawn(sp);
  // Forget the defeated once replaced, unless a fleet still sails to (or from) where they were.
  pop.spawns = pop.spawns.filter((sp) => alive(sp) || !sp.replaced || s.marches.some((m) => m.spawn === sp.id && m.returnAt > s.now));
}

/** A fleet won against this monster: it leaves the map, and a replacement is due in 15-30 seconds. */
export function defeatSpawn(s: GameState, id: string | undefined) {
  const sp = spawnById(s, id); if (!sp || !alive(sp)) return;
  sp.diedAt = s.now;
  sp.respawnAt = s.now + respawnDelay(s, sp);
  refreshMonsters(s); // the 80% / home-ring backfill applies straight away
}

/** The live monster a fleet should sail at: the one picked on the map, or else the nearest of that kind. */
export function huntTarget(s: GameState, defId: string, spawnId?: string): MonsterSpawn | undefined {
  if (!s.monsters) refreshMonsters(s); // a brand-new save before its first tick
  const picked = spawnById(s, spawnId);
  if (picked && alive(picked) && picked.def === defId) return picked;
  const home = tilePos(homeTile(s.world));
  return liveMonsters(s).filter((x) => x.def === defId).sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y))[0];
}

/**
 * The Home Dome teleported: its old ring of monsters roams off and regroups round the new spot (where there is
 * room; beside the Dead Zone there is none, so they return to the open trench instead).
 */
export function rehomeMonsters(s: GameState) {
  if (!s.monsters) return;
  const pop = s.monsters, fits = homeRingFits(s);
  const leave = (sp: MonsterSpawn, zone: 'home' | 'map') => {
    sp.diedAt = s.now; sp.expired = true; sp.respawnAt = s.now;
    // The replacement inherits the record's zone and ring.
    sp.zone = zone; sp.ring = zone === 'map' ? (sp.role === 'boss' ? 'core' : sp.role === 'elite' ? 'mid' : 'outer') : undefined;
  };
  const had = pop.spawns.filter((sp) => alive(sp) && sp.zone === 'home');
  for (const sp of had) leave(sp, fits ? 'home' : 'map');
  if (fits && !had.length) {
    // Coming back out from the Dead Zone: monsters from the far side of the trench regroup as the new home ring.
    const home = tilePos(homeTile(s.world)), d = (sp: MonsterSpawn) => Math.hypot(sp.x - home.x, sp.y - home.y);
    for (const role of ['boss', 'elite', 'solo'] as SpawnRole[]) {
      for (const sp of pop.spawns.filter((x) => alive(x) && x.zone === 'map' && x.role === role).sort((a, b) => d(b) - d(a)).slice(0, HOME_MIX[role])) leave(sp, 'home');
    }
  }
  refreshMonsters(s);
}
