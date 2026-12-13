/**
 * Hidden Developer / Owner Enforcer module: who may open the owner tools, and the grants behind them.
 *
 * Access. The tools are available when
 *  - this is a dev build (`import.meta.env.DEV`), or
 *  - the save already carries `isDeveloperOwner: true`, or
 *  - the secret trigger is used: tap the crest on the Commander Profile seven times, then enter the owner key.
 *
 * The owner key is the VITE_DEV_KEY the build was made with. Only its SHA-256 is put in the bundle (vite.config.ts
 * defines `__DEV_KEY_HASH__` from it), so reading the shipped JavaScript does not give the key away. A build made
 * without VITE_DEV_KEY has no secret trigger at all.
 *
 * Online, the game server is the authority: it sets `isDeveloperOwner` from its own OWNER_USER_IDS list on every
 * request, so unlocking here does nothing for an account the server does not list. Offline, the flag lives in the
 * local save, where a player could only ever cheat against themselves.
 *
 * Nothing here appears on a normal player's HUD: the entry point is drawn only when `enforcerAvailable` is true.
 */
import type { GameState } from '../core/state';
export { ENFORCER_ACTIONS, ENFORCER_CRYSTAL_CAP, ENFORCER_RESOURCE_CAP, ENFORCER_VEILS, enforcerGrant, freePacksOn, isOwner, type EnforcerAction } from '../core/enforcer';

/** SHA-256 (hex) of the build's VITE_DEV_KEY, or '' when the build has none. */
export const DEV_KEY_HASH: string = typeof __DEV_KEY_HASH__ === 'string' ? __DEV_KEY_HASH__ : '';
export const IS_DEV_BUILD: boolean = import.meta.env.DEV === true;
/** Taps on the profile crest that open the key prompt. */
export const SECRET_TAPS = 7;
/** The taps must come within this window. */
export const SECRET_TAP_WINDOW_MS = 6000;

/** May this session see the owner tools at all? */
export const enforcerAvailable = (s: GameState, devBuild = IS_DEV_BUILD) => devBuild || s.isDeveloperOwner === true;
/** Does this build have a secret trigger? */
export const secretTriggerEnabled = (hash = DEV_KEY_HASH) => /^[0-9a-f]{64}$/.test(hash);

export async function sha256Hex(text: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** Is `input` the owner key this build was made with? */
export async function checkDevKey(input: string, hash = DEV_KEY_HASH): Promise<boolean> {
  if (!secretTriggerEnabled(hash) || !input) return false;
  const got = await sha256Hex(input.trim());
  // Compare every character, so the time taken says nothing about where a wrong key first differs.
  let diff = got.length ^ hash.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ hash.charCodeAt(i % hash.length);
  return diff === 0;
}
/** Mark this save as the owner's (after the key checked out, or in a dev build). */
export function unlockOwner(s: GameState) { s.isDeveloperOwner = true; }
export function lockOwner(s: GameState) { s.isDeveloperOwner = false; if (s.enforcer) s.enforcer.overdrive = false; }

/** Counts crest taps: returns true on the seventh inside the window. */
export function secretTapCounter(need = SECRET_TAPS, windowMs = SECRET_TAP_WINDOW_MS) {
  let taps: number[] = [];
  return (now: number): boolean => {
    taps = [...taps.filter((t) => now - t < windowMs), now];
    if (taps.length < need) return false;
    taps = [];
    return true;
  };
}
