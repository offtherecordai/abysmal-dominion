/**
 * Harvestable resource nodes on the Trench Map: Bioluminescent Kelp Groves (Kelp Rations), Hydrothermal Gas Vents
 * (Hydrothermal Gas) and Abyssal Ore Veins (Abyssal Ore, plus Abyssal Alloy from deep veins). A fleet sails out,
 * fills its cargo holds (Bathyal Scouts carry the most), and auto-returns with the haul. A drained node regrows.
 */
import type { ResourceId } from '../data/resources';
import type { Grant } from '../monetization/catalog';
import { HOUR, log, type GameState, type March } from './state';
import { homeTile, tileById, type Tile } from './world';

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

function hash01(key: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Twelve nodes (four of each kind) on open trench around your dome; richer the further out. Stable per world. */
export function ensureNodes(s: GameState) {
  s.gather ??= newGather();
  if (s.gather.nodes.length) return;
  const h = homeTile(s.world);
  const dist = (t: Tile) => Math.hypot(t.x - h.x, t.y - h.y);
  const pool = s.world.tiles.filter((t) => t.kind === 'trench' && dist(t) >= 1 && dist(t) <= 6.5)
    .sort((a, b) => hash01(`n${a.id}`, s.rngSeed & 0xffff) - hash01(`n${b.id}`, s.rngSeed & 0xffff));
  const kinds: NodeKind[] = ['kelp', 'gas', 'ore'];
  const nodes: ResourceNode[] = [];
  // Alternate near and far tiles so every kind has an easy node close to home.
  const near = pool.filter((t) => dist(t) < 3.2), far = pool.filter((t) => dist(t) >= 3.2);
  for (let i = 0; i < 12; i++) {
    const src = i < 6 ? near : far;
    const t = src.shift() ?? pool.find((x) => !nodes.some((n) => n.tileId === x.id));
    if (!t) break;
    const kind = kinds[i % 3];
    const level = Math.max(1, Math.min(5, Math.round(dist(t) / 1.3)));
    const max = nodeMax(kind, level);
    nodes.push({ id: `node_${i}`, kind, level, tileId: t.id, amount: max, max, respawnAt: 0 });
  }
  s.gather.nodes = nodes;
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
  m.gather.amount = amount;
  const bag: Partial<Record<ResourceId, number>> = { [m.gather.res]: amount };
  if (n.kind === 'ore' && n.level >= 4) bag.orichalcum = Math.round(amount * ALLOY_SHARE);
  m.loot = [{ type: 'resources', bag } as Grant];
  log(s, `Fleet reached the ${NODE_NAME[n.kind]} (Lv ${n.level}): filling the cargo holds.`);
}
