/** The four submarine classes a commander fields beside the hero squads. */
export type SubClass = 'scout' | 'striker' | 'sentinel' | 'rally';
export interface SubDef { id: SubClass; name: string; role: string; icon: string }
export const SUBMARINES: Record<SubClass, SubDef> = {
  scout: { id: 'scout', name: 'Scout Submarine', role: 'Fast recon and radar reach', icon: '🛰' },
  striker: { id: 'striker', name: 'Striker Submarine', role: 'Torpedo strikes · raises squad attack', icon: '🎯' },
  sentinel: { id: 'sentinel', name: 'Sentinel Submarine', role: 'Armored escort · raises squad hull', icon: '🛡' },
  rally: { id: 'rally', name: 'Rally Submarine', role: 'Carries reinforcements to allied domes', icon: '⚓' },
};
