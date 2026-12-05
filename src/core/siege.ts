/**
 * DOME SIEGE state of a rival dome on the Trench Map, for the thermal-breach visuals (violet / cyan plasma venting).
 *
 * Intensity 0-3: 3 = actively sieged or freshly breached (violent venting), 2 = venting, 1 = repairing (subtle sparks
 * and steam), 0 = quiet. Sources, strongest wins:
 *  - your fleet sailing on (or fighting at) the dome;
 *  - your own assault on it (a breach burns longer than a repelled assault);
 *  - the rival covenants' own war: in each 40-minute window a dome may come under siege from another covenant
 *    (seeded from its id and the window, so every client and the server see the same sieges).
 */
import { hash01 } from './mapgeo';
import type { GameState } from './state';
import type { Tile } from './world';

export type SiegeLevel = 0 | 1 | 2 | 3;
export interface SiegeState { level: SiegeLevel; label: '' | 'DOME SIEGE' | 'BREACHED' | 'REPAIRING' }
const MIN = 60_000;
export const SIEGE_WINDOW = 40 * MIN;
const NONE: SiegeState = { level: 0, label: '' };

function fromYourAssault(s: GameState, t: Tile): SiegeState {
  const r = s.sieges?.[t.id]; if (!r) return NONE;
  const e = s.now - r.at;
  if (r.breached) return e < 10 * MIN ? { level: 3, label: 'BREACHED' } : e < 25 * MIN ? { level: 2, label: 'BREACHED' } : e < 60 * MIN ? { level: 1, label: 'REPAIRING' } : NONE;
  return e < 5 * MIN ? { level: 2, label: 'DOME SIEGE' } : e < 30 * MIN ? { level: 1, label: 'REPAIRING' } : NONE;
}

function fromRivalWar(s: GameState, t: Tile): SiegeState {
  const w = Math.floor(s.now / SIEGE_WINDOW);
  if (hash01(`${t.id}:${w}`, 91) >= 0.4) return NONE;
  const start = w * SIEGE_WINDOW + hash01(`${t.id}:${w}`, 92) * 10 * MIN, e = s.now - start;
  if (e < 0) return NONE;
  return e < 9 * MIN ? { level: 3, label: 'DOME SIEGE' } : e < 15 * MIN ? { level: 2, label: 'DOME SIEGE' } : e < 28 * MIN ? { level: 1, label: 'REPAIRING' } : NONE;
}

export function domeSiege(s: GameState, t: Tile): SiegeState {
  if (t.kind !== 'rival') return NONE;
  const yours = s.marches.some((m) => m.target.type === 'tile' && m.target.id === t.id && !m.resolved && s.now >= m.departAt);
  if (yours) return { level: 3, label: 'DOME SIEGE' };
  const a = fromYourAssault(s, t), b = fromRivalWar(s, t);
  return a.level >= b.level ? a : b;
}
