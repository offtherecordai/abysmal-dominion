/**
 * Strata Pockets on the Trench Map (saves and code call them nodes): Kelp Strata Pockets (Kelp Rations), Thermal Gas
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
import { homeTile, tileById, type Tile } from './world';
import { hash01, nodeSpot, tilePos, zoneAt, type Zone } from './mapgeo';

export { newGather, type GatherState, type NodeKind, type ResourceNode } from './fresh';
import { newGather, type NodeKind, type ResourceNode } from './fresh';

export const NODE_RES: Record<NodeKind, ResourceId> = { kelp: 'rations', gas: 'ventgas', ore: 'obsidian', alloy: 'orichalcum', isotope: 'isotope' };
export const NODE_NAME: Record<NodeKind, string> = { kelp: 'Kelp Strata Pocket', gas: 'Thermal Gas Pocket', ore: 'Ore Strata Pocket', alloy: 'Alloy Strata Pocket', isotope: 'Isotope Strata Pocket' };
export const NODE_RESPAWN_MS = 2 * HOUR;
/** Units dredged per second at a pocket of this level, before bonuses. Alloy is dense and slow to lift; Isotope slower still. */
export const gatherRate = (level: number, kind?: NodeKind) => (4 + 2 * level) * (kind === 'alloy' ? 0.25 : kind === 'isotope' ? 0.15 : 1);
export const nodeMax = (kind: NodeKind, level: number) => Math.round((kind === 'isotope' ? 700 : kind === 'alloy' ? 1200 : kind === 'ore' ? 7000 : 8000) * level * (1 + 0.15 * (level - 1)));
/** Deep Ore Veins (Lv 4+) also yield Abyssal Alloy: 8% of the ore hauled. */
export const ALLOY_SHARE = 0.08;

const NODES_VERSION = 4; // 3: Alloy Strata Pockets join the layout; 4: Isotope Strata Pockets
/** Node level by depth ring: starter nodes on the Outer Shelf, mid-level in the Mid-Trench, high-yield in the Abysmal Core. */
export const RING_NODE_LEVEL: Record<Zone, [number, number]> = { outer: [1, 2], mid: [3, 4], core: [5, 5] };

/**
 * Fifteen pockets (three of each kind) on open trench. Seven starter pockets sit on the Outer Shelf near your dome, five
 * mid-level pockets in the Mid-Trench, and three high-yield pockets in the Abysmal Core. Stable per world.
 */
export function ensureNodes(s: GameState) {
  s.gather ??= newGather();
  if (s.gather.nodes.length && s.gather.v === NODES_VERSION) return;
  // An older layout is re-seeded by ring once no fleet is out dredging.
  if (s.gather.nodes.length && s.marches.some((m) => m.gather && m.returnAt > s.now)) return;
  const h = tilePos(homeTile(s.world));
  const dist = (t: Tile) => Math.hypot(tilePos(t).x - h.x, tilePos(t).y - h.y);
  const pool = s.world.cells.filter((t) => t.kind === 'trench')
    .sort((a, b) => hash01(`n${a.id}`, s.rngSeed & 0xffff) - hash01(`n${b.id}`, s.rngSeed & 0xffff));
  // Outer Shelf: the seven nearest your dome, so every kind has an easy pocket close to home.
  const plan: [Zone, Tile[], number][] = [['outer', [...pool].sort((a, b) => dist(a) - dist(b)), 7], ['mid', pool, 5], ['core', pool, 3]];
  const kinds: NodeKind[] = ['kelp', 'gas', 'ore', 'alloy', 'isotope'];
  const nodes: ResourceNode[] = [], used = new Set<string>();
  for (const [zone, cells, want] of plan) {
    for (let k = 0; k < want; k++) {
      const i = nodes.length, id = `node_${i}`, kind = kinds[i % kinds.length];
      // The ring is read where the node itself sits (a little off its tile), so its level always matches the ring it shows in.
      const ringOf = (t: Tile) => { const p = nodeSpot(t, id); return zoneAt(p.x, p.y); };
      const t = cells.find((x) => !used.has(x.id) && ringOf(x) === zone) ?? pool.find((x) => !used.has(x.id));
      if (!t) break;
      used.add(t.id);
      const [lo, hi] = RING_NODE_LEVEL[ringOf(t)], level = lo + Math.floor(hash01(`lv${t.id}`, s.rngSeed & 0xffff) * (hi - lo + 1));
      const max = nodeMax(kind, level);
      nodes.push({ id, kind, level, tileId: t.id, amount: max, max, respawnAt: 0 });
    }
  }
  s.gather = { nodes, v: NODES_VERSION };
}

export const nodeById = (s: GameState, id: string) => s.gather?.nodes.find((n) => n.id === id);
export const nodeTile = (s: GameState, n: ResourceNode) => tileById(s.world, n.tileId);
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
