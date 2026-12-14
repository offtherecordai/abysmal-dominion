/**
 * Fleet cosmetics (Art Batch 24), bought with Crystals and changing the look only:
 *  - Fleet skins: a painted finish for all four submarine classes at once (Ember, Glacier, Sovereign). Your squadrons
 *    wear it in battle, on the Fleet screen and in the march composer.
 *  - Fleet wakes: the trail your submarines leave as they sail the Trench Map.
 *  - Dome decorations: small set pieces round your Home Dome on the Trench Map (up to six at once).
 * No stat, yield or timer changes with any of them.
 */
import { log, type GameState } from './state';

export type LookKind = 'skin' | 'trail' | 'deco';
export interface LookItem { id: string; kind: LookKind; name: string; text: string; cost: number }
export const LOOK_ITEMS: LookItem[] = [
  { id: 'ember', kind: 'skin', name: 'Ember Fleet', text: 'Black hulls split by molten orange seams.', cost: 1500 },
  { id: 'glacier', kind: 'skin', name: 'Glacier Fleet', text: 'Frosted white-blue ice plating.', cost: 1500 },
  { id: 'sovereign', kind: 'skin', name: 'Sovereign Fleet', text: 'Polished gold and pearl.', cost: 2200 },
  { id: 'bubbles_gold', kind: 'trail', name: 'Golden Bubbles', text: 'A wake of shining gold bubbles.', cost: 800 },
  { id: 'spark_violet', kind: 'trail', name: 'Violet Sparks', text: 'Crackling violet sparks behind the hull.', cost: 800 },
  { id: 'ink_shadow', kind: 'trail', name: 'Ink Shadow', text: 'A drifting smoke of abyssal ink.', cost: 800 },
  { id: 'lantern_post', kind: 'deco', name: 'Lantern Post', text: 'A carved stone lantern, always lit.', cost: 400 },
  { id: 'coral_garden', kind: 'deco', name: 'Coral Garden', text: 'A bed of violet coral.', cost: 400 },
  { id: 'anchor_monument', kind: 'deco', name: 'Anchor Monument', text: 'A gilded anchor standing in the silt.', cost: 500 },
  { id: 'kelp_arch', kind: 'deco', name: 'Kelp Arch', text: 'Glowing kelp grown into an arch.', cost: 500 },
  { id: 'pearl_fountain', kind: 'deco', name: 'Pearl Fountain', text: 'A shell fountain round a great pearl.', cost: 700 },
  { id: 'brass_statue', kind: 'deco', name: 'Brass Diver Statue', text: 'A brass diver on a lit plinth.', cost: 700 },
];
export const LOOK_BY_ID = Object.fromEntries(LOOK_ITEMS.map((x) => [x.id, x])) as Record<string, LookItem>;
export const MAX_DECOS = 6;

export interface FleetLook { owned: string[]; skin?: string; trail?: string; decos: string[] }
const NONE: FleetLook = { owned: [], decos: [] };
/** Read-only view (never creates the record). */
export const lookOf = (s: GameState): FleetLook => s.fleetLook ?? NONE;
export const ownsLook = (s: GameState, id: string) => lookOf(s).owned.includes(id);

export function buyLook(s: GameState, id: string): { ok: true; name: string } | { ok: false; reason: string } {
  const it = LOOK_BY_ID[id];
  if (!it) return { ok: false, reason: 'Unknown item' };
  if (ownsLook(s, id)) return { ok: false, reason: 'Already owned' };
  if (s.crystals < it.cost) return { ok: false, reason: `${it.name} costs ${it.cost.toLocaleString('en-US')} Crystals` };
  s.crystals -= it.cost;
  const l = (s.fleetLook ??= { owned: [], decos: [] });
  l.owned.push(id);
  // A new piece goes straight on (a decoration only while there is room).
  if (it.kind === 'skin') l.skin = id; else if (it.kind === 'trail') l.trail = id; else if (l.decos.length < MAX_DECOS) l.decos.push(id);
  log(s, `Bought ${it.name}.`);
  return { ok: true, name: it.name };
}
/** Put an owned piece on, or take it off (a skin or wake swaps; a decoration is placed or removed). */
export function toggleLook(s: GameState, id: string): { ok: true; on: boolean } | { ok: false; reason: string } {
  const it = LOOK_BY_ID[id];
  if (!it) return { ok: false, reason: 'Unknown item' };
  if (!ownsLook(s, id)) return { ok: false, reason: 'Not owned yet' };
  const l = s.fleetLook!;
  if (it.kind === 'skin') { l.skin = l.skin === id ? undefined : id; return { ok: true, on: l.skin === id }; }
  if (it.kind === 'trail') { l.trail = l.trail === id ? undefined : id; return { ok: true, on: l.trail === id }; }
  if (l.decos.includes(id)) { l.decos = l.decos.filter((d) => d !== id); return { ok: true, on: false }; }
  if (l.decos.length >= MAX_DECOS) return { ok: false, reason: `Up to ${MAX_DECOS} decorations at once` };
  l.decos.push(id);
  return { ok: true, on: true };
}
