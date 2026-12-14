/** The four submarine classes a commander fields beside the hero squads. */
export type SubClass = 'scout' | 'striker' | 'sentinel' | 'rally';
export interface SubDef { id: SubClass; name: string; role: string; icon: string }
export const SUBMARINES: Record<SubClass, SubDef> = {
  scout: { id: 'scout', name: 'Scout Submarine', role: 'Fast recon and radar reach', icon: '🛰' },
  striker: { id: 'striker', name: 'Striker Submarine', role: 'Torpedo strikes · raises squad attack', icon: '🎯' },
  sentinel: { id: 'sentinel', name: 'Sentinel Submarine', role: 'Armored escort · raises squad hull', icon: '🛡' },
  rally: { id: 'rally', name: 'Rally Submarine', role: 'Carries reinforcements to allied domes', icon: '⚓' },
};

/**
 * Each submarine class's battle ability (Art Batch 24 effects): it fires on set rounds of a battle the squadron
 * sails into (the attacker's side only; dome defences have no squadron).
 *   Scout · Sonar Flare      rounds 1-2: lights the enemy up, -15% to their defence.
 *   Striker · Torpedo Salvo  round 2: three torpedoes, +25% damage that round.
 *   Sentinel · Deflector Field  rounds 2-3: a hex shield takes 20% of the damage the fleet would take.
 *   Rally · Command Beacon   rounds 4-6: the fleet rallies, +10% damage.
 */
export type SubAbilityId = 'flare' | 'salvo' | 'deflector' | 'beacon';
export interface SubAbility { id: SubAbilityId; name: string; text: string; rounds: number[]; damagePct?: number; exposePct?: number; shieldPct?: number }
export const SUB_ABILITY: Record<SubClass, SubAbility> = {
  scout: { id: 'flare', name: 'Sonar Flare', text: 'Rounds 1–2: lights the enemy up, −15% to their defence.', rounds: [1, 2], exposePct: 15 },
  striker: { id: 'salvo', name: 'Torpedo Salvo', text: 'Round 2: a torpedo salvo, +25% damage that round.', rounds: [2], damagePct: 25 },
  sentinel: { id: 'deflector', name: 'Deflector Field', text: 'Rounds 2–3: a hex shield takes 20% of the damage to your fleet.', rounds: [2, 3], shieldPct: 20 },
  rally: { id: 'beacon', name: 'Command Beacon', text: 'Rounds 4–6: the fleet rallies to the beacon, +10% damage.', rounds: [4, 5, 6], damagePct: 10 },
};
