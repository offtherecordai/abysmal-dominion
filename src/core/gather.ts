/**
 * Strata Pockets on the Trench Map (saves and code call them nodes): Kelp Strata Pockets (Kelp Rations), Gas Strata
 * Pockets (Hydrothermal Gas), Ore Strata Pockets (Abyssal Ore, plus Abyssal Alloy from deep pockets) and Alloy Strata
 * Pockets (Abyssal Alloy). A submarine squad sails out, dredges until its cargo holds are full (Divers carry the
 * most), and sails home with the haul. A drained pocket refills.
 *
 * One occupant per pocket. Besides your own squads, captains of rival Covenants (and of your own Covenant) anchor on
 * pockets for a while: a deterministic schedule per pocket and two-hour window (`occupantAt`), the same on the
 * client and the game server. A Covenant ally's pocket is closed to you. A rival's pocket can be contested: the
 * arriving squad fights the anchored one (core/tick.ts resolveContest), and a rival who reaches a pocket you are
 * dredging fights you for it. The loser retreats home; the winner keeps (or takes over) the pocket.
 */
import { standing } from './accord';
import { OVERDRIVE, SURGE_NODE, SURGE_NODE_NAME, isSurgeNode, overdriveOn, scoreSurge } from './storm';
import type { ResourceId } from '../data/resources';
import type { Grant } from '../monetization/catalog';
import { HOUR, log, type GameState, type March } from './state';
import { type Squad } from '../data/troops';
import { marchCapacity } from './actions'; // called at run time only (actions imports this module too)
import { troopTier } from './economy';
import { armyPower } from './combat';
import { award } from './progress'; // called at run time only
import { homeTile, tileById, travelTo } from './world';
import { MAP_SCALE, R_DEAD, TILE_WIDTH, centerDist, fromCoord, hash01, intelPos, nodePos, seededStream, tilePos, toCoord, worldSize, zoneAt, type Zone } from './mapgeo';
import { abyssAt } from './seabed';
import { liveMonsters, monsterWidth, spawnDef } from './spawns';

export { newGather, type GatherState, type NodeKind, type ResourceNode } from './fresh';
import { newGather, type NodeKind, type ResourceNode } from './fresh';

export const NODE_RES: Record<NodeKind, ResourceId> = { kelp: 'rations', gas: 'ventgas', ore: 'obsidian', alloy: 'orichalcum', isotope: 'isotope' };
export const NODE_NAME: Record<NodeKind, string> = { kelp: 'Kelp Strata Pocket', gas: 'Gas Strata Pocket', ore: 'Ore Strata Pocket', alloy: 'Alloy Strata Pocket', isotope: 'Isotope Strata Pocket' };
export const NODE_RESPAWN_MS = 2 * HOUR;
/** Units dredged per second at a pocket of this level, before bonuses. Alloy is dense and slow to lift; Isotope slower still. */
export const gatherRate = (level: number, kind?: NodeKind) => (4 + 2 * level) * (kind === 'alloy' ? 0.25 : kind === 'isotope' ? 0.15 : 1);
export const nodeMax = (kind: NodeKind, level: number) => Math.round((kind === 'isotope' ? 700 : kind === 'alloy' ? 1200 : kind === 'ore' ? 7000 : 8000) * level * (1 + 0.15 * (level - 1)));
/** Deep Ore Veins (Lv 4+) also yield Abyssal Alloy: 8% of the ore hauled. */
export const ALLOY_SHARE = 0.08;

const NODES_VERSION = 7; // 3: Alloy; 4: Isotope; 5: a dense scatter; 6: seeded per chunk; 7: an even lattice, 6-10 on every screen
/**
 * Pocket levels by depth ring, as [level, share in percent]: starter pockets on the Outer Shelf (Lv 1–3, the most of
 * them), richer ones in the Mid-Trench (Lv 3–6) and the richest in the Abysmal Core (Lv 6–8).
 */
export const RING_NODE_ODDS: Record<Zone, [number, number][]> = {
  outer: [[1, 40], [2, 35], [3, 25]],
  mid: [[3, 25], [4, 30], [5, 25], [6, 20]],
  core: [[6, 40], [7, 35], [8, 25]],
};
/** Lowest and highest pocket level of each ring. */
export const RING_NODE_LEVEL = Object.fromEntries((Object.keys(RING_NODE_ODDS) as Zone[]).map((z) => [z, [RING_NODE_ODDS[z][0][0], RING_NODE_ODDS[z][RING_NODE_ODDS[z].length - 1][0]]])) as Record<Zone, [number, number]>;
/**
 * Pockets sit on an even lattice, one per POCKET_CELL × POCKET_CELL square of seabed (jittered inside it, from that
 * square's own seed, so the layout is the same on the client and the game server and never lines up in rows). A phone
 * at the default zoom shows about 570 × 1040 world units: some eight squares, so 6 to 10 pockets wherever it looks.
 * A few squares in the deep rings stay empty (POCKET_SKIP): their pockets are fewer but richer.
 */
export const POCKET_CELL = 265;
export const POCKET_SKIP: Record<Zone, number> = { outer: 0, mid: 0.06, core: 0.12 };
/** Spatial buckets for the spacing check (the Trench Map's own 20 × 20 culling chunks). */
export const POCKET_CHUNK = 200;
/** The closest two Strata Pockets may sit, centre to centre, in world units (a formation is 78 to 106 wide). */
export const NODE_GAP = 125;
/**
 * Starter pockets round your Home Dome, all within this reach: a Lv 1 pocket of every kind and a Lv 2 Kelp Strata Pocket.
 * The rest of the water by the dome stays open for allied domes, raiders, the home monsters and Covenant structures.
 */
export const HOME_POCKETS = 6, HOME_POCKET_REACH = 760 * MAP_SCALE;
const KINDS: NodeKind[] = ['kelp', 'gas', 'ore', 'alloy', 'isotope'];

/** A pocket's level, rolled from its ring's odds. */
function rollLevel(zone: Zone, r: number): number {
  let acc = 0;
  for (const [level, share] of RING_NODE_ODDS[zone]) { acc += share / 100; if (r < acc) return level; }
  return RING_NODE_LEVEL[zone][1];
}

/** Does a pocket's formation at (x, y) hang over the abyss drop-off? */
function pocketOverAbyss(x: number, y: number): boolean {
  const c = toCoord(x, y);
  for (const dy of [-3, 0, 2]) for (const dx of [-5, 0, 5]) if (abyssAt(c.X + dx, c.Y + dy)) return true;
  return false;
}

/**
 * Strata Pockets over the whole seabed, stable per world: 6 to 10 on every screen of the Trench Map. Six starter
 * pockets ring your Home Dome; then every square of an even lattice takes one (a few deep squares stay empty: fewer but richer in
 * the deep rings). Every pocket keeps `NODE_GAP` from the next one and stays clear of the Dead Zone, the abyss
 * drop-off, domes, vents, ruins, Covenant structures, monsters and sonar contacts.
 */
export function ensureNodes(s: GameState) {
  s.gather ??= newGather();
  if (s.gather.nodes.length && s.gather.v === NODES_VERSION) return;
  // An older layout is laid out afresh at once. A pocket a squad is still out on (sailing to it, anchored, or on its
  // way home) stays as it is, among the new ones, until that squad is home (then the next layout check drops it).
  const out = new Set(s.marches.filter((m) => m.returnAt > s.now).map((m) => m.gather?.nodeId ?? (m.target.type === 'node' ? m.target.id : '')));
  // The new layout is in, with older pockets still carried for squads out on them: drop each as its squad comes home.
  if (s.gather.v === -NODES_VERSION) {
    const fresh = (n: ResourceNode) => n.id.startsWith(`p${NODES_VERSION}_`);
    s.gather.nodes = s.gather.nodes.filter((n) => fresh(n) || out.has(n.id));
    if (s.gather.nodes.every(fresh)) s.gather.v = NODES_VERSION;
    return;
  }
  const busy = s.gather.nodes.filter((n) => out.has(n.id));
  const home = tilePos(homeTile(s.world)), size = worldSize(s.world), edge = 120;
  // Everything a pocket keeps clear of, with the gap each one needs (centre to centre).
  const keep: { x: number; y: number; r: number }[] = [];
  for (const t of s.world.cells) { const w = TILE_WIDTH[t.kind]; if (w) keep.push({ ...tilePos(t), r: w / 2 + (t.kind === 'home' || t.kind === 'rival' ? 100 : 75) }); }
  for (const d of s.warden?.domes ?? []) keep.push({ ...fromCoord(d.X, d.Y), r: 170 });
  for (const st of s.territory?.structures ?? []) keep.push({ ...fromCoord(st.X, st.Y), r: 150 });
  // Monsters already on the map (an older layout being replaced): only their sprites are kept clear; they roam off in time.
  for (const m of liveMonsters(s)) keep.push({ x: m.x, y: m.y, r: monsterWidth(spawnDef(m)) / 2 + 50 });
  for (const c of s.intel?.contacts ?? []) { const p = intelPos(s.world, c); if (p) keep.push({ ...p, r: 110 }); }
  for (const n of busy) { const p = nodePos(s.world, n); if (p) keep.push({ ...p, r: NODE_GAP }); }

  // Placed pockets, bucketed by chunk so the spacing check looks only at the neighbours.
  const spots: { x: number; y: number; zone: Zone; starter: number }[] = [];
  const buckets = new Map<number, number[]>(), bucket = (x: number, y: number) => Math.floor(x / POCKET_CHUNK) * 1000 + Math.floor(y / POCKET_CHUNK);
  const room = (x: number, y: number) => {
    let d = Infinity;
    const cx = Math.floor(x / POCKET_CHUNK), cy = Math.floor(y / POCKET_CHUNK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of buckets.get((cx + i) * 1000 + cy + j) ?? []) d = Math.min(d, Math.hypot(spots[k].x - x, spots[k].y - y));
    return d;
  };
  const fits = (x: number, y: number, zone?: Zone) => {
    if (x < edge || y < edge || x > size - edge || y > size - edge) return false;
    if (centerDist(x, y) < R_DEAD + 70 * MAP_SCALE || (zone && zoneAt(x, y) !== zone) || pocketOverAbyss(x, y)) return false;
    for (const o of keep) if (Math.abs(o.x - x) < o.r && Math.abs(o.y - y) < o.r && Math.hypot(o.x - x, o.y - y) < o.r) return false;
    return room(x, y) >= NODE_GAP + 1; // +1: positions are stored rounded
  };
  // Stored rounded: its ring (and so its level) goes by where it is stored.
  const add = (x0: number, y0: number, starter = 0) => { const x = Math.round(x0), y = Math.round(y0), k = spots.length; spots.push({ x, y, zone: zoneAt(x, y), starter }); const b = bucket(x, y); (buckets.get(b) ?? buckets.set(b, []).get(b)!).push(k); };

  // Starters first, so they get the room beside the dome (a dome that has moved off the Outer Shelf gets none): each
  // takes the roomiest of a handful of valid spots, so they spread round the dome.
  if (zoneAt(home.x, home.y) === 'outer') {
    const rnd = seededStream(`pockets:${s.rngSeed}:${NODES_VERSION}:home`), lo = 230 * MAP_SCALE, hi = HOME_POCKET_REACH;
    for (let n = 0; n < HOME_POCKETS; n++) {
      let best: { x: number; y: number } | null = null, bestRoom = -1;
      for (let tries = 0, found = 0; tries < 900 && found < 5; tries++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(lo * lo + rnd() * (hi * hi - lo * lo)), x = home.x + Math.cos(a) * r, y = home.y + Math.sin(a) * r;
        if (!fits(x, y, 'outer')) continue;
        found++;
        const rm = room(x, y);
        if (rm > bestRoom) { bestRoom = rm; best = { x, y }; }
      }
      if (best) add(best.x, best.y, n + 1);
    }
  }
  // Then every lattice square, in a fixed order, from its own seed: one pocket near its middle (later tries may
  // wander further, round a dome or the abyss edge). The kinds follow a fixed pattern across the lattice, so every
  // five neighbouring squares hold all five kinds.
  const cellKind = new Map<number, NodeKind>();
  const cells0 = Math.floor(size / POCKET_CELL), off = (size - cells0 * POCKET_CELL) / 2;
  for (let j = 0; j < cells0; j++) for (let i = 0; i < cells0; i++) {
    const x0 = off + i * POCKET_CELL, y0 = off + j * POCKET_CELL, ring = zoneAt(x0 + POCKET_CELL / 2, y0 + POCKET_CELL / 2);
    const rnd = seededStream(`pockets:${s.rngSeed}:${NODES_VERSION}:${i}:${j}`);
    if (rnd() < POCKET_SKIP[ring]) continue;
    for (let tries = 0; tries < 10; tries++) {
      const spread = tries < 4 ? 0.6 : 0.95; // the middle of the square first, so neighbours keep apart
      const x = x0 + POCKET_CELL * (0.5 + (rnd() - 0.5) * spread), y = y0 + POCKET_CELL * (0.5 + (rnd() - 0.5) * spread);
      if (fits(x, y)) { cellKind.set(spots.length, KINDS[(i + 2 * j) % KINDS.length]); add(x, y); break; }
    }
  }

  // Kinds and levels: the starters are a Lv 1 pocket of every kind and a Lv 2 Kelp; every other pocket rolls its
  // ring's odds and a kind from its own seed.
  const cells = s.world.cells.map((t) => ({ id: t.id, ...tilePos(t) }));
  const nodes: ResourceNode[] = spots.map((at, k) => {
    const h = (tag: string) => hash01(`pocket:${s.rngSeed}:${Math.round(at.x)}:${Math.round(at.y)}:${tag}`, NODES_VERSION);
    const kind = at.starter ? KINDS[(at.starter - 1) % KINDS.length] : cellKind.get(k) ?? KINDS[Math.floor(h('kind') * KINDS.length)];
    const level = at.starter ? (at.starter <= KINDS.length ? 1 : 2) : rollLevel(at.zone, h('lv'));
    const cell = cells.reduce((a, b) => (Math.hypot(b.x - at.x, b.y - at.y) < Math.hypot(a.x - at.x, a.y - at.y) ? b : a));
    const max = nodeMax(kind, level);
    return { id: `p${NODES_VERSION}_${k}`, kind, level, tileId: cell.id, amount: max, max, respawnAt: 0, at: { x: Math.round(at.x), y: Math.round(at.y) } };
  });
  s.gather = { nodes: [...nodes, ...busy], v: busy.length ? -NODES_VERSION : NODES_VERSION, cleared: s.gather.cleared };
}

export const nodeById = (s: GameState, id: string) => s.gather?.nodes.find((n) => n.id === id);
export const nodeTile = (s: GameState, n: ResourceNode) => tileById(s.world, n.tileId);
/** Sailing time, in seconds, from your Home Dome to a pocket (before fleet speed bonuses). */
export const nodeTravel = (s: GameState, n: ResourceNode) => { const p = nodePos(s.world, n); return p ? travelTo(s.world, p) : 0; };
/** Your squad bound for or anchored on a pocket, if any (one per pocket): not one already sailing home. */
export const nodeMarch = (s: GameState, n: ResourceNode) => s.marches.find((m) => m.gather?.nodeId === n.id && s.now < (m.holdUntil ?? m.arriveAt) && m.returnAt > s.now);
/** Your squad anchored on the pocket right now (dredging), if any. */
export const nodeAnchor = (s: GameState, n: ResourceNode, at = s.now) => s.marches.find((m) => m.gather?.nodeId === n.id && m.arriveAt <= at && at < (m.holdUntil ?? 0));

// ---------------- Other captains on the pockets ----------------
/** Occupant windows: each pocket rolls once per window whether a captain anchors there, when, and for how long. */
export const OCCUPY_SLOT = 2 * HOUR;
/**
 * The share of pockets a captain anchors on in each window: sized so about the same number of pockets are held as
 * when the map had 65 (some 25 across the trench), however many the map now has.
 */
const OCCUPY_CHANCE = 0.06;
const CAPTAIN_FIRST = ['Vesna', 'Harrow', 'Ilse', 'Corvin', 'Maren', 'Dagny', 'Oskar', 'Thessaly', 'Bram', 'Quill', 'Selka', 'Ruan', 'Ysolde', 'Kade'];
const CAPTAIN_LAST = ['Saltmarsh', 'Ironkeel', 'Deepcoil', 'Holloway', 'Brack', 'Varn', 'Nettle', 'Grieve', 'Ostrander', 'Pike', 'Mournwater', 'Coldry'];
export interface PocketOccupant {
  /** Window number (unique per pocket). */ slot: number;
  side: 'rival' | 'ally'; tag: string; name: string;
  squad: Squad; tier: number; power: number;
  /** Anchored from `from` until `until` (unless driven off earlier). */ from: number; until: number;
  /** Units it lifts per second. */ rate: number;
}
/** A seed fixed for the life of the save (the RNG state moves with every battle, so it cannot key a schedule). */
const pocketSeed = (s: GameState) => (s.createdAt ?? 0) % 65521;
/** The squad another captain brings: pegged to your own fleet capacity, so a contest stays a real decision. */
function captainSquad(s: GameState, n: ResourceNode, k: number): { squad: Squad; tier: number } {
  const cap = marchCapacity(s);
  const size = Math.max(20, Math.round(cap * (0.4 + hash01(`${n.id}:${k}:sz`, pocketSeed(s)) * 0.65) * (0.85 + n.level * 0.05)));
  const split = hash01(`${n.id}:${k}:mix`, pocketSeed(s));
  const squad: Squad = { ironclad: Math.round(size * (0.25 + split * 0.2)), rifleman: Math.round(size * 0.35), sapper: 0, rally: 0 };
  squad.sapper = Math.max(0, size - squad.ironclad - squad.rifleman);
  return { squad, tier: Math.max(1, Math.min(troopTier(s).tier, 1 + Math.floor(n.level / 3))) };
}
/** The captain scheduled on pocket `n` in window `k`, whether or not they are there at a given moment. */
export function occupantInSlot(s: GameState, n: ResourceNode, k: number): PocketOccupant | null {
  const seed = pocketSeed(s), h = (x: string) => hash01(`${n.id}:${k}:${x}`, seed);
  if (h('on') >= OCCUPY_CHANCE) return null;
  const from = k * OCCUPY_SLOT + Math.floor(h('at') * OCCUPY_SLOT * 0.55), until = from + Math.floor(OCCUPY_SLOT * (0.3 + h('len') * 0.4));
  const ally = !!s.covenant?.id && h('side') < 0.3;
  const fi = Math.floor(h('f') * CAPTAIN_FIRST.length), li = Math.floor(h('l') * CAPTAIN_LAST.length);
  const pacts = s.world.pacts;
  const tag = ally ? s.covenant!.tag || s.world.playerPact.tag : pacts.length ? pacts[Math.floor(h('p') * pacts.length)].tag : 'DRK';
  const { squad, tier } = captainSquad(s, n, k);
  // A captain of a Covenant you hold an Allied Accord with shares the pocket like your own Covenant's (no contest).
  const friendly = ally || standing(s, tag) === 'allied';
  return { slot: k, side: friendly ? 'ally' : 'rival', tag, name: `${CAPTAIN_FIRST[fi]} ${CAPTAIN_LAST[li]}`, squad, tier,
    power: Math.round(armyPower(squad, { tier, attackPct: 0, defensePct: 0, hpPct: 0 })), from, until, rate: gatherRate(n.level, n.kind) * (0.8 + h('r') * 0.5) };
}
/**
 * The captain anchored on the pocket at time `at`: none while the pocket is drained, once their window was cleared
 * (driven off, or the contest already fought), or while your own squad holds it (they would be contesting you).
 */
export function occupantAt(s: GameState, n: ResourceNode, at = s.now, ignoreYou = false, ignoreCleared = false): PocketOccupant | null {
  if (n.amount <= 0 && n.respawnAt) return null;
  const k = Math.floor(at / OCCUPY_SLOT);
  for (const slot of [k, k - 1]) {
    const o = occupantInSlot(s, n, slot);
    if (!o || at < o.from || at >= o.until) continue;
    if (!ignoreCleared && (s.gather.cleared?.[n.id] ?? -1) >= slot) return null;
    if (!ignoreYou && nodeAnchor(s, n, at)) return null;
    return o;
  }
  return null;
}
/** What an anchored captain has lifted by `at` (shown on their nameplate; it sails home with them). */
export const occupantCargo = (n: ResourceNode, o: PocketOccupant, at: number) => Math.max(0, Math.min(n.amount, Math.floor(((Math.min(at, o.until) - o.from) / 1000) * o.rate)));
/** Rival captains due to reach pocket `n` while your squad `m` is anchored on it, between `from` and `to`. */
export function challengersDuring(s: GameState, n: ResourceNode, m: March, from: number, to: number): PocketOccupant[] {
  const start = Math.max(from, m.arriveAt), end = Math.min(to, m.holdUntil ?? 0);
  if (end < start) return [];
  const out: PocketOccupant[] = [];
  for (let k = Math.floor(start / OCCUPY_SLOT) - 1; k <= Math.floor(end / OCCUPY_SLOT); k++) {
    const o = occupantInSlot(s, n, k);
    // A captain already anchored when your squad arrived is fought on arrival instead (you are the challenger).
    if (!o || o.side !== 'rival' || o.from <= m.arriveAt || o.from < start || o.from > end) continue;
    if ((s.gather.cleared?.[n.id] ?? -1) >= k) continue;
    out.push(o);
  }
  return out;
}
/** Mark a pocket's occupant window as settled: that captain is gone, or has had their contest. */
export function clearSlot(s: GameState, n: ResourceNode, slot: number) {
  (s.gather.cleared ??= {})[n.id] = Math.max(s.gather.cleared[n.id] ?? -1, slot);
}
/**
 * A dredging squad is cut short at `at` (recalled, or beaten off in a contest): it leaves with the share of its
 * cargo already lifted, and the rest stays in the pocket. Returns what it keeps.
 */
export function cutDredge(s: GameState, m: March, at: number): number {
  const g = m.gather; if (!g || m.holdUntil === undefined) return 0;
  const hold = m.holdUntil, share = Math.min(1, Math.max(0, (at - m.arriveAt) / Math.max(1, hold - m.arriveAt)));
  const keep = Math.floor(g.amount * share), n = nodeById(s, g.nodeId);
  if (n) { n.amount = Math.min(n.max, n.amount + (g.amount - keep)); if (n.amount > 0) n.respawnAt = 0; }
  g.amount = keep;
  m.loot = m.loot?.map((l) => (l.type === 'resources' ? { ...l, bag: Object.fromEntries(Object.entries(l.bag).map(([k, v]) => [k, Math.floor((v ?? 0) * share)])) } : l));
  const travel = m.returnAt - hold;
  m.holdUntil = at; m.returnAt = at + travel;
  return keep;
}

/** Regrow drained nodes. Called from advance(). */
export function refreshGather(s: GameState) {
  ensureNodes(s);
  for (const n of s.gather.nodes) if (n.amount <= 0 && n.respawnAt && s.now >= n.respawnAt) { n.amount = n.max; n.respawnAt = 0; }
}

/** The fleet reached its node: take the haul off the node now (it is reserved for this fleet). */
export function settleGather(s: GameState, m: March) {
  const n = m.gather && nodeById(s, m.gather.nodeId);
  if (!m.gather || !n) return;
  const amount = Math.min(m.gather.amount, n.amount);
  n.amount -= amount;
  if (n.amount <= 0) { n.amount = 0; n.respawnAt = s.now + NODE_RESPAWN_MS; }
  // Storm and Overdrive bonuses come on top of what the node gives up (the node only loses the base haul).
  const surge = isSurgeNode(s, n), bonusPct = (surge ? SURGE_NODE.yieldPct : 0) + (overdriveOn(s) ? OVERDRIVE.yieldPct : 0);
  if (surge) scoreSurge(s);
  const hauled = Math.round(amount * (1 + bonusPct / 100));
  m.gather.amount = hauled;
  const bag: Partial<Record<ResourceId, number>> = { [m.gather.res]: hauled };
  if (n.kind === 'ore' && n.level >= 4) bag.orichalcum = Math.round(amount * ALLOY_SHARE);
  m.loot = [{ type: 'resources', bag } as Grant];
  // Deep Dredge Rush (and the calendar events' hook): a pocket reached, and its haul.
  award(s, 'dredge', 1); award(s, 'haul', hauled);
  log(s, `Squad anchored on the ${surge ? SURGE_NODE_NAME[n.kind as 'gas' | 'kelp'] : NODE_NAME[n.kind]} (Lv ${n.level}): dredging${bonusPct ? ` (+${bonusPct}% yield)` : ''}.`);
}
