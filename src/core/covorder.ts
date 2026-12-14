/**
 * The Covenant's charter: the five tier titles, the eight Warlord Badges, the Warlord's lock switches and the
 * Covenant Flags. One plain object (CovOrder) holds it all. Offline play keeps it on the save
 * (`s.covenant.order`); server mode keeps it on the Nakama group's metadata (server/src/social.ts). Both run the
 * same rules from this file, so the client, the offline game and the server can never disagree.
 *
 * Player-facing copy never shows the internal level numbers: a tier is always shown by its title.
 */
import { cleanChat, validName } from './moderation';
import type { GameState } from './state';

export type TierLevel = 1 | 2 | 3 | 4 | 5;
export const TIER_LEVELS: readonly TierLevel[] = [1, 2, 3, 4, 5];
/** The Warlord leads the Covenant (tier 5); Admirals (tier 4) are the officers who place structures and pins. */
export const WARLORD: TierLevel = 5;
export const OFFICER_TIER: TierLevel = 4;
/** Default titles, lowest first: [singular, plural]. */
export const DEFAULT_TITLES: readonly [string, string][] = [['Recruit', 'Recruits'], ['Officer', 'Officers'], ['Commander', 'Commanders'], ['Admiral', 'Admirals'], ['Warlord', 'Warlord']];
export const TITLE_MAX = 16;

// ---------------- Badges ----------------
export type BadgeStat = 'march' | 'attack' | 'dredge' | 'defense' | 'rally' | 'charge' | 'yield' | 'scout';
export type BadgeId = 'bravery' | 'priceless' | 'dredger' | 'ironhull' | 'vanguard' | 'runner' | 'relic' | 'silent';
export interface BadgeDef { id: BadgeId; name: string; stat: BadgeStat; pct: number; label: string; color: string; icon: string }
export const BADGES: readonly BadgeDef[] = [
  { id: 'bravery', name: 'Bravery', stat: 'march', pct: 10, label: 'March Speed', color: '#22d3ee', icon: 'M4 14c4-1 6-5 8-10 2 5 4 9 8 10-3 1-5 3-8 7-3-4-5-6-8-7z' },
  { id: 'priceless', name: 'Priceless In Battle', stat: 'attack', pct: 25, label: 'Attack', color: '#9b6bff', icon: 'M5 19L19 5M14 5h5v5M5 5l5 5M5 14v5h5' },
  { id: 'dredger', name: 'Deep Dredger', stat: 'dredge', pct: 15, label: 'Dredging Speed', color: '#34f5a4', icon: 'M12 3v9M7 8l5 4 5-4M5 14h14l-2 6H7z' },
  { id: 'ironhull', name: 'Iron Hull', stat: 'defense', pct: 15, label: 'Defense', color: '#7dd3fc', icon: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 11h6M9 14h6' },
  { id: 'vanguard', name: 'Abyssal Vanguard', stat: 'rally', pct: 15, label: 'Rally Damage', color: '#a78bfa', icon: 'M12 3l2.4 5 5.6.6-4.2 3.8 1.2 5.6L12 15.2 7 18l1.2-5.6L4 8.6 9.6 8z' },
  { id: 'runner', name: 'Trench Runner', stat: 'charge', pct: 15, label: 'Oxygen Recovery', color: '#38bdf8', icon: 'M13 2L5 13h6l-1 9 8-11h-6z' },
  { id: 'relic', name: 'Relic Keeper', stat: 'yield', pct: 15, label: 'Resource Yield', color: '#5eead4', icon: 'M12 2l7 6-7 14-7-14zM5 8h14M9 8l3 14 3-14' },
  { id: 'silent', name: 'Silent Tide', stat: 'scout', pct: 15, label: 'Scout Speed', color: '#c4b5fd', icon: 'M3 12c3-4 6-4 9 0s6 4 9 0M3 17c3-4 6-4 9 0s6 4 9 0M12 7a2 2 0 1 0 0-.1' },
];
export const BADGE_BY_ID = Object.fromEntries(BADGES.map((b) => [b.id, b])) as Record<BadgeId, BadgeDef>;
/** One holder per badge at a time, and no member carries more than two. */
export const BADGES_PER_MEMBER = 2;

// ---------------- Locks ----------------
export type LockId = 'disband' | 'rename' | 'titles' | 'members' | 'recruit' | 'notices' | 'war';
export const LOCKS: readonly { id: LockId; name: string; locked: string }[] = [
  { id: 'disband', name: 'Covenant Disbanding', locked: 'Disbanding is locked by the Warlord' },
  { id: 'rename', name: 'Name, Tag & Flag', locked: 'Name, tag and flag changes are locked by the Warlord' },
  { id: 'titles', name: 'Tier Titles', locked: 'Tier title edits are locked by the Warlord' },
  { id: 'members', name: 'Promotions & Removals', locked: 'Promotions, demotions and removals are locked by the Warlord' },
  { id: 'recruit', name: 'Invites & Recruitment', locked: 'This Covenant is not recruiting right now' },
  { id: 'notices', name: 'Notices, Pins & Rallies', locked: 'Notices, map pins and rallies are locked by the Warlord' },
  { id: 'war', name: 'War, Crucible & Gifts', locked: 'War, Crucible and gift actions are locked by the Warlord' },
];
export const LOCK_BY_ID = Object.fromEntries(LOCKS.map((l) => [l.id, l])) as Record<LockId, (typeof LOCKS)[number]>;

// ---------------- Flags ----------------
export type FlagTier = 1 | 2 | 3;
export type TeamKey = 'gifts' | 'surge' | 'rallies' | 'honor' | 'directive';
export interface FlagDef { id: number; name: string; tier: FlagTier; art: string; goal?: { key: TeamKey; need: number; label: string } }
const f = (id: number, name: string, tier: FlagTier, goal?: FlagDef['goal']): FlagDef => ({ id, name, tier, art: `flags/flag_${String(id).padStart(2, '0')}`, goal });
export const FLAGS: readonly FlagDef[] = [
  f(1, 'Crowned Trident', 1), f(2, 'Kraken’s Maw', 1), f(3, 'Leviathan Crest', 1), f(4, 'Iron Harpoons', 1), f(5, 'Sunken Citadel', 1),
  f(6, 'Abyssal Star', 2, { key: 'gifts', need: 60, label: 'Covenant Gifts claimed' }),
  f(7, 'Chained Anchor', 2, { key: 'rallies', need: 25, label: 'Kraken rallies won' }),
  f(8, 'Deep Serpent', 2, { key: 'honor', need: 20000, label: 'Honor earned together' }),
  f(9, 'Trident Vanguard', 2, { key: 'directive', need: 15, label: 'Trench Directive pods opened' }),
  f(10, 'Abyssal Eye', 2, { key: 'surge', need: 200000, label: 'Benthic Surge score' }),
  f(11, 'Sovereign Crown', 3), f(12, 'Golden Leviathan', 3), f(13, 'Grand Admiral’s Shield', 3), f(14, 'Abyssal Phoenix', 3), f(15, 'Sovereign Citadel', 3),
];
export const FLAG_BY_ID = Object.fromEntries(FLAGS.map((x) => [x.id, x])) as Record<number, FlagDef>;
export const PRESTIGE_FLAGS = FLAGS.filter((x) => x.tier === 3).map((x) => x.id);

export interface CovOrder {
  /** Tier titles, lowest first: [singular, plural]. */
  titles: [string, string][];
  locks: Partial<Record<LockId, boolean>>;
  /** Member id → tier (the Warlord is never stored here: the leader is always tier 5). */
  tiers: Record<string, TierLevel>;
  /** Member id → badges the Warlord assigned. */
  badges: Record<string, BadgeId[]>;
  /** The equipped flag. */
  flag: number;
  /** Prestige flags (11–15) chosen with CvC #1 picks. */
  prestige: number[];
  /** Unspent picks: one per #1 finish in the Battle Of The Abyss, while prestige flags are left to choose. */
  picks: number;
  /** #1 finishes so far (each one is credited once, by its battle id). */
  wins: string[];
  /** Team score toward the tier-2 flags. */
  team: Partial<Record<TeamKey, number>>;
  /** The Warlord's pinned announcement, shown at the top of the Covenant screen (empty when none). */
  notice?: { text: string; at: number };
  /** Who may do what: the lowest tier allowed for each leadership action (officers, tier 4, when absent). */
  perms?: Partial<Record<PermId, TierLevel>>;
  /** Server mode: Accords with other real Covenants, by tag (Neutral when absent). */
  accords?: Record<string, 'allied' | 'truce' | 'hostile'>;
}
export type PermId = 'build' | 'pins' | 'hunt' | 'repair' | 'hadal';
export const PERMS: { id: PermId; name: string }[] = [
  { id: 'build', name: 'Raise and dismantle territory structures' }, { id: 'pins', name: 'Drop and clear Tactical Pins' },
  { id: 'hunt', name: 'Call an Abyssal Hunt at the Lure' }, { id: 'repair', name: 'Repair burned Sonar Pylons' }, { id: 'hadal', name: 'Register for the Hadal War' },
];
export const PERM_DEFAULT: TierLevel = 4;
/** The lowest tier allowed to take a leadership action. */
export const permTier = (o: CovOrder | null | undefined, id: PermId): TierLevel => o?.perms?.[id] ?? PERM_DEFAULT;
/** The Warlord sets the lowest tier for an action (2 to 5; 5 = the Warlord alone). */
export function setPerm(o: CovOrder, id: unknown, tier: unknown): Res {
  if (!PERMS.some((p) => p.id === id)) return no('Unknown permission');
  const t = Number(tier);
  if (![2, 3, 4, 5].includes(t)) return no('Pick a tier from 2 to 5');
  const p = { ...(o.perms ?? {}) };
  if (t === PERM_DEFAULT) delete p[id as PermId]; else p[id as PermId] = t as TierLevel;
  if (Object.keys(p).length) o.perms = p; else delete o.perms;
  return OK;
}
export const newOrder = (): CovOrder => ({ titles: DEFAULT_TITLES.map((t) => [t[0], t[1]] as [string, string]), locks: {}, tiers: {}, badges: {}, flag: 1, prestige: [], picks: 0, wins: [], team: {} });

/** Bring a stored charter (save file or group metadata) to the current shape, dropping anything malformed. */
export function normalizeOrder(raw: unknown): CovOrder {
  const o = newOrder();
  if (!raw || typeof raw !== 'object') return o;
  const r = raw as Partial<CovOrder>;
  if (Array.isArray(r.titles)) r.titles.slice(0, 5).forEach((t, i) => { if (Array.isArray(t) && typeof t[0] === 'string' && typeof t[1] === 'string' && t[0].trim() && t[1].trim()) o.titles[i] = [t[0].slice(0, TITLE_MAX), t[1].slice(0, TITLE_MAX)]; });
  for (const l of LOCKS) if (r.locks?.[l.id]) o.locks[l.id] = true;
  for (const [k, v] of Object.entries(r.tiers ?? {})) if ([1, 2, 3, 4].includes(v as number)) o.tiers[k] = v as TierLevel;
  for (const [k, v] of Object.entries(r.badges ?? {})) { const list = (Array.isArray(v) ? v : []).filter((b): b is BadgeId => b in BADGE_BY_ID).slice(0, BADGES_PER_MEMBER); if (list.length) o.badges[k] = list; }
  o.prestige = [...new Set((r.prestige ?? []).filter((x) => PRESTIGE_FLAGS.includes(x)))];
  o.picks = Math.max(0, Math.min(PRESTIGE_FLAGS.length - o.prestige.length, Math.floor(Number(r.picks) || 0)));
  o.wins = (r.wins ?? []).filter((x) => typeof x === 'string').slice(-20);
  for (const k of ['gifts', 'surge', 'rallies', 'honor', 'directive'] as TeamKey[]) { const n = Number(r.team?.[k]); if (n > 0 && Number.isFinite(n)) o.team[k] = Math.floor(n); }
  o.flag = typeof r.flag === 'number' && flagUnlocked({ ...o, flag: 1 }, r.flag) ? r.flag : 1;
  if (r.accords && typeof r.accords === 'object') { const a: Record<string, 'allied' | 'truce' | 'hostile'> = {}; for (const [k, v] of Object.entries(r.accords).slice(0, 60)) if (/^[A-Za-z0-9]{1,5}$/.test(k) && (v === 'allied' || v === 'truce' || v === 'hostile')) a[k] = v; if (Object.keys(a).length) o.accords = a; }
  if (r.perms && typeof r.perms === 'object') { const p: Partial<Record<PermId, TierLevel>> = {}; for (const x of PERMS) { const v = Number((r.perms as Record<string, unknown>)[x.id]); if ([2, 3, 5].includes(v)) p[x.id] = v as TierLevel; } if (Object.keys(p).length) o.perms = p; }
  if (r.notice && typeof r.notice.text === 'string' && r.notice.text.trim()) { const t = cleanChat(r.notice.text.slice(0, NOTICE_MAX)); if (t) o.notice = { text: t, at: Number(r.notice.at) || 0 }; }
  return o;
}
/** A real Covenant's Accord with another real Covenant's tag; Neutral clears it. Never with your own tag. */
export function setAccordReal(o: CovOrder, ownTag: string, tag: unknown, accord: unknown): Res {
  if (typeof tag !== 'string' || !/^[A-Za-z0-9]{1,5}$/.test(tag)) return no('Unknown Covenant');
  if (tag.toUpperCase() === ownTag.toUpperCase()) return no('That is your own Covenant');
  if (accord !== 'allied' && accord !== 'truce' && accord !== 'hostile' && accord !== 'neutral') return no('Unknown accord');
  const a = { ...(o.accords ?? {}) };
  if (accord === 'neutral') delete a[tag]; else a[tag] = accord;
  if (Object.keys(a).length > 60) return no('Too many Accords: set some back to Neutral');
  if (Object.keys(a).length) o.accords = a; else delete o.accords;
  return { ok: true };
}
/** The pinned announcement: at most NOTICE_MAX characters, filtered like chat; empty text takes it down. */
export const NOTICE_MAX = 200;
export function setNotice(o: CovOrder, raw: unknown, now: number): Res {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) { delete o.notice; return { ok: true }; }
  if (text.length > NOTICE_MAX) return no(`Keep it under ${NOTICE_MAX} characters`);
  const t = cleanChat(text);
  if (!t) return no('That announcement cannot be posted');
  o.notice = { text: t, at: now };
  return { ok: true };
}

export type Res = { ok: true } | { ok: false; reason: string };
const OK: Res = { ok: true };
const no = (reason: string): Res => ({ ok: false, reason });
export const locked = (o: CovOrder | null | undefined, id: LockId) => !!o?.locks[id];
export const lockReason = (id: LockId) => LOCK_BY_ID[id].locked;
/** Guard for an action covered by a lock: null when it may go ahead. */
export const lockCheck = (o: CovOrder | null | undefined, id: LockId): string | null => (locked(o, id) ? lockReason(id) : null);

export const titleOf = (o: CovOrder | null | undefined, tier: TierLevel, plural = false) => (o?.titles[tier - 1] ?? DEFAULT_TITLES[tier - 1])[plural ? 1 : 0];

/** Edit the five titles: each 1–16 characters, clean, and no two alike. */
export function setTitles(o: CovOrder, titles: [string, string][]): Res {
  const why = lockCheck(o, 'titles'); if (why) return no(why);
  if (!Array.isArray(titles) || titles.length !== 5) return no('Name all five tiers');
  const out: [string, string][] = [];
  for (let i = 0; i < 5; i++) {
    const pair = titles[i] ?? ['', ''];
    const one = validName(pair[0], 1, TITLE_MAX), many = validName(pair[1] || pair[0], 1, TITLE_MAX);
    if (!one.ok) return no(`${DEFAULT_TITLES[i][0]} title: ${one.reason}`);
    if (!many.ok) return no(`${DEFAULT_TITLES[i][1]} title: ${many.reason}`);
    out.push([one.value, many.value]);
  }
  if (new Set(out.map((t) => t[0].toLowerCase())).size < 5) return no('Each tier needs its own title');
  o.titles = out;
  return OK;
}

/** Turn one lock on or off (the caller has already checked the Warlord). */
export function setLock(o: CovOrder, id: LockId, on: boolean): Res {
  if (!(id in LOCK_BY_ID)) return no('Unknown lock');
  if (on) o.locks[id] = true; else delete o.locks[id];
  return OK;
}

/** Place a member on tier 1–4 (only the Warlord holds tier 5). */
export function setTier(o: CovOrder, member: string, tier: number): Res {
  const why = lockCheck(o, 'members'); if (why) return no(why);
  if (![1, 2, 3, 4].includes(tier)) return no('Choose a tier below the Warlord');
  if (tier === 1) delete o.tiers[member]; else o.tiers[member] = tier as TierLevel;
  return OK;
}
export const tierOfMember = (o: CovOrder | null | undefined, member: string, leader: boolean): TierLevel => (leader ? WARLORD : o?.tiers[member] ?? 1);

/** Give a badge to a member or take it back. A badge has one holder: giving it moves it. */
export function setBadge(o: CovOrder, member: string, badge: BadgeId, on: boolean): Res {
  if (!(badge in BADGE_BY_ID)) return no('Unknown badge');
  const mine = o.badges[member] ?? [];
  if (!on) { const left = mine.filter((b) => b !== badge); if (left.length) o.badges[member] = left; else delete o.badges[member]; return OK; }
  if (mine.includes(badge)) return OK;
  if (mine.length >= BADGES_PER_MEMBER) return no(`A member can hold ${BADGES_PER_MEMBER} badges at most`);
  for (const [k, list] of Object.entries(o.badges)) if (list.includes(badge)) { const left = list.filter((b) => b !== badge); if (left.length) o.badges[k] = left; else delete o.badges[k]; }
  o.badges[member] = [...(o.badges[member] ?? []), badge];
  return OK;
}
export const badgesOf = (o: CovOrder | null | undefined, member: string): BadgeId[] => o?.badges[member] ?? [];
/** A member who leaves takes no tier or badge along. */
export function forget(o: CovOrder, member: string) { delete o.tiers[member]; delete o.badges[member]; }

// ---------------- Flags ----------------
export const teamScore = (o: CovOrder, k: TeamKey) => o.team[k] ?? 0;
export function flagUnlocked(o: CovOrder, id: number): boolean {
  const d = FLAG_BY_ID[id];
  if (!d) return false;
  if (d.tier === 1) return true;
  if (d.tier === 2) return teamScore(o, d.goal!.key) >= d.goal!.need;
  return o.prestige.includes(id);
}
/** Progress toward a tier-2 flag, 0..1. */
export const flagProgress = (o: CovOrder, id: number) => { const g = FLAG_BY_ID[id]?.goal; return g ? Math.min(1, teamScore(o, g.key) / g.need) : 1; };
export function equipFlag(o: CovOrder, id: number): Res {
  const why = lockCheck(o, 'rename'); if (why) return no(why);
  if (!flagUnlocked(o, id)) return no('That flag is still locked');
  o.flag = id;
  return OK;
}
/** A #1 finish in the Battle Of The Abyss: one pick, credited once per battle, while prestige flags remain. */
export function creditWin(o: CovOrder, battleId: string): boolean {
  if (o.wins.includes(battleId)) return false;
  o.wins = [...o.wins, battleId].slice(-20);
  if (o.prestige.length + o.picks < PRESTIGE_FLAGS.length) { o.picks++; return true; }
  return false;
}
/** Spend a pick on one prestige flag: it stays unlocked for good. */
export function pickFlag(o: CovOrder, id: number): Res {
  if (!PRESTIGE_FLAGS.includes(id)) return no('Picks unlock the five prestige flags');
  if (o.prestige.includes(id)) return no('Your Covenant already flies that flag');
  if (o.picks < 1) return no('Finish first in the Battle Of The Abyss to earn a pick');
  o.picks--; o.prestige = [...o.prestige, id];
  return OK;
}
export function addTeam(o: CovOrder, k: TeamKey, n: number) { if (n > 0 && Number.isFinite(n)) o.team[k] = Math.floor(teamScore(o, k) + n); }

// ---------------- Your own badges ----------------
/** The badges you hold: the server copies them onto your save (`covBadges`); offline they live in your charter. */
export function myBadges(s: GameState): BadgeId[] {
  if (s.pact?.id) return (s.covBadges ?? []).filter((b) => b in BADGE_BY_ID);
  return s.covenant?.id ? badgesOf(s.covenant.order, 'you') : [];
}
/** Your badge bonus for one stat, in percent (0 without a badge or outside a Covenant). */
export const badgePct = (s: GameState, stat: BadgeStat) => myBadges(s).reduce((a, b) => a + (BADGE_BY_ID[b].stat === stat ? BADGE_BY_ID[b].pct : 0), 0);

// ---------------- Badge privacy ----------------
/**
 * Badges are Covenant business: only members of the holder's own Covenant may see them. Every screen that draws a
 * badge for someone other than you asks this first, with the Covenant ids of the viewer and of the holder.
 */
export const badgesVisible = (viewerCov: string | null | undefined, holderCov: string | null | undefined) => !!viewerCov && !!holderCov && viewerCov === holderCov;
