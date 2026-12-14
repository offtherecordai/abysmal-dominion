/**
 * Battle stances (Master Directive, Phase 7: formation choices and defensive formations). An attack stance applies
 * to every fleet you send; a defence stance to your Home Dome when it is raided. Assault trades defence for attack,
 * Shield Wall trades attack for defence, Balanced changes nothing (the default, so nobody's fights change unasked).
 */
import type { GameState } from './state';

export type StanceId = 'balanced' | 'assault' | 'shield';
export const STANCE_IDS: readonly StanceId[] = ['balanced', 'assault', 'shield'];
export const STANCES: Record<StanceId, { name: string; attack: number; defense: number; blurb: string }> = {
  balanced: { name: 'Balanced', attack: 0, defense: 0, blurb: 'No trade-off.' },
  assault: { name: 'Assault', attack: 8, defense: -6, blurb: '+8% attack, −6% defence: break them before they break you.' },
  shield: { name: 'Shield Wall', attack: -6, defense: 10, blurb: '+10% defence, −6% attack: hold the line and outlast them.' },
};
export const attackStance = (s: GameState) => STANCES[s.atkStance ?? 'balanced'];
export const defenseStance = (s: GameState) => STANCES[s.defStance ?? 'balanced'];
export function setStance(s: GameState, side: string, id: string): string | null {
  if (!STANCE_IDS.includes(id as StanceId)) return 'Unknown stance';
  if (side === 'attack') s.atkStance = id as StanceId; else if (side === 'defense') s.defStance = id as StanceId; else return 'Attack or defence?';
  return null;
}
