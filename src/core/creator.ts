/**
 * THE CREATOR'S CITADEL — a permanent one-of-one Dome skin that belongs to the game's creator and to nobody else,
 * ever (docs/COSMETIC_GUIDELINES.md).
 *
 * Ownership is not an item in the save. It is a fact about one account: the game server compares the signed-in
 * account's immutable id with CREATOR_USER_ID and stamps `isCreator` on the save at the start of every request
 * (server/src/game.ts stampCreator), overwriting whatever the save said. So:
 *   - no purchase, grant, reward chest, event, code, pass or owner tool can put it in `skins.owned` (it is stripped);
 *   - an edited save or a forged request cannot equip it: equipping checks `isCreator`, which only the server sets;
 *   - administrator / owner / enforcer roles do not give it (OWNER_USER_IDS is a different setting);
 *   - it survives reinstalls, devices and migrations, because nothing about it is stored to lose.
 * It is cosmetic only: no stats.
 */
import { DOME_SKINS, SKIN_BY_ID, type DomeSkin } from '../data/dome';
import type { GameState } from './state';

export const CREATOR_SKIN = 'creators_citadel';
export const CREATOR_NAMEPLATE = '♛ THE CREATOR ♛';
export const CREATOR_QUOTE = 'Forged in the deepest reaches of the ocean, this royal citadel belongs to the architect of the Dominion. Empires may rise and fall, but only one shall ever hold the Creator\'s throne.';

/** Is this save the creator's? Only the game server sets the flag (from the account id); offline it is never true. */
export const isCreator = (s: Pick<GameState, 'isCreator'>) => s.isCreator === true;
/** Owns a skin: the Creator's Citadel only by being the creator; every other skin by the owned list. */
export const ownsSkin = (s: GameState, id: string) => (id === CREATOR_SKIN ? isCreator(s) : s.skins.owned.includes(id));
/** The skins this commander may see in their own skin lists. The Creator's Citadel shows only to its owner. */
export const visibleSkins = (s: GameState): DomeSkin[] => DOME_SKINS.filter((k) => (k.source === 'creator' ? isCreator(s) : k.source !== 'exclusive' || s.skins.owned.includes(k.id)));
/** Skins any store, reward or rotation may offer (never the Creator's Citadel, never an exclusive). */
export const obtainableSkins = (): DomeSkin[] => DOME_SKINS.filter((k) => k.source !== 'creator' && k.source !== 'exclusive');
export const isCreatorSkin = (id: string) => id === CREATOR_SKIN || SKIN_BY_ID[id]?.source === 'creator';
/** Strip anything that would let a non-creator hold or wear it. Safe to call on every save, any time. */
export function sanitizeCreatorSkin(s: GameState) {
  if (s.skins.owned.some(isCreatorSkin)) s.skins.owned = s.skins.owned.filter((id) => !isCreatorSkin(id));
  if (isCreatorSkin(s.skins.equipped) && !isCreator(s)) s.skins.equipped = 'default';
}
/** Is the creator's Citadel the dome this save shows the world? */
export const wearsCitadel = (s: GameState) => isCreator(s) && s.skins.equipped === CREATOR_SKIN;
