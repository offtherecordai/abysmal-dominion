/**
 * Faction rules (data in data/factions.ts): the set bonus a fleet's heroes give, the faction a fleet leads with, the
 * counter edge between two hero fleets, and each faction's collection standing. Light imports only (combat and the
 * economy read it).
 */
import { FACTIONS, FACTION_BY_ID, FACTION_CHAMPIONS, FACTION_OF, COUNTER_PCT, type FactionBonus, type FactionId } from '../data/factions';
import type { GameState, HeroState } from './state';

const add = (a: Required<FactionBonus>, b: FactionBonus) => { for (const k of Object.keys(a) as (keyof FactionBonus)[]) a[k] += b[k] ?? 0; return a; };
const zero = (): Required<FactionBonus> => ({ attack: 0, defense: 0, hp: 0, march: 0, dredge: 0 });

/** How many of each faction sail (recruited heroes only). */
export function factionCount(ids: (string | null | undefined)[]): Partial<Record<FactionId, number>> {
  const n: Partial<Record<FactionId, number>> = {};
  for (const id of ids.filter(Boolean).slice(0, 3)) { const f = FACTION_OF[id!]; if (f) n[f] = (n[f] ?? 0) + 1; }
  return n;
}
/** The fleet's set bonus: two of a faction for its two-set, three for its full set. */
export function setBonus(ids: (string | null | undefined)[]): Required<FactionBonus> & { faction: FactionId | null; size: number } {
  const n = factionCount(ids), out = zero();
  let lead: FactionId | null = null, size = 0;
  for (const [f, k] of Object.entries(n) as [FactionId, number][]) {
    if (k >= 3) add(out, FACTION_BY_ID[f].set.three); else if (k >= 2) add(out, FACTION_BY_ID[f].set.two);
    if (k > size) { size = k; lead = f; }
  }
  return { ...out, faction: size >= 2 ? lead : null, size };
}
export const setBonusOfHeroes = (hs: (HeroState | null | undefined)[]) => setBonus(hs.filter((h): h is HeroState => !!h && h.stars > 0).map((h) => h.id));
/** The fleet's leading faction for counters: the faction of two or more of its heroes, else its lead hero's. */
export function leadFaction(hs: (HeroState | null | undefined)[]): FactionId | null {
  const list = hs.filter((h): h is HeroState => !!h && h.stars > 0);
  const s = setBonus(list.map((h) => h.id));
  return s.faction ?? (list[0] ? FACTION_OF[list[0].id] ?? null : null);
}
/** The counter edge (% attack) each side gets in a hero-against-hero battle. */
export function counterEdge(a: (HeroState | null | undefined)[], d: (HeroState | null | undefined)[]): { a: number; d: number } {
  const fa = leadFaction(a), fd = leadFaction(d);
  if (!fa || !fd || fa === fd) return { a: 0, d: 0 };
  return { a: FACTION_BY_ID[fa].counters === fd ? COUNTER_PCT : 0, d: FACTION_BY_ID[fd].counters === fa ? COUNTER_PCT : 0 };
}
/** Factions whose every hero this commander has recruited, and the standing bonus they give together. */
export function standing(s: GameState): Required<FactionBonus> & { complete: FactionId[] } {
  const out = zero(), complete: FactionId[] = [];
  for (const f of FACTIONS) {
    const ids = collectionIds(f.id);
    if (ids.every((id) => (s.heroes[id]?.stars ?? 0) > 0)) { complete.push(f.id); add(out, f.standing); }
  }
  return { ...out, complete };
}
/** The heroes a faction's collection standing counts (its champions sail with it but are not needed for the standing). */
const collectionIds = (f: FactionId) => Object.keys(FACTION_OF).filter((id) => FACTION_OF[id] === f && !FACTION_CHAMPIONS[id]);
export const factionProgress = (s: GameState, f: FactionId) => { const ids = collectionIds(f); return { have: ids.filter((id) => (s.heroes[id]?.stars ?? 0) > 0).length, of: ids.length, ids }; };
