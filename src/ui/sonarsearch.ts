/**
 * Sonar Search (the magnifier at the bottom left of the Trench Map): pick a kind of Leviathan, Kraken or Strata
 * Pocket and a level, and the map pans to the nearest one to your Home Dome; searching again moves on to the next
 * nearest. Levels go up to what the State Age has brought into the trench today (core/stateage.ts).
 */
import { SEA_MONSTERS } from '../data/content';
import type { GameState } from '../core/state';
import { stageFor } from '../core/stateage';
import { stormActive } from '../core/storm';
import type { NodeKind } from '../core/gather';

export type SearchTab = 'beast' | 'boss' | 'pocket';
export interface SearchQuery { tab: SearchTab; kind: string; lv: number; /** How many matches have been shown (the next search shows the next nearest). */ n: number; note?: string }
export interface SearchKind { id: string; name: string }

const BEASTS = SEA_MONSTERS.filter((d) => !d.rally);
const BOSSES = SEA_MONSTERS.filter((d) => d.rally);
/** Strata Pocket kinds as the drawer names them. */
export const POCKET_KINDS: { id: NodeKind; name: string }[] = [
  { id: 'ore', name: 'Ore Vein' }, { id: 'gas', name: 'Gas Vent' }, { id: 'kelp', name: 'Kelp Grove' }, { id: 'alloy', name: 'Alloy Vein' }, { id: 'isotope', name: 'Isotope Vein' },
];
export const POCKET_MAX_LV = 8;

/** The kinds a tab lists (storm bosses only while the storm is overhead). */
export function searchKinds(s: GameState, tab: SearchTab): SearchKind[] {
  if (tab === 'pocket') return POCKET_KINDS;
  const storm = stormActive(s);
  return (tab === 'beast' ? BEASTS : BOSSES).filter((d) => !d.storm || storm).map((d) => ({ id: d.id, name: d.name }));
}
/** Whether the State Age has brought this kind into the trench yet. */
export function kindUnlocked(s: GameState, tab: SearchTab, kind: string): boolean {
  if (tab === 'pocket') return true;
  const st = stageFor(s.now);
  return st.storm.includes(kind) || (tab === 'beast' ? [...st.kinds.solo, ...st.kinds.elite] : st.kinds.boss).includes(kind);
}
/** The highest level the drawer offers for a tab today. */
export function searchMaxLv(s: GameState, tab: SearchTab): number {
  if (tab === 'pocket') return POCKET_MAX_LV;
  const st = stageFor(s.now);
  return tab === 'beast' ? st.beast.core[1] : st.guardian.core[1];
}
/** A query brought in line: a kind the tab lists (and the state has), a level it allows. */
export function tidyQuery(s: GameState, q: SearchQuery): SearchQuery {
  const kinds = searchKinds(s, q.tab), ok = kinds.filter((k) => kindUnlocked(s, q.tab, k.id));
  const kind = ok.some((k) => k.id === q.kind) ? q.kind : (ok[0] ?? kinds[0])?.id ?? '';
  return { ...q, kind, lv: Math.max(1, Math.min(searchMaxLv(s, q.tab), Math.round(q.lv) || 1)) };
}
export const newSearch = (): SearchQuery => ({ tab: 'beast', kind: 'eel1', lv: 1, n: 0 });
