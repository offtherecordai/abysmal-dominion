import type { Squad } from './troops';
import type { ResourceBag } from './resources';

export interface ExpeditionDef {
  id: string;
  name: string;
  kind: 'beast' | 'guardian';
  description: string;
  recommendedPower: number;
  enemy: Squad;
  enemyTier: number;
  reward: ResourceBag & { heroShards?: number; keys?: number; passXp: number };
  /** Seconds of travel each way. */
  travel: number;
}

export const EXPEDITIONS: ExpeditionDef[] = [
  { id: 'eel_swarm', name: 'Lantern-Eel Swarm', kind: 'beast', description: 'A shoal of bioluminescent eels nesting in the vent field.',
    recommendedPower: 900, enemy: { ironclad: 0, rifleman: 20, sapper: 25 }, enemyTier: 1,
    reward: { rations: 800, ventgas: 400, passXp: 40 }, travel: 30 },
  { id: 'brine_crab', name: 'Brine-Shell Colossus', kind: 'beast', description: 'An armored crab the size of a habitat dome.',
    recommendedPower: 2400, enemy: { ironclad: 70, rifleman: 10, sapper: 10 }, enemyTier: 1,
    reward: { obsidian: 2000, orichalcum: 120, passXp: 70 }, travel: 45 },
  { id: 'carved_sentinel', name: 'Carved Sentinel', kind: 'guardian', description: 'A sandstone guardian awakened in the outer ruins.',
    recommendedPower: 5000, enemy: { ironclad: 90, rifleman: 60, sapper: 20 }, enemyTier: 2,
    reward: { orichalcum: 400, heroShards: 5, passXp: 120 }, travel: 60 },
  { id: 'trench_leviathan', name: 'Trench Leviathan', kind: 'beast', description: 'The great maw that circles the sanctum. Bring everything.',
    recommendedPower: 14000, enemy: { ironclad: 180, rifleman: 140, sapper: 140 }, enemyTier: 3,
    reward: { obsidian: 8000, ventgas: 8000, orichalcum: 1200, keys: 1, passXp: 260 }, travel: 90 },
  { id: 'sanctum_colossus', name: 'Sanctum Colossus', kind: 'guardian', description: 'The brass-veined warden of the central sanctum gate.',
    recommendedPower: 30000, enemy: { ironclad: 360, rifleman: 260, sapper: 220 }, enemyTier: 4,
    reward: { orichalcum: 3000, heroShards: 20, keys: 2, passXp: 500 }, travel: 120 },
];
