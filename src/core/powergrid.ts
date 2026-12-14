/**
 * The Dome's power grid (Master Directive, Phase 2: power distribution). Every building draws power by level; the
 * Magma Core, the Thermal Exchanger, engineers on duty and the reactor grids you restored (Reactor Technician stars)
 * supply it. A grid with power to spare overcharges the sector you route it to: Industry (resource output),
 * Research (Naval Academy speed) or Shipyard (training speed), up to +10%, or a third of that to each when balanced.
 * A strained grid simply gives no overcharge: it never lowers anything below what the Dome made before the grid.
 */
import { PLOT_BY_ID } from '../data/dome';
import type { BuildingId } from '../data/buildings';
import { working } from './crewstate';
import { totalStars } from './minigames/reactor';
import type { GameState } from './state';

export type GridRoute = 'balanced' | 'industry' | 'research' | 'shipyard';
export const GRID_ROUTES: readonly GridRoute[] = ['balanced', 'industry', 'research', 'shipyard'];
export const ROUTE_INFO: Record<GridRoute, { name: string; effect: string }> = {
  balanced: { name: 'Balanced', effect: 'a third to each sector' }, industry: { name: 'Industry', effect: 'resource output' },
  research: { name: 'Research', effect: 'Naval Academy research speed' }, shipyard: { name: 'Shipyard', effect: 'submarine training speed' },
};
export const OVERCHARGE_MAX = 10, OVERCHARGE_PER_SURPLUS = 25;
const PRODUCERS = new Set<BuildingId>(['kelpfarm', 'quarry', 'ventrig', 'smeltery']);
const BAYS = new Set<BuildingId>(['barracks', 'subdock', 'hullbay', 'spearbay', 'diverbay', 'goliathbay']);
/** Power a building draws per level. */
export const drawOf = (b: BuildingId) => (b === 'magmacore' || b === 'exchanger' ? 0 : PRODUCERS.has(b) ? 4 : b === 'archive' ? 5 : BAYS.has(b) ? 3 : 2);

export interface Grid { supply: number; demand: number; parts: { label: string; v: number }[]; overcharge: number; route: GridRoute }
export function grid(s: GameState): Grid {
  let demand = 0, core = 0, exch = 0;
  for (const [id, p] of Object.entries(s.plots)) {
    const b = (p.building ?? PLOT_BY_ID[id]?.fixed) as BuildingId | undefined;
    if (!b || !p.level) continue;
    if (b === 'magmacore') core = Math.max(core, p.level);
    if (b === 'exchanger') exch += p.level;
    demand += p.level * drawOf(b);
  }
  const eng = s.crew ? working(s, s.crew, 'engineer') : 0, stars = totalStars(s);
  const parts = [{ label: 'Grid base', v: 60 }, { label: `Magma Core Lv ${core}`, v: core * 18 }, { label: 'Thermal Exchanger', v: exch * 20 }, { label: `${eng} engineer${eng === 1 ? '' : 's'} on duty`, v: eng * 4 }, { label: `${stars} reactor stars`, v: stars * 2 }].filter((x) => x.v > 0);
  const supply = parts.reduce((a, x) => a + x.v, 0);
  const overcharge = demand > 0 ? Math.max(0, Math.min(OVERCHARGE_MAX, (supply / demand - 1) * OVERCHARGE_PER_SURPLUS)) : 0;
  return { supply, demand, parts, overcharge: Math.round(overcharge * 10) / 10, route: s.gridRoute ?? 'balanced' };
}
/** The overcharge (%) one sector receives now. */
export function gridPct(s: GameState, sector: Exclude<GridRoute, 'balanced'>): number {
  if ((s.plots.p_magmacore?.level ?? 0) < 2) return 0;
  const g = grid(s);
  return g.route === 'balanced' ? Math.round((g.overcharge / 3) * 10) / 10 : g.route === sector ? g.overcharge : 0;
}
export function setRoute(s: GameState, r: string): string | null {
  if (!GRID_ROUTES.includes(r as GridRoute)) return 'Unknown sector';
  s.gridRoute = r as GridRoute;
  return null;
}
