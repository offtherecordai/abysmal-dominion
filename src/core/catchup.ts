/**
 * Stratum & Dome Milestones and the Re-Supply Catch-Up Crate.
 *
 *  - Milestones: one-time bulk rewards for reaching Sub-Level Push depths, Magma Core levels and Covenant standing
 *    (BioTags, Rig Plating and resource bundles). Read from the save, claimed by hand.
 *  - Re-Supply Crate: every command stamps `lastActiveAt`. A command after 24 hours or more of silence (the client
 *    sends one when the game opens) packs a crate for the returning commander, sized to the days away and to what
 *    hit them meanwhile (raids on the Home Dome, ambushed freighters): Hydro-Accelerators, Alloy, Ore and Gas,
 *    BioTags, and an 8-hour Ghost Veil to raise at once if they want a buffer.
 */
import type { Grant } from '../monetization/catalog';
import { applyGrants } from './grants';
import { magmaCoreLevel, productionPerHour } from './economy';
import { exp } from './expstate';
import { ops } from './ops/state';
import { DAY, HOUR, log, type GameState } from './state';
import { useVeil, veiled } from './veil';
import { loops } from './loopstate';
import { noteAway } from './loops';
import { depthText } from '../data/sublevel';

// ---------------- Milestones ----------------
export type MilestoneGroup = 'stratum' | 'dome' | 'covenant';
export const MILESTONE_GROUP_NAME: Record<MilestoneGroup, string> = { stratum: 'Sub-Level Push', dome: 'Magma Core', covenant: 'Covenant' };
export interface MilestoneDef { id: string; group: MilestoneGroup; name: string; need: number; reward: Grant[] }
const tags = (rarity: 'rare' | 'epic' | 'mythic', amount: number): Grant => ({ type: 'tagDraw', rarity, amount });
const plating = (amount: number): Grant => ({ type: 'material', id: 'rigPlating', amount });
const bag = (alloy: number, ore: number, gas: number): Grant => ({ type: 'resources', bag: { orichalcum: alloy, obsidian: ore, ventgas: gas } });
export const MILESTONES: MilestoneDef[] = [
  { id: 'st10', group: 'stratum', name: 'Sub-Level 1-10', need: 10, reward: [tags('rare', 3), bag(300, 6000, 4000)] },
  { id: 'st30', group: 'stratum', name: 'Sub-Level 2-10', need: 30, reward: [tags('epic', 1), plating(3), bag(800, 15000, 10000)] },
  { id: 'st60', group: 'stratum', name: 'Sub-Level 3-20', need: 60, reward: [tags('epic', 2), plating(6), bag(1500, 30000, 20000)] },
  { id: 'st100', group: 'stratum', name: 'Sub-Level 5-20', need: 100, reward: [tags('epic', 3), plating(10), bag(3000, 60000, 40000)] },
  { id: 'st150', group: 'stratum', name: 'Sub-Level 8-10', need: 150, reward: [tags('mythic', 1), plating(15), bag(5000, 100000, 70000)] },
  { id: 'mc5', group: 'dome', name: 'Magma Core Lv. 5', need: 5, reward: [tags('rare', 3), bag(400, 8000, 6000)] },
  { id: 'mc10', group: 'dome', name: 'Magma Core Lv. 10', need: 10, reward: [tags('epic', 1), plating(4), bag(1200, 20000, 15000)] },
  { id: 'mc15', group: 'dome', name: 'Magma Core Lv. 15', need: 15, reward: [tags('epic', 2), plating(8), bag(2500, 45000, 30000)] },
  { id: 'mc20', group: 'dome', name: 'Magma Core Lv. 20', need: 20, reward: [tags('epic', 3), plating(12), bag(4500, 80000, 55000)] },
  { id: 'mc25', group: 'dome', name: 'Magma Core Lv. 25', need: 25, reward: [tags('mythic', 1), plating(20), bag(8000, 140000, 90000)] },
  { id: 'cv_join', group: 'covenant', name: 'Join Covenant', need: 1, reward: [tags('rare', 2), bag(300, 5000, 3000)] },
  { id: 'cv150', group: 'covenant', name: 'Honor 150', need: 150, reward: [tags('epic', 1), plating(3)] },
  { id: 'cv600', group: 'covenant', name: 'Honor 600', need: 600, reward: [tags('epic', 2), plating(6), bag(1500, 25000, 15000)] },
  { id: 'cv2000', group: 'covenant', name: 'Covenant Honor', need: 2000, reward: [tags('epic', 3), plating(10), bag(3000, 50000, 30000)] },
];

/** Progress toward a milestone: what you have and what it asks. */
export function milestoneProgress(s: GameState, m: MilestoneDef): [number, number] {
  const have = m.group === 'stratum' ? exp(s).stage : m.group === 'dome' ? magmaCoreLevel(s)
    : m.id === 'cv_join' ? (s.covenant?.id ? 1 : 0) : (s.covenant?.id ? s.covenant.honor : 0);
  return [Math.min(have, m.need), m.need];
}
const claimedList = (s: GameState) => ((s.milestones ??= { claimed: [] }).claimed);
export const milestoneClaimed = (s: GameState, id: string) => claimedList(s).includes(id);
export const milestoneReady = (s: GameState, m: MilestoneDef) => !milestoneClaimed(s, m.id) && milestoneProgress(s, m)[0] >= m.need;
export const milestonesReady = (s: GameState) => MILESTONES.filter((m) => milestoneReady(s, m)).length;
/** Under each group, the depth the next stage reaches (for the Sub-Level line). */
export const stratumDepth = (stage: number) => depthText(Math.max(1, stage));

export function claimMilestone(s: GameState, id: string): { ok: true; reward: Grant[] } | { ok: false; reason: string } {
  const m = MILESTONES.find((x) => x.id === id);
  if (!m) return { ok: false, reason: 'Unknown milestone' };
  if (milestoneClaimed(s, id)) return { ok: false, reason: 'Already claimed' };
  if (!milestoneReady(s, m)) return { ok: false, reason: 'Not reached yet' };
  claimedList(s).push(id);
  applyGrants(s, m.reward);
  return { ok: true, reward: m.reward };
}

// ---------------- Re-Supply Catch-Up Crate ----------------
export const AWAY_MS = 24 * HOUR;
export interface ResupplyCrate { at: number; awayMs: number; raids: number; freighterRaids: number; grants: Grant[] }
/** The 8-hour Ghost Veil buffer every crate carries (raise it at once, or keep it). */
export const RESUPPLY_VEIL: Grant = { type: 'veil', tier: '8h', amount: 1 };

/** What a crate holds for this absence. */
export function crateFor(s: GameState, awayMs: number, raids: number, freighterRaids: number): Grant[] {
  const days = Math.min(7, Math.floor(awayMs / DAY)), hits = Math.min(4, raids + freighterRaids);
  const prod = productionPerHour(s), lv = Math.max(1, magmaCoreLevel(s));
  const hours = Math.min(24, 4 + 2 * days + 2 * hits);
  const res = (k: 'orichalcum' | 'obsidian' | 'ventgas', floor: number) => Math.round(Math.max(floor * lv, (prod[k] ?? 0) * hours) / 10) * 10;
  return [
    { type: 'acceleratorMinutes', amount: 60 + 30 * days + 30 * hits },
    { type: 'resources', bag: { orichalcum: res('orichalcum', 60), obsidian: res('obsidian', 1200), ventgas: res('ventgas', 900) } },
    { type: 'tagDraw', rarity: 'rare', amount: 2 + Math.min(3, days) },
    ...(hits || days >= 3 ? [{ type: 'tagDraw' as const, rarity: 'epic' as const, amount: 1 + Math.floor(hits / 2) }] : []),
  ];
}

/** Every command calls this first: a return after 24 hours away packs a crate. Then the stamp moves to now. */
export function noteActivity(s: GameState) {
  const last = s.lastActiveAt;
  // Auto-Dredge Pass: idle fleets kept working while the commander was away (half an hour or more).
  if (last && loops(s).auto.until > last) noteAway(s, last);
  if (last && s.now - last >= AWAY_MS && !s.resupply) {
    const raids = s.pvp.history.filter((h) => h.dir === 'in' && !h.won && !h.veil && h.at > last).length;
    const freighterRaids = (ops(s).freighter?.log ?? []).filter((e) => e.kind === 'raided' && e.at > last).length;
    const awayMs = s.now - last;
    s.resupply = { at: s.now, awayMs, raids, freighterRaids, grants: crateFor(s, awayMs, raids, freighterRaids) };
    log(s, `📦 Welcome back, Commander: a Re-Supply Catch-Up Crate is waiting (${Math.floor(awayMs / DAY)} day${awayMs >= 2 * DAY ? 's' : ''} away).`);
  }
  s.lastActiveAt = s.now;
}

/** Open the crate. `raiseVeil` puts its 8-hour Ghost Veil up at once (when no veil is up); otherwise it is kept. */
export function claimResupply(s: GameState, raiseVeil: boolean): { ok: true; veil: boolean } | { ok: false; reason: string } {
  const c = s.resupply;
  if (!c) return { ok: false, reason: 'No crate is waiting' };
  applyGrants(s, [...c.grants, RESUPPLY_VEIL]);
  s.resupply = null;
  let up = false;
  if (raiseVeil && !veiled(s)) up = useVeil(s, '8h').ok;
  return { ok: true, veil: up };
}
