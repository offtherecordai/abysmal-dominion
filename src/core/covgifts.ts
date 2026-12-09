/**
 * Covenant Gifts: three free chests a day for being in a Covenant and taking part. Every member gets the same
 * chests for the same effort; none can be bought.
 */
import { ASSISTS_PER_DAY } from '../data/covenant';
import type { Grant } from '../monetization/catalog';
import { magmaCoreLevel } from './economy';
import { applyGrants } from './grants';
import { teamCredit } from './covenant';
import { DAY, log, type GameState } from './state';

export type GiftId = 'muster' | 'assist' | 'donate';
export interface CovGift { id: GiftId; name: string; have: number; need: number; grants: Grant[]; claimed: boolean; ready: boolean }

export const GIFT_ASSISTS = 10;
export const GIFT_DONATIONS = 3;
const today = (s: GameState) => Math.floor(s.now / DAY);
const claimedToday = (s: GameState) => (s.covenant.gifts?.day === today(s) ? s.covenant.gifts.claimed : []);

/** Today's three gifts, with progress. Empty when the commander sails alone. */
export function covGifts(s: GameState): CovGift[] {
  const c = s.covenant; if (!c?.id) return [];
  const o = Math.max(1, magmaCoreLevel(s)), d = today(s), got = claimedToday(s);
  const assists = c.assist.day === d ? c.assist.count : 0, gave = c.donations.day === d ? c.donations.count : 0;
  const list: Omit<CovGift, 'claimed' | 'ready'>[] = [
    { id: 'muster', name: 'Muster Chest', have: 1, need: 1, grants: [{ type: 'crystals', amount: 20 }, { type: 'acceleratorMinutes', amount: 15 }] },
    { id: 'assist', name: 'Assist Chest', have: Math.min(assists, GIFT_ASSISTS), need: Math.min(GIFT_ASSISTS, ASSISTS_PER_DAY), grants: [{ type: 'resources', bag: { obsidian: 500 * o, ventgas: 500 * o } }, { type: 'acceleratorMinutes', amount: 20 }] },
    { id: 'donate', name: 'Hullworks Chest', have: Math.min(gave, GIFT_DONATIONS), need: GIFT_DONATIONS, grants: [{ type: 'crystals', amount: 30 }, { type: 'combatManuals', amount: 2 }] },
  ];
  return list.map((g) => ({ ...g, claimed: got.includes(g.id), ready: g.have >= g.need && !got.includes(g.id) }));
}
export const giftsReady = (s: GameState) => covGifts(s).filter((g) => g.ready).length;

export function claimGift(s: GameState, id: string): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const g = covGifts(s).find((x) => x.id === id);
  if (!g) return { ok: false, reason: 'Join a Covenant first' };
  if (g.claimed) return { ok: false, reason: 'Already opened today' };
  if (!g.ready) return { ok: false, reason: 'Not earned yet' };
  s.covenant.gifts = { day: today(s), claimed: [...claimedToday(s), g.id] };
  applyGrants(s, g.grants);
  log(s, `Covenant gift opened: ${g.name}.`);
  teamCredit(s, 'gifts', 1);
  return { ok: true, grants: g.grants };
}
