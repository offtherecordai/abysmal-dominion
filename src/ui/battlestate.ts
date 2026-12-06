/**
 * The small, always-loaded half of the battle scene: which reports can be watched, what scene a report describes,
 * and whether a scene is open right now. The scene itself (./battle with ./crucible: canvases, particles, pacing) is
 * a separate chunk that main.ts loads the first time a battle is watched, so it does not weigh on first load.
 */
import type { BattleMode, BattleScene, CombatReport } from '../core/reports';

/** The scene from the report (older reports carry none: shown as a plain hunt named after the report). */
export function sceneOf(r: CombatReport): BattleScene {
  if (r.scene) return r.scene;
  const mode: BattleMode = r.kind === 'rally' ? 'boss' : r.kind === 'assault' || r.kind === 'raid' ? 'siege' : r.kind === 'sublevel' ? 'sublevel' : 'hunt';
  return { mode, name: r.title.replace(/^[^:]+:\s*/, '') };
}
export const watchable = (r: CombatReport) => r.battle.rounds.length > 0 && r.kind !== 'gather' && r.kind !== 'crucible';

/** The open scene, registered by ./battle. */
export const scene: { open: { root: HTMLElement; stop: () => void } | null } = { open: null };
export const battleOpen = () => !!scene.open;
export function closeBattle() { scene.open?.stop(); }
