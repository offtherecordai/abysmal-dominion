/**
 * Harvestable resource nodes on the Trench Map: Bioluminescent Kelp Groves (Kelp Rations), Hydrothermal Gas Vents
 * (Hydrothermal Gas) and Abyssal Ore Veins (Abyssal Ore, plus Abyssal Alloy from deep veins). A fleet sails out,
 * fills its cargo holds (Divers carry the most), and auto-returns with the haul. A drained node regrows.
 */
import { OVERDRIVE, SURGE_NODE, SURGE_NODE_NAME, isSurgeNode, overdriveOn, scoreSurge } from './storm';
import type { ResourceId } from '../data/resources';
import type { Grant } from '../monetization/catalog';
import { HOUR, log, type GameState, type March } from './state';
import { homeTile, tileById, type Tile } from './world';
import { hash01, nodeSpot, tilePos, zoneAt, type Zone } from './mapgeo';

export { newGather, type GatherState, type NodeKind, type ResourceNode } from './fresh';
import { newGather, type NodeKind, type ResourceNode } from './fresh';

export const NODE_RES: Record<NodeKind, ResourceId> = { kelp: 'rations', gas: 'ventgas', ore: 'obsidian' };
export const NODE_NAME: Record<NodeKind, string> = { kelp: 'Bioluminescent Kelp Grove', gas: 'Hydrothermal Gas Vent', ore: 'Abyssal Ore Vein' };
export const NODE_RESPAWN_MS = 2 * HOUR;
/** Units gathered per second at a node of this level, before bonuses. */
export const gatherRate = (level: number) => 4 + 2 * level;
export const nodeMax = (kind: NodeKind, level: number) => Math.round((kind === 'ore' ? 7000 : 8000) * level * (1 + 0.15 * (level - 1)));
/** Deep Ore Veins (Lv 4+) also yield Abyssal Alloy: 8% of the ore hauled. */
export const ALLOY_SHARE = 0.08;

const NODES_VERSION = 2;
/** Node level by depth ring: starter nodes on the Outer Shelf, mid-level in the Mid-Trench, high-yield in the Abysmal Core. */
export const RING_NODE_LEVEL: Record<Zone, [number, number]> = { outer: [1, 2], mid: [3, 4], core: [5, 5] };

/**
 * Twelve nodes (four of each kind) on open trench. Six starter nodes sit on the Outer Shelf near your dome, four
 * mid-level nodes in the Mid-Trench, and two high-yield nodes in the Abysmal Core. Stable per world.
 */
export function ensureNodes(s: GameState) {
  s.gather ??= newGather();
  if (s.gather.nodes.length && s.gather.v === NODES_VERSION) return;
  // An older layout is re-seeded by ring once no fleet is out gathering.
  if (s.gather.nodes.length && s.marches.some((m) => m.gather && m.returnAt > s.now)) return;
  const h = tilePos(homeTile(s.world));
  const dist = (t: Tile) => Math.hypot(tilePos(t).x - h.x, tilePos(t).y - h.y);
  const pool = s.world.tiles.filter((t) => t.kind === 'trench')
    .sort((a, b) => hash01(`n${a.id}`, s.rngSeed & 0xffff) - hash01(`n${b.id}`, s.rngSeed & 0xffff));
  // Outer Shelf: the six nearest your dome, so every kind has an easy node close to home.
  const plan: [Zone, Tile[], number][] = [['outer', [...pool].sort((a, b) => dist(a) - dist(b)), 6], ['mid', pool, 4], ['core', pool, 2]];
  const kinds: NodeKind[] = ['kelp', 'gas', 'ore'];
  const nodes: ResourceNode[] = [], used = new Set<string>();
  for (const [zone, tiles, want] of plan) {
    for (let k = 0; k < want; k++) {
      const i = nodes.length, id = `node_${i}`, kind = kinds[i % 3];
      // The ring is read where the node itself sits (a little off its tile), so its level always matches the ring it shows in.
      const ringOf = (t: Tile) => { const p = nodeSpot(t, id); return zoneAt(p.x, p.y); };
      const t = tiles.find((x) => !used.has(x.id) && ringOf(x) === zone) ?? pool.find((x) => !used.has(x.id));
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
/** The march currently working a node, if any (one fleet per node). */
export const nodeMarch = (s: GameState, n: ResourceNode) => s.marches.find((m) => m.gather?.nodeId === n.id && m.returnAt > s.now);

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
  log(s, `Fleet reached the ${surge ? SURGE_NODE_NAME[n.kind as 'gas' | 'kelp'] : NODE_NAME[n.kind]} (Lv ${n.level}): filling the cargo holds${bonusPct ? ` (+${bonusPct}% yield)` : ''}.`);
}
