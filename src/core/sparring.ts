/**
 * Shared hero training: the Sparring Deck. Up to three recruited heroes train together; each earns hero XP every
 * hour, faster the more of them spar (+25% each extra partner), banked for up to 12 hours and claimed by the player.
 * Sparring never lifts a hero past three levels below your best commander (the mentor; at least level 5), so it helps
 * heroes who have fallen behind catch up rather than replacing Combat Manuals at the top.
 */
import { heroXpNeed } from '../data/heroes';
import { heroLevelCap, isRecruited } from './heroes';
import type { GameState } from './state';

export const SPAR_SLOTS = 3, SPAR_XP_PER_HOUR = 400, SPAR_PARTNER_BONUS = 0.25, SPAR_BANK_HOURS = 12, SPAR_MENTOR_GAP = 3;
const HOUR = 3_600_000;
export interface Sparring { heroes: string[]; since: number }
export const sparring = (s: GameState): Sparring => (s.sparring ??= { heroes: [], since: s.now });

/** The level sparring can raise a hero to: three below the highest-level recruited hero. */
export const mentorLevel = (s: GameState) => Math.max(0, ...Object.values(s.heroes).filter((h) => h && isRecruited(h)).map((h) => h.level));
export const SPAR_MIN_CAP = 5;
export const sparCap = (s: GameState) => Math.max(SPAR_MIN_CAP, mentorLevel(s) - SPAR_MENTOR_GAP);
const rate = (n: number) => Math.round(SPAR_XP_PER_HOUR * (1 + SPAR_PARTNER_BONUS * Math.max(0, n - 1)));
/** XP waiting for each sparring hero (the same for all of them). */
export function sparBanked(s: GameState): number {
  const sp = sparring(s), n = sp.heroes.length;
  if (!n) return 0;
  const hours = Math.min(SPAR_BANK_HOURS, Math.max(0, (s.now - sp.since) / HOUR));
  return Math.floor(hours * rate(n));
}

/** Claim the banked XP into every sparring hero (up to the mentor cap), then keep sparring. */
export function claimSparring(s: GameState): { ok: true; levels: number } | { ok: false; reason: string } {
  const sp = sparring(s), xp = sparBanked(s);
  if (!sp.heroes.length) return { ok: false, reason: 'Nobody is sparring' };
  if (xp <= 0) return { ok: false, reason: 'Nothing to claim yet' };
  const cap = sparCap(s);
  let levels = 0;
  for (const id of sp.heroes) {
    const h = s.heroes[id];
    if (!h || !isRecruited(h)) continue;
    const top = Math.min(cap, heroLevelCap(h));
    if (h.level >= top) continue;
    h.xp = (h.xp ?? 0) + xp;
    while (h.level < top && h.xp >= heroXpNeed(h.level)) { h.xp -= heroXpNeed(h.level); h.level++; levels++; }
    if (h.level >= top) h.xp = Math.min(h.xp, heroXpNeed(h.level) - 1);
  }
  sp.since = s.now;
  return { ok: true, levels };
}

/** Choose who spars (claims what is banked first, so nothing is lost by changing partners). */
export function setSparring(s: GameState, ids: string[]): { ok: true } | { ok: false; reason: string } {
  const pick = [...new Set(ids)].filter((id) => isRecruited(s.heroes[id]));
  if (pick.length !== new Set(ids).size) return { ok: false, reason: 'Only recruited heroes can spar' };
  if (pick.length > SPAR_SLOTS) return { ok: false, reason: `At most ${SPAR_SLOTS} heroes spar together` };
  if (sparBanked(s) > 0) claimSparring(s);
  const sp = sparring(s);
  sp.heroes = pick; sp.since = s.now;
  return { ok: true };
}
