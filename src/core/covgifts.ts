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

export type GiftId = 'muster' | 'assist' | 'kraken' | 'beacon' | 'donate';
export interface CovGift { id: GiftId; name: string; have: number; need: number; grants: Grant[]; claimed: boolean; ready: boolean }

export const GIFT_ASSISTS = 10;
export const GIFT_DONATIONS = 3;
const today = (s: GameState) => Math.floor(s.now / DAY);
const claimedToday = (s: GameState) => (s.covenant.gifts?.day === today(s) ? s.covenant.gifts.claimed : []);

/** Today's three gifts, with progress. Empty when the commander sails alone. */
export function covGifts(s: GameState): CovGift[] {
  // A member of a real Covenant (s.pact, the game server's) earns the same gifts as one in an NPC Covenant.
  const c = s.covenant; if (!c || (!c.id && !s.pact?.id)) return [];
  const o = Math.max(1, magmaCoreLevel(s)), d = today(s), got = claimedToday(s);
  const assists = c.assist.day === d ? c.assist.count : 0, gave = c.donations.day === d ? c.donations.count : 0;
  const list: Omit<CovGift, 'claimed' | 'ready'>[] = [
    { id: 'muster', name: 'Muster Chest', have: 1, need: 1, grants: [{ type: 'crystals', amount: 20 }, { type: 'acceleratorMinutes', amount: 15 }] },
    { id: 'assist', name: 'Assist Chest', have: Math.min(assists, GIFT_ASSISTS), need: Math.min(GIFT_ASSISTS, ASSISTS_PER_DAY), grants: [{ type: 'resources', bag: { obsidian: 500 * o, ventgas: 500 * o } }, { type: 'acceleratorMinutes', amount: 20 }] },
    // Bonus chests: a Kraken / boss rally won today, and a major pack claimed today (offline: the commander's own;
    // gifts from other real members' rallies and packs come from the game server).
    { id: 'kraken', name: 'Kraken Rally Chest', have: Math.min(1, Math.max(0, (s.stats.rallies ?? 0) - (s.daily.day === d ? s.daily.base.rallies ?? 0 : s.stats.rallies ?? 0))), need: 1, grants: [{ type: 'crystals', amount: 40 }, { type: 'combatManuals', amount: 4 }, { type: 'batteryCells', amount: 2 }] },
    { id: 'beacon', name: 'Supply Beacon Chest', have: Math.min(1, s.purchases.filter((p) => Math.floor(p.at / DAY) === d).length), need: 1, grants: [{ type: 'acceleratorMinutes', amount: 30 }, { type: 'crystals', amount: 20 }, { type: 'batteryCells', amount: 1 }] },
    { id: 'donate', name: 'Tech Donation Chest', have: Math.min(gave, GIFT_DONATIONS), need: GIFT_DONATIONS, grants: [{ type: 'crystals', amount: 30 }, { type: 'combatManuals', amount: 2 }] },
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
