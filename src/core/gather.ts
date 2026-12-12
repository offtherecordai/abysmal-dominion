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
import { homeTile, tileById, travelTo } from './world';
import { CENTER, MAP_SCALE, R_CORE, R_DEAD, R_MID, TILE_WIDTH, centerDist, fromCoord, hash01, intelPos, nodePos, seededStream, tilePos, toCoord, worldSize, zoneAt, type Zone } from './mapgeo';
import { abyssAt } from './seabed';
import { liveMonsters, monsterWidth } from './spawns';
import { SEA_MONSTERS } from '../data/content';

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

const NODES_VERSION = 5; // 3: Alloy Strata Pockets join the layout; 4: Isotope Strata Pockets; 5: a dense scatter across every sector
/** How many Strata Pockets each depth ring holds: 65 in all, thirteen of every kind. */
export const RING_NODE_COUNT: Record<Zone, number> = { outer: 37, mid: 15, core: 13 };
/**
 * Pocket levels by depth ring, as [level, share in percent]: starter pockets on the Outer Shelf, richer ones the deeper
 * in, and a mix of levels in every ring.
 */
export const RING_NODE_ODDS: Record<Zone, [number, number][]> = {
  outer: [[1, 40], [2, 35], [3, 25]],
  mid: [[2, 20], [3, 35], [4, 35], [5, 10]],
  core: [[3, 15], [4, 35], [5, 50]],
};
/** Lowest and highest pocket level of each ring. */
export const RING_NODE_LEVEL = Object.fromEntries((Object.keys(RING_NODE_ODDS) as Zone[]).map((z) => [z, [RING_NODE_ODDS[z][0][0], RING_NODE_ODDS[z][RING_NODE_ODDS[z].length - 1][0]]])) as Record<Zone, [number, number]>;
/** The closest two Strata Pockets may sit, centre to centre, in world units (a formation is 78 to 94 wide). */
export const NODE_GAP = 150;
/**
 * Starter pockets round your Home Dome, all within this reach: a Lv 1 pocket of every kind and a Lv 2 Kelp Strata Pocket.
 * The rest of the water by the dome stays open for allied domes, raiders, the home monsters and Covenant structures.
 */
export const HOME_POCKETS = 6, HOME_POCKET_REACH = 760 * MAP_SCALE;
const KINDS: NodeKind[] = ['kelp', 'gas', 'ore', 'alloy', 'isotope'];

/** How many pockets of each level a ring of `count` pockets holds, by its odds (every listed level gets at least one). */
function levelDeck(zone: Zone, count: number): number[] {
  const odds = RING_NODE_ODDS[zone], out: number[] = [];
  odds.forEach(([level, share]) => { for (let k = Math.max(1, Math.round((count * share) / 100)); k > 0; k--) out.push(level); });
  // Rounding can leave the deck one over or one short: trim or pad at the ring's most common level.
  const common = [...odds].sort((x, y) => y[1] - x[1])[0][0];
  while (out.length > count) out.splice(out.lastIndexOf(common), 1);
  while (out.length < count) out.push(common);
  return out;
}

/** Does a pocket's formation at (x, y) hang over the abyss drop-off? */
function pocketOverAbyss(x: number, y: number): boolean {
  const c = toCoord(x, y);
  for (const dy of [-3, 0, 2]) for (const dx of [-5, 0, 5]) if (abyssAt(c.X + dx, c.Y + dy)) return true;
  return false;
}

/**
 * Sixty-five Strata Pockets scattered over the whole seabed, stable per world. Six starter pockets ring your Home
 * Dome; the rest fill the Outer Shelf, the Mid-Trench and the Abysmal Core to each ring's count. Every pocket keeps
 * `NODE_GAP` from the next one and stays clear of the Dead Zone, the abyss drop-off, domes, vents, ruins, Covenant
 * structures, monsters and sonar contacts. Each new pocket takes the roomiest of a handful of valid spots, so the
 * scatter covers every sector without lining up in rows.
 */
export function ensureNodes(s: GameState) {
  s.gather ??= newGather();
  if (s.gather.nodes.length && s.gather.v === NODES_VERSION) return;
  // An older layout is laid out afresh once no squad is out on a pocket (sailing to it, anchored, or on its way home).
  if (s.gather.nodes.length && s.marches.some((m) => (m.gather || m.target.type === 'node') && m.returnAt > s.now)) return;
  const home = tilePos(homeTile(s.world)), size = worldSize(s.world), edge = 120;
  const rnd = seededStream(`pockets:${s.rngSeed}:${NODES_VERSION}`);
  // Everything a pocket keeps clear of, with the gap each one needs (centre to centre).
  const keep: { x: number; y: number; r: number }[] = [];
  for (const t of s.world.cells) { const w = TILE_WIDTH[t.kind]; if (w) keep.push({ ...tilePos(t), r: w / 2 + (t.kind === 'home' || t.kind === 'rival' ? 100 : 75) }); }
  for (const d of s.warden?.domes ?? []) keep.push({ ...fromCoord(d.X, d.Y), r: 170 });
  for (const st of s.territory?.structures ?? []) keep.push({ ...fromCoord(st.X, st.Y), r: 150 });
  // Monsters already on the map (an older layout being replaced): only their sprites are kept clear; they roam off in time.
  for (const m of liveMonsters(s)) { const d = SEA_MONSTERS.find((x) => x.id === m.def); keep.push({ x: m.x, y: m.y, r: (d ? monsterWidth(d) : 120) / 2 + 50 }); }
  for (const c of s.intel?.contacts ?? []) { const p = intelPos(s.world, c); if (p) keep.push({ ...p, r: 110 }); }

  const spots: { x: number; y: number }[] = [];
  const room = (x: number, y: number) => { let d = Infinity; for (const o of spots) d = Math.min(d, Math.hypot(o.x - x, o.y - y)); return d; };
  const fits = (x: number, y: number, zone: Zone) => {
    if (x < edge || y < edge || x > size - edge || y > size - edge) return false;
    if (centerDist(x, y) < R_DEAD + 70 * MAP_SCALE || zoneAt(x, y) !== zone || pocketOverAbyss(x, y)) return false;
    for (const o of keep) if (Math.hypot(o.x - x, o.y - y) < o.r) return false;
    return room(x, y) >= NODE_GAP;
  };
  /** Place up to `want` pockets in `zone`: each takes the roomiest of the first few valid spots `draw` offers. */
  const scatter = (zone: Zone, want: number, draw: () => { x: number; y: number }) => {
    let placed = 0;
    for (; placed < want; placed++) {
      let best: { x: number; y: number } | null = null, bestRoom = -1;
      for (let tries = 0, found = 0; tries < 900 && found < 5; tries++) {
        const p = draw();
        if (!fits(p.x, p.y, zone)) continue;
        found++;
        const r = room(p.x, p.y);
        if (r > bestRoom) { bestRoom = r; best = p; }
      }
      if (!best) break;
      spots.push(best);
    }
    return placed;
  };
  const ring = (cx: number, cy: number, lo: number, hi: number) => () => { const a = rnd() * Math.PI * 2, r = Math.sqrt(lo * lo + rnd() * (hi * hi - lo * lo)); return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }; };
  const anywhere = () => ({ x: edge + rnd() * (size - edge * 2), y: edge + rnd() * (size - edge * 2) });
  // The open-water scatter leaves the water beside the dome to the starters, so there is still room to build there.
  const clearOfHome = () => keep.push({ x: home.x, y: home.y, r: HOME_POCKET_REACH - 100 * MAP_SCALE });

  // Starters first, so they get the room beside the dome (a dome that has moved off the Outer Shelf gets none).
  const starters = zoneAt(home.x, home.y) === 'outer' ? scatter('outer', HOME_POCKETS, ring(home.x, home.y, 230 * MAP_SCALE, HOME_POCKET_REACH)) : 0;
  const plan: [Zone, number][] = [['outer', starters]];
  if (starters) clearOfHome();
  plan.push(['core', scatter('core', RING_NODE_COUNT.core, ring(CENTER, CENTER, R_DEAD + 70 * MAP_SCALE, R_CORE))]);
  plan.push(['mid', scatter('mid', RING_NODE_COUNT.mid, ring(CENTER, CENTER, R_CORE, R_MID))]);
  plan.push(['outer', scatter('outer', RING_NODE_COUNT.outer - starters, anywhere)]);

  // Levels: the starters are Lv 1 and Lv 2; every other pocket draws from its ring's deck, shuffled.
  const shuffled = (deck: number[]) => { for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } return deck; };
  const starterLevels = Array.from({ length: starters }, (_, k) => (k < KINDS.length ? 1 : 2));
  const outerDeck = levelDeck('outer', RING_NODE_COUNT.outer);
  for (const lv of starterLevels) { const at = outerDeck.indexOf(lv); if (at >= 0) outerDeck.splice(at, 1); }
  const decks: Record<Zone, number[]> = { outer: shuffled(outerDeck), mid: shuffled(levelDeck('mid', RING_NODE_COUNT.mid)), core: shuffled(levelDeck('core', RING_NODE_COUNT.core)) };
  const cells = s.world.cells.map((t) => ({ id: t.id, ...tilePos(t) }));
  const nodes: ResourceNode[] = [];
  let k = 0;
  plan.forEach(([zone, count], part) => {
    for (let n = 0; n < count; n++, k++) {
      const at = spots[k], kind = KINDS[k % KINDS.length];
      const level = part === 0 ? starterLevels[n] : decks[zone].pop() ?? RING_NODE_LEVEL[zone][0];
      const cell = cells.reduce((a, b) => (Math.hypot(b.x - at.x, b.y - at.y) < Math.hypot(a.x - at.x, a.y - at.y) ? b : a));
      const max = nodeMax(kind, level);
      nodes.push({ id: `node_${k}`, kind, level, tileId: cell.id, amount: max, max, respawnAt: 0, at: { x: Math.round(at.x), y: Math.round(at.y) } });
    }
  });
  s.gather = { nodes, v: NODES_VERSION };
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
const OCCUPY_CHANCE = 0.4;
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
  log(s, `Squad anchored on the ${surge ? SURGE_NODE_NAME[n.kind as 'gas' | 'kelp'] : NODE_NAME[n.kind]} (Lv ${n.level}): dredging${bonusPct ? ` (+${bonusPct}% yield)` : ''}.`);
}
