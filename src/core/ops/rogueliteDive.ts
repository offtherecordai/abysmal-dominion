/**
 * Deep-Core Dive: a 3-floor rogue-lite cave run that resets every 48 hours (UTC). Each floor is a branching map of
 * 12 nodes in five layers (3-3-3-2, then the Colossal Guardian); from each node the path forks to one or two
 * nodes below. Hull and energy carry over from fight to fight, and injured heroes can be swapped for fresh ones.
 * Every won fight offers three Abyssal Relics (blue, purple, gold) that stack for the rest of the run.
 *
 * Maps, fights and relic offers are laid out from the run's seed, so the browser and the server agree.
 * Only the Sunken Blackbox's gamble draws on the save's random numbers (decided by the server).
 */
import type { Grant } from '../../monetization/catalog';
import { stageDef } from '../../data/sublevel';
import { ExpBattle, type Tap, type UnitSpec } from '../expsim';
import { enemyUnits, formation, heroUnit, squadPower, stagePower } from '../sublevel';
import { applyGrants } from '../grants';
import { isRecruited } from '../heroes';
import { nextRandom } from '../rng';
import { HOUR, type GameState } from '../state';
import { ops, type DiveRun } from './state';

export const CYCLE_MS = 48 * HOUR;
export const FLOORS = 3;
export const diveCycle = (now: number) => Math.floor(now / CYCLE_MS);
export type NodeKind = 'skirmish' | 'elite' | 'vent' | 'blackbox' | 'boss';
export interface DiveNode { id: string; layer: number; col: number; kind: NodeKind; next: string[] }
export const LAYERS = [3, 3, 3, 2, 1];

function rng(seed: number) {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const floorSeed = (cycle: number, floor: number) => (Math.imul(cycle + 3, 0x9e3779b1) ^ Math.imul(floor, 0x85ebca77)) | 0;

/** One floor's node map. */
export function floorMap(cycle: number, floor: number): DiveNode[] {
  const r = rng(floorSeed(cycle, floor));
  const nodes: DiveNode[] = [];
  LAYERS.forEach((n, layer) => {
    for (let col = 0; col < n; col++) {
      let kind: NodeKind;
      if (layer === LAYERS.length - 1) kind = 'boss';
      else if (layer === 0) kind = 'skirmish';
      else { const x = r(); kind = x < 0.45 ? 'skirmish' : x < 0.65 ? 'elite' : x < 0.83 ? 'vent' : 'blackbox'; }
      nodes.push({ id: `${floor}-${layer}-${col}`, layer, col, kind, next: [] });
    }
  });
  // Each node forks to the one or two nodes below it that are closest in column.
  for (const nd of nodes) {
    const below = nodes.filter((x) => x.layer === nd.layer + 1);
    if (!below.length) continue;
    const pos = (x: DiveNode, n: number) => (n === 1 ? 0.5 : x.col / (n - 1));
    const here = pos(nd, LAYERS[nd.layer]);
    const sorted = below.slice().sort((a, b) => Math.abs(pos(a, below.length) - here) - Math.abs(pos(b, below.length) - here));
    nd.next = sorted.slice(0, below.length > 1 && r() < 0.6 ? 2 : 1).map((x) => x.id);
  }
  // Every lower node must be reachable.
  for (const nd of nodes) if (nd.layer > 0 && !nodes.some((p) => p.next.includes(nd.id))) {
    const above = nodes.filter((x) => x.layer === nd.layer - 1);
    above[Math.min(above.length - 1, Math.round((nd.col / Math.max(1, LAYERS[nd.layer] - 1)) * (above.length - 1)))].next.push(nd.id);
  }
  return nodes;
}

// ---------------- Relics ----------------
export type RelicRarity = 'blue' | 'purple' | 'gold';
export interface Relic { id: string; name: string; rarity: RelicRarity; text: string; apply(u: UnitSpec): void }
export const RELICS: Relic[] = [
  { id: 'rivets', name: 'Pressure Rivets', rarity: 'blue', text: 'All heroes +10% max hull.', apply: (u) => { u.maxHp = Math.round(u.maxHp * 1.1); } },
  { id: 'barbs', name: 'Barbed Harpoons', rarity: 'blue', text: 'All heroes deal +8% damage.', apply: (u) => { u.dmgPct = (u.dmgPct ?? 0) + 8; } },
  { id: 'stims', name: 'Kelp Stims', rarity: 'blue', text: 'Healing received +12%.', apply: (u) => { u.healPct = (u.healPct ?? 0) + 12; } },
  { id: 'cells', name: 'Charged Cells', rarity: 'blue', text: 'Every hero starts each battle with +15 energy.', apply: (u) => { u.energy0 = (u.energy0 ?? 0) + 15; } },
  { id: 'overcharge', name: 'Bioluminescent Overcharge', rarity: 'purple', text: 'Backline heroes start every battle with +40 energy.', apply: (u) => { if (u.slot >= 2) u.energy0 = (u.energy0 ?? 0) + 40; } },
  { id: 'plating', name: 'Titanium Hull Plating', rarity: 'purple', text: 'Hullguard heroes reflect 25% of incoming melee damage.', apply: (u) => { if (u.cls === 'ironclad') u.thornsPct = (u.thornsPct ?? 0) + 25; } },
  { id: 'momentum', name: 'Tidal Momentum', rarity: 'purple', text: 'Frontline heroes deal +18% damage.', apply: (u) => { if (u.slot < 2) u.dmgPct = (u.dmgPct ?? 0) + 18; } },
  { id: 'lens', name: 'Echo Lens', rarity: 'purple', text: 'All heroes +10% critical chance.', apply: (u) => { u.critPct = (u.critPct ?? 0) + 10; } },
  { id: 'frenzy', name: 'Harpoon Frenzy', rarity: 'gold', text: 'Diver heroes gain +35% crit chance and +50% crit damage.', apply: (u) => { if (u.cls === 'sapper') { u.critPct = (u.critPct ?? 0) + 35; u.critDmgPct = (u.critDmgPct ?? 0) + 50; } } },
  { id: 'siphon', name: 'Abyssal Siphon', rarity: 'gold', text: 'Healing received by all heroes +30%.', apply: (u) => { u.healPct = (u.healPct ?? 0) + 30; } },
  { id: 'heart', name: 'Leviathan Heart', rarity: 'gold', text: 'All heroes +20% max hull and +10% damage.', apply: (u) => { u.maxHp = Math.round(u.maxHp * 1.2); u.dmgPct = (u.dmgPct ?? 0) + 10; } },
  { id: 'goliath', name: 'Breaker Core', rarity: 'gold', text: 'Goliath and Spearhead heroes deal +30% damage.', apply: (u) => { if (u.cls === 'rally' || u.cls === 'rifleman') u.dmgPct = (u.dmgPct ?? 0) + 30; } },
];
export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r])) as Record<string, Relic>;

/** Three relics on offer after a fight, drawn from the run seed (an elite or boss guarantees purple or better). */
export function draftFor(run: DiveRun, nodeId: string, kind: NodeKind): string[] {
  const r = rng(floorSeed(run.cycle, run.floor) ^ hashStr(nodeId) ^ run.relics.length);
  const out: string[] = [];
  let guard = 0;
  while (out.length < 3 && guard++ < 200) {
    const x = r();
    const rar: RelicRarity = kind === 'elite' || kind === 'boss' ? (x < 0.4 ? 'gold' : 'purple') : x < 0.6 ? 'blue' : x < 0.9 ? 'purple' : 'gold';
    const pool = RELICS.filter((q) => q.rarity === rar && !out.includes(q.id));
    if (pool.length) out.push(pool[Math.floor(r() * pool.length)].id);
  }
  return out;
}
const hashStr = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h | 0; };

// ---------------- Run ----------------
export function dive(s: GameState): DiveRun | null {
  const d = ops(s).dive, run = d.run;
  if (run && run.cycle !== diveCycle(s.now)) d.run = null;
  return d.run;
}
export const nodesOf = (run: DiveRun) => floorMap(run.cycle, run.floor);
export const currentNode = (run: DiveRun) => (run.path.length ? nodesOf(run).find((n) => n.id === run.path[run.path.length - 1]) ?? null : null);
/** Nodes the squad can go to next. */
export function openNodes(run: DiveRun): DiveNode[] {
  const nodes = nodesOf(run), cur = currentNode(run);
  return cur ? nodes.filter((n) => cur.next.includes(n.id)) : nodes.filter((n) => n.layer === 0);
}
export const livingSquad = (run: DiveRun) => run.squad.map((id) => (id && (run.heroes[id]?.hp ?? 1) > 0 ? id : ''));

type R<T = object> = ({ ok: true } & T) | { ok: false; reason: string };
export function startDive(s: GameState): R {
  if (dive(s)) return { ok: false, reason: 'A dive is already under way' };
  const d = ops(s).dive;
  const squad = formation(s);
  if (!squad.some(Boolean)) return { ok: false, reason: 'Put at least one hero in your squad' };
  d.run = { cycle: diveCycle(s.now), floor: 1, path: [], heroes: {}, squad: [...squad], relics: [], draft: null, event: null, done: false };
  return { ok: true };
}
export function setDiveSquad(s: GameState, slots: string[]): R {
  const run = dive(s);
  if (!run || run.done) return { ok: false, reason: 'No dive under way' };
  const ids = slots.filter(Boolean);
  if (slots.length > 5 || new Set(ids).size !== ids.length) return { ok: false, reason: 'Five different heroes at most' };
  for (const id of ids) {
    if (!isRecruited(s.heroes[id])) return { ok: false, reason: 'Recruit that hero first' };
    if ((run.heroes[id]?.hp ?? 1) <= 0) return { ok: false, reason: 'That hero has fallen this run' };
  }
  run.squad = Array.from({ length: 5 }, (_, i) => slots[i] ?? '');
  return { ok: true };
}

/** How hard a fight is: a share of your squad's power, more for elites and the Guardian, more on each floor. */
const NODE_POWER: Record<NodeKind, number> = { skirmish: 0.5, elite: 0.68, boss: 0.62, vent: 0, blackbox: 0 };
function stageNear(target: number): number {
  let lo = 1, hi = 2;
  while (stagePower(hi) < target && hi < 2_000_000) hi *= 2;
  while (lo < hi) { const m = Math.floor((lo + hi) / 2); if (stagePower(m) < target) lo = m + 1; else hi = m; }
  return Math.max(1, lo);
}
export function diveEnemies(s: GameState, run: DiveRun, node: DiveNode): UnitSpec[] {
  const target = Math.max(200, squadPower(s, formation(s)) * NODE_POWER[node.kind] * (1 + 0.14 * (run.floor - 1)));
  let g = stageNear(target);
  // Bosses use a Leviathan node, the rest a full pack.
  if (node.kind === 'boss') g = Math.max(10, Math.round(g / 10) * 10); else if (g % 5 === 0) g += 1;
  return enemyUnits(stageDef(g));
}
export function diveUnits(s: GameState, run: DiveRun): UnitSpec[] {
  return livingSquad(run).map((id, slot) => {
    if (!id) return null;
    const u = heroUnit(s, id, slot);
    if (!u) return null;
    for (const rid of run.relics) RELIC_BY_ID[rid]?.apply(u);
    const h = run.heroes[id];
    if (h) { u.hp0 = Math.max(1, Math.round(u.maxHp * h.hp)); u.energy0 = Math.min(100, (u.energy0 ?? 0) + h.energy); }
    return u;
  }).filter((u): u is UnitSpec => !!u);
}
export const diveSeed = (run: DiveRun, nodeId: string) => floorSeed(run.cycle, run.floor) ^ hashStr(nodeId);
export function diveBattle(s: GameState, nodeId: string, taps: Tap[] = []): ExpBattle | null {
  const run = dive(s);
  const node = run && nodesOf(run).find((n) => n.id === nodeId);
  if (!run || !node) return null;
  return new ExpBattle([...diveUnits(s, run), ...diveEnemies(s, run, node)], diveSeed(run, nodeId), { manual: true, taps });
}

export const PEARLS: Record<'skirmish' | 'elite' | 'boss', number> = { skirmish: 12, elite: 25, boss: 60 };
/** Go to a node: fights resolve with the taps from the battle screen; vents and blackboxes wait for a choice. */
export function enterNode(s: GameState, nodeId: string, taps: Tap[] = []): R<{ won?: boolean; pearls?: number; kind: NodeKind; grants?: Grant[] }> {
  const run = dive(s);
  if (!run || run.done) return { ok: false, reason: 'No dive under way' };
  if (run.draft || run.event) return { ok: false, reason: 'Finish the choice in front of you first' };
  const node = openNodes(run).find((n) => n.id === nodeId);
  if (!node) return { ok: false, reason: 'That passage is not open' };
  if (node.kind === 'vent' || node.kind === 'blackbox') {
    run.path.push(node.id);
    if (node.kind === 'blackbox') run.event = node.id;
    return { ok: true, kind: node.kind };
  }
  if (!livingSquad(run).some(Boolean)) return { ok: false, reason: 'Every hero in the squad has fallen: swap in fresh ones' };
  const b = diveBattle(s, nodeId, taps)!;
  b.finish();
  // Carry hull and energy forward.
  for (const u of b.allies()) run.heroes[u.id] = { hp: u.alive ? Math.max(0.01, u.hp / u.maxHp) : 0, energy: u.alive ? Math.round(u.energy) : 0 };
  if (!b.won) return { ok: true, won: false, kind: node.kind };
  run.path.push(node.id);
  const pearls = PEARLS[node.kind as 'skirmish' | 'elite' | 'boss'];
  const d = ops(s).dive;
  d.pearls += pearls;
  let grants: Grant[] = [];
  if (node.kind === 'boss') {
    d.best = Math.max(d.best, run.floor);
    grants = FLOOR_REWARD(run.floor);
    applyGrants(s, grants);
    if (run.floor >= FLOORS) { run.done = true; return { ok: true, won: true, pearls, kind: node.kind, grants }; }
  }
  run.draft = draftFor(run, node.id, node.kind);
  return { ok: true, won: true, pearls, kind: node.kind, grants };
}
export const FLOOR_REWARD = (floor: number): Grant[] => [{ type: 'crystals', amount: 40 * floor }, { type: 'expManuals', amount: 10 * floor }, ...(floor === FLOORS ? [{ type: 'bioSignatures', heroId: 'universal', amount: 10 } as Grant] : [])];

export function pickRelic(s: GameState, id: string): R {
  const run = dive(s);
  if (!run?.draft) return { ok: false, reason: 'No relics on offer' };
  if (!run.draft.includes(id)) return { ok: false, reason: 'That relic is not on offer' };
  run.relics.push(id); run.draft = null;
  // A floor boss down: the next floor opens.
  const cur = currentNode(run);
  if (cur?.kind === 'boss' && run.floor < FLOORS) { run.floor++; run.path = []; }
  return { ok: true };
}
/** Thermal Vent: heal everyone, or bring one fallen hero back. */
export function useVent(s: GameState, choice: 'heal' | 'revive', heroId = ''): R {
  const run = dive(s);
  const cur = run && currentNode(run);
  if (!run || cur?.kind !== 'vent') return { ok: false, reason: 'No Thermal Vent here' };
  if (run.vented === cur.id) return { ok: false, reason: 'The vent is spent' };
  if (choice === 'heal') {
    for (const [id, h] of Object.entries(run.heroes)) if (h.hp > 0) run.heroes[id] = { hp: Math.min(1, h.hp + 0.5), energy: Math.min(100, h.energy + 50) };
  } else {
    const h = run.heroes[heroId];
    if (!h || h.hp > 0) return { ok: false, reason: 'Pick a fallen hero' };
    run.heroes[heroId] = { hp: 0.4, energy: 0 };
  }
  run.vented = cur.id;
  return { ok: true };
}
/** Sunken Blackbox: crack the vault (60%: a gold relic; else 15% hull damage to everyone) or strip the hull for pearls. */
export function blackbox(s: GameState, choice: 'vault' | 'strip'): R<{ relic?: string; hurt?: boolean; pearls?: number }> {
  const run = dive(s);
  if (!run?.event) return { ok: false, reason: 'No blackbox here' };
  run.event = null;
  if (choice === 'strip') { ops(s).dive.pearls += 8; return { ok: true, pearls: 8 }; }
  if (nextRandom(s) < 0.6) {
    const golds = RELICS.filter((r) => r.rarity === 'gold' && !run.relics.includes(r.id));
    const pick = golds.length ? golds[Math.floor(nextRandom(s) * golds.length)].id : 'heart';
    run.relics.push(pick);
    return { ok: true, relic: pick };
  }
  for (const [id, h] of Object.entries(run.heroes)) if (h.hp > 0) run.heroes[id] = { ...h, hp: Math.max(0.01, h.hp - 0.15) };
  for (const id of run.squad) if (id && !run.heroes[id]) run.heroes[id] = { hp: 0.85, energy: 0 };
  return { ok: true, hurt: true };
}
export function abandonDive(s: GameState): R { ops(s).dive.run = null; return { ok: true }; }

// ---------------- Dive Armory ----------------
export const DIVE_SHOP: { id: string; name: string; cost: number; limit: number; grants: Grant[] }[] = [
  { id: 'manuals', name: 'Sortie Manuals ×20', cost: 40, limit: 5, grants: [{ type: 'expManuals', amount: 20 }] },
  { id: 'blueprints', name: 'Gear Blueprints ×15', cost: 45, limit: 4, grants: [{ type: 'blueprints', amount: 15 }] },
  { id: 'xp', name: 'Combat Manuals ×25', cost: 35, limit: 5, grants: [{ type: 'combatManuals', amount: 25 }] },
  { id: 'signatures', name: 'Universal Bio-Signatures ×5', cost: 90, limit: 2, grants: [{ type: 'bioSignatures', heroId: 'universal', amount: 5 }] },
  { id: 'chest', name: 'Gear Chest (+45)', cost: 160, limit: 1, grants: [{ type: 'gearChest', level: 45 }] },
];
export function buyDiveShop(s: GameState, id: string): R<{ grants: Grant[] }> {
  const d = ops(s).dive, item = DIVE_SHOP.find((x) => x.id === id);
  if (!item) return { ok: false, reason: 'Not in the Armory' };
  const cyc = diveCycle(s.now);
  if (d.shop.cycle !== cyc) d.shop = { cycle: cyc, bought: {} };
  if ((d.shop.bought[id] ?? 0) >= item.limit) return { ok: false, reason: 'Sold out until the next dive' };
  if (d.pearls < item.cost) return { ok: false, reason: `Need ${item.cost} Abyssal Pearls` };
  d.pearls -= item.cost; d.shop.bought[id] = (d.shop.bought[id] ?? 0) + 1;
  applyGrants(s, item.grants);
  return { ok: true, grants: item.grants };
}
