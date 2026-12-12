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
import { MAP_SCALE, PAD, R_CORE, R_DEAD, R_MID, TILE_WIDTH, centerDist, hash01, nodePos, seededStream, tilePos, worldSize, zoneAt, CENTER, type Zone } from './mapgeo';
import type { GameState } from './state';
import { stormInfo } from './storm';
import { homeTile } from './world';
import { leveledMonster, levelRange, stageFor, type SpawnRole } from './stateage';

export type { SpawnRole } from './stateage';
export interface MonsterSpawn {
  id: string; def: string; role: SpawnRole; zone: 'home' | 'map'; x: number; y: number; bornAt: number;
  /** Its level, set by the State Age and its ring when it surfaced (core/stateage.ts); none on older saves: its kind's own. */
  lv?: number;
  /** Open-trench monsters: the depth ring this slot belongs to (its replacement comes back in the same ring). */
  ring?: Zone;
  /** Set when it was defeated: it leaves the map and a replacement is due at `respawnAt`. */
  diedAt?: number; respawnAt?: number;
  /** Its replacement has spawned; the record stays only while a fleet still references it. */
  replaced?: boolean;
  /** It roamed off rather than being defeated. */
  expired?: boolean;
  /** A storm boss: the Abyssal Pressure Storm (its id) it surfaced with. It leaves the map when that storm ends. */
  storm?: number;
  /** Its replacement found no room last time: it looks again from this time on (see RETRY_MS). */
  retryAt?: number;
}
export interface MonsterPop { v: number; seq: number; spawns: MonsterSpawn[]; /** The storm whose bosses have been seeded. */ stormFor?: number }

const POP_VERSION = 3; // 3: levels by State Age and ring (the whole population surfaces again under the new rules)
/** Inside this radius of the Home Dome (the SCAN radius, less a margin) sits the home ring. */
export const HOME_RING = 580 * MAP_SCALE;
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
const RING_BAND: Record<Zone, [number, number]> = { core: [R_DEAD + 60 * MAP_SCALE, R_CORE], mid: [R_CORE, R_MID], outer: [R_MID, Infinity] };
/** Where a full ring overflows to. */
const RING_NEXT: Record<Zone, Zone[]> = { core: ['mid'], mid: ['outer', 'core'], outer: ['mid'] };
/** How long a replacement that found no room waits before it looks again (game time). */
export const RETRY_MS = 10_000;
const DEF_BY_ID = new Map(SEA_MONSTERS.map((d) => [d.id, d] as const));
const DEF = (id: string) => DEF_BY_ID.get(id)!;
/** Drawn width of a monster's picture, in world units (the map draws them at this size). */
export const monsterWidth = (d: SeaMonsterDef) => (d.rally && d.kind === 'guardian' && d.level >= 12 ? 200 : d.kind === 'guardian' ? 150 : 84 + d.level * 6);
export const minGap = (a: SeaMonsterDef, b: SeaMonsterDef) => (SPACING * (monsterWidth(a) + monsterWidth(b))) / 2;

const alive = (sp: MonsterSpawn) => sp.diedAt === undefined;
/** A spawn as it fights and is drawn: its kind at its own level. */
export const spawnDef = (sp: Pick<MonsterSpawn, 'def' | 'lv'>): SeaMonsterDef => leveledMonster(sp.def, sp.lv) ?? DEF(sp.def);
/** Kinds the State Age allows for a role: the pool's own where it has any, else the stage's list. */
function allowed(s: GameState, role: SpawnRole, pool: string[]): string[] {
  const ok = stageFor(s.now).kinds[role], kept = pool.filter((x) => ok.includes(x));
  return kept.length ? kept : ok;
}
/** A new spawn's level: rolled from its seed within the State Age's range for its kind, ring and role. */
function rollLevel(s: GameState, id: string, def: SeaMonsterDef, ring: Zone, role: SpawnRole): number {
  const [lo, hi] = levelRange(s.now, def, ring, role);
  return lo + Math.min(hi - lo, Math.floor(hash01(`${s.rngSeed}:${id}:lv`, 9) * (hi - lo + 1)));
}
export const liveMonsters = (s: GameState) => (s.monsters?.spawns ?? []).filter(alive);
export const spawnById = (s: GameState, id: string | undefined) => (id ? s.monsters?.spawns.find((x) => x.id === id) : undefined);

/** Things monsters keep clear of: locations (not open trench) and resource nodes, with their drawn widths. */
function obstacles(s: GameState) {
  const out: { x: number; y: number; w: number }[] = [];
  for (const t of s.world.cells) { const w = TILE_WIDTH[t.kind]; if (w) out.push({ ...tilePos(t), w }); }
  for (const n of s.gather?.nodes ?? []) { const p = nodePos(s.world, n); if (p) out.push({ ...p, w: 90 }); }
  return out;
}

/** Which monster this spawn will be: by role, and for the open trench by its depth ring (stronger the deeper in). */
function pickDef(s: GameState, id: string, role: SpawnRole, zone: 'home' | 'map', ring: Zone, notDef?: string, slot?: number): SeaMonsterDef {
  const pool = allowed(s, role, zone === 'home' ? (role === 'boss' ? ['sentinel'] : ROLE_DEFS[role]) : RING_DEFS[ring][role]);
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
/**
 * A fast, repeatable stream of numbers in [0, 1) for one placement, seeded from its key (FNV-1a, then mulberry32).
 * Placement draws hundreds of candidates; hashing a fresh string for every one was most of the game server's CPU.
 */
const stream = seededStream;

/**
 * Find a spot for a new monster: the first candidate in the open trench that keeps its spacing from every monster and
 * location, or round the Home Dome the tightest such fit. Kept lean because it runs on the game server for every
 * player on every request that brings a monster back: sizes are looked up once, a candidate is dropped at the first
 * thing it is too close to, and distances are compared squared.
 */
function place(s: GameState, id: string, def: SeaMonsterDef, zone: 'home' | 'map', ring: Zone, live: MonsterSpawn[], obs: { x: number; y: number; w: number }[], clear = 0.62, avoid?: { x: number; y: number }, avoidK = SPACING, tight = 1) {
  const home = tilePos(homeTile(s.world)), size = worldSize(s.world), w = monsterWidth(def);
  const lo = PAD * 0.55, hi = size - PAD * 0.55;
  const [bandLo, bandHi] = RING_BAND[ring], dead = R_DEAD + 40 * MAP_SCALE + w / 2;
  // Everything to keep clear of, with the gap each one needs: monsters first (the usual reason a spot fails).
  const n = live.length + obs.length, X: number[] = new Array(n), Y: number[] = new Array(n), G: number[] = new Array(n);
  live.forEach((o, k) => { X[k] = o.x; Y[k] = o.y; G[k] = minGap(def, spawnDef(o)) * tight; });
  obs.forEach((o, j) => { const k = live.length + j; X[k] = o.x; Y[k] = o.y; G[k] = clear * (w + o.w); });
  const liveGap = live.map((o) => minGap(def, spawnDef(o)));
  const avoidD = avoidK * w, homeR = HOME_RING + 140 * MAP_SCALE;
  const rnd = stream(`${s.rngSeed}:${id}`);
  let best: { x: number; y: number } | null = null, bestRoom = -Infinity;
  const tries = zone === 'home' ? 500 : 400;
  for (let i = 0; i < tries; i++) {
    // Three draws per candidate whichever way it is made, so each candidate's numbers stay the same.
    const r1 = rnd(), r2 = rnd(), r3 = rnd();
    let x: number, y: number;
    if (zone === 'home') {
      const a = r1 * Math.PI * 2, r = Math.sqrt(HOME_CLEAR ** 2 + r2 * (HOME_RING ** 2 - HOME_CLEAR ** 2));
      x = home.x + Math.cos(a) * r; y = home.y + Math.sin(a) * r;
    } else if (i % 2 && live.length) {
      // Gap-finding (as in Poisson-disc sampling): try just outside a random monster's spacing ring.
      const k = Math.floor(r3 * live.length), o = live[k];
      const a = r1 * Math.PI * 2, r = liveGap[k] * (1.01 + r2 * 0.4);
      x = o.x + Math.cos(a) * r; y = o.y + Math.sin(a) * r;
    } else if (Number.isFinite(bandHi)) {
      // An even scatter across the ring's annulus.
      const a = r1 * Math.PI * 2, r = Math.sqrt(bandLo ** 2 + r2 * (bandHi ** 2 - bandLo ** 2));
      x = CENTER + Math.cos(a) * r; y = CENTER + Math.sin(a) * r;
    } else {
      x = lo + r1 * (hi - lo); y = lo + r2 * (hi - lo);
    }
    if (x < lo || y < lo || x > hi || y > hi) continue;
    const rc = centerDist(x, y);
    if (rc < dead) continue; // the Dead Zone stays barren
    if (zone === 'map') {
      if (rc < bandLo || rc > bandHi) continue;
      const hx = x - home.x, hy = y - home.y;
      if (hx * hx + hy * hy < homeR * homeR) continue; // the open trench leaves the home ring alone
    }
    if (avoid) { const ax = avoid.x - x, ay = avoid.y - y; if (ax * ax + ay * ay < avoidD * avoidD) continue; } // never back on the spot just cleared
    let ok = true;
    for (let k = 0; k < n; k++) { const dx = X[k] - x, dy = Y[k] - y, g = G[k]; if (g > 0 && dx * dx + dy * dy < g * g) { ok = false; break; } }
    if (!ok) continue;
    if (zone === 'map') return { x, y };
    // Round the dome the tightest fit wins: the smallest clearance to anything.
    let room = Infinity;
    for (let k = 0; k < n; k++) room = Math.min(room, Math.sqrt((X[k] - x) ** 2 + (Y[k] - y) ** 2) - G[k]);
    if (-room > bestRoom) { bestRoom = -room; best = { x, y }; }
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
      const pool = allowed(s, role, zone === 'home' ? ROLE_DEFS[role] : RING_DEFS[ring][role]);
      const small = pool.find((x) => x !== prev?.def) ?? pool[0];
      // Fallback (avoidK < SPACING): the smallest of the role, so it fits the gap the defeated one left.
      const kind = avoidK < SPACING ? DEF(zone === 'home' && role === 'boss' ? 'sentinel' : pool[0])
        : zone === 'home' && attempt >= 2 ? DEF(role === 'boss' ? 'sentinel' : small) : pickDef(s, id, role, zone, ring, prev?.def, attempt === 0 && at === ring ? slot : undefined);
      // Its level by the State Age and the ring it belongs to (the home ring: the dome's own ring).
      const lv = rollLevel(s, id, kind, ring, role), def = spawnDef({ def: kind.id, lv });
      const spot = place(s, id, def, zone, at, live, obs, plan[attempt], prev, avoidK);
      if (!spot) continue;
      pop.spawns.push({ id, def: def.id, lv, role, zone, x: spot.x, y: spot.y, bornAt: s.now, ...(zone === 'map' ? { ring } : {}) });
      return true;
    }
  }
  return false;
}

/**
 * Storm bosses per Abyssal Pressure Storm: [kind, how many near the Home Dome, how many in the open trench, its ring].
 * They exist only while the storm is overhead: seeded when it starts, back 15-30 seconds after a defeat while it
 * lasts, and gone the moment it ends.
 */
export const STORM_MIX: [def: string, home: number, map: number, ring: Zone][] = [
  ['anemone', 1, 2, 'outer'], ['maw', 1, 2, 'outer'], ['void', 1, 2, 'mid'], ['carrion', 1, 1, 'mid'], ['synapse', 0, 1, 'core'],
];
export const STORM_BOSS_COUNT = STORM_MIX.reduce((n, [, h, m]) => n + h + m, 0);
function spawnStorm(s: GameState, pop: MonsterPop, storm: number, defId: string, zone: 'home' | 'map', ring: Zone, avoid?: { x: number; y: number }): boolean {
  const kind = DEF(defId), obs = obstacles(s), live = pop.spawns.filter(alive), homeRing = zoneAt(...xy(tilePos(homeTile(s.world))));
  // A storm boss surfaces at its own level, held inside what the State Age allows in its ring.
  const [lo, hi] = levelRange(s.now, kind, zone === 'home' ? homeRing : ring, kind.rally ? 'boss' : 'elite');
  const lv = Math.max(lo, Math.min(hi, kind.level)), def = spawnDef({ def: defId, lv });
  // Near the dome first where asked (and where there is room), then the open trench, ring by ring.
  const plan: ['home' | 'map', Zone][] = [...(zone === 'home' && homeRingFits(s) ? [['home', homeRing] as ['home', Zone]] : []), ['map', zone === 'home' ? homeRing : ring], ...RING_NEXT[ring].map((r) => ['map', r] as ['map', Zone]), ['map', 'outer']];
  // The trench is already full at normal spacing, so storm bosses may surface closer to other monsters: down to one
  // sprite width centre to centre (pictures still never overlap).
  for (const tight of [1, 0.7, 0.5, 0.4]) for (const [z, r] of plan) {
    const id = `sp${pop.seq++}`, spot = place(s, id, def, z, r, live, obs, tight < 1 ? 0.5 : 0.62, avoid, SPACING, tight);
    if (spot) { pop.spawns.push({ id, def: defId, lv, role: def.rally ? 'boss' : 'elite', zone, x: spot.x, y: spot.y, bornAt: s.now, ring, storm }); return true; }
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
  const st = stormInfo(s), stormy = (sp: MonsterSpawn) => sp.storm !== undefined;
  if (st.phase === 'active' && pop.stormFor !== st.id) {
    pop.stormFor = st.id;
    // Only the storm bosses the State Age has brought up from the deep.
    const may = stageFor(s.now).storm;
    for (const [def, home, map, ring] of STORM_MIX) { if (!may.includes(def)) continue; for (let i = 0; i < home; i++) spawnStorm(s, pop, st.id, def, 'home', ring); for (let i = 0; i < map; i++) spawnStorm(s, pop, st.id, def, 'map', ring); }
  }
  // The storm has passed: its bosses are gone at once (a fleet already sailing at one still finds it).
  for (const sp of pop.spawns) if (stormy(sp) && alive(sp) && (st.phase !== 'active' || sp.storm !== st.id)) { sp.diedAt = s.now; sp.expired = true; sp.replaced = true; }
  const respawn = (sp: MonsterSpawn) => {
    // A replacement that found no room waits a little before searching again: the search is the costliest thing the
    // game server does, and retrying it on every request kept the server's processor busy enough to drop players.
    if ((sp.retryAt ?? 0) > s.now) return;
    if (stormy(sp)) {
      // A beaten storm boss resurfaces elsewhere while its storm lasts, and not at all once it is over.
      if (st.phase !== 'active' || sp.storm !== st.id || spawnStorm(s, pop, st.id, sp.def, sp.zone, sp.ring ?? 'outer', sp)) sp.replaced = true;
      else sp.retryAt = s.now + RETRY_MS;
      return;
    }
    const late = s.now >= (sp.diedAt ?? 0) + RESPAWN_MAX_MS;
    const ring = sp.ring ?? zoneAt(sp.x, sp.y);
    if (spawnOne(s, pop, sp.role, sp.zone, ring, undefined, sp) || (late && [1, 0.5, 0.25].some((k) => spawnOne(s, pop, sp.role, sp.zone, ring, undefined, sp, k)))) sp.replaced = true;
    else sp.retryAt = s.now + RETRY_MS;
  };
  // Roaming off: a monster past its lifetime that no fleet is heading for leaves, and its replacement is due as usual.
  for (const sp of pop.spawns) {
    if (!alive(sp) || stormy(sp) || s.now < sp.bornAt + lifetime(s, sp)) continue;
    if (s.marches.some((m) => m.spawn === sp.id && m.returnAt > s.now)) continue;
    sp.diedAt = s.now; sp.expired = true; sp.respawnAt = s.now + respawnDelay(s, sp);
  }
  for (const sp of pop.spawns.filter(due)) if ((sp.respawnAt ?? 0) <= s.now) respawn(sp);
  // Immediate backfill: the home ring never drops below HOME_MIN, the trench never below 80% of capacity.
  const pending = () => pop.spawns.filter(due).sort((a, b) => (a.respawnAt ?? 0) - (b.respawnAt ?? 0));
  for (const sp of pending()) if (sp.zone === 'home' && pop.spawns.filter((x) => alive(x) && !stormy(x) && x.zone === 'home').length < HOME_MIN) respawn(sp);
  for (const sp of pending()) if (pop.spawns.filter((x) => alive(x) && !stormy(x)).length < MAP_FLOOR) respawn(sp);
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
