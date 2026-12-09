/**
 * The 5-Day Trench Directive: a recurring server-wide point race. Each UTC day is one phase; points come from the
 * progress that phase rewards, read from your own state (so the client and the game server agree), and each phase
 * has three supply pods any commander reaches through normal play. Daily Top-100 boards, and the 5-day total on
 * Individual and Covenant boards, pay out by mail: Apex BioTags, Abyssal Pearls and the Directive Vanguard
 * Portrait Frame. Online the boards are real (server/src/directive.ts); offline a field of rival commanders scores.
 */
import { teamCredit } from '../covenant';
import { HEROES } from '../../data/heroes';
import type { Grant } from '../../monetization/catalog';
import { DAY, dayIndex, type GameState } from '../state';
import { exp } from '../expstate';
import { rigScore } from './pressureRig';
import { systems, type DirectiveState } from './state';

export const PHASES = [
  { name: 'Dome Reinforcement', short: 'Dome', text: 'Dome module and Magma Core upgrades, Construction Hydro-Accelerators', color: '#38d6ff' },
  { name: 'Roster & Symbiont Readiness', short: 'Roster', text: 'Spending BioTags, Combat Manuals and Nutrient Slurry', color: '#a78bfa' },
  { name: 'Fleet & Crew Mobilization', short: 'Fleet', text: 'Training Hullguards, Spearheads, Divers and Goliaths; upgrading the Drydock', color: '#4f8dff' },
  { name: 'Deep-Tech & Rig Calibration', short: 'Deep-Tech', text: 'Tech Lab research, Pressure Rig upgrades and Trench Isotope refining', color: '#2dd4bf' },
  { name: 'Trench Leviathan Cull', short: 'Cull', text: 'Hunting Sea Monsters and Trench Krakens, clearing Deep Trench stages', color: '#34d399' },
] as const;
/** Points per unit of progress, phase by phase (shown on the Directive screen). */
export const POINTS = [
  [['Building level', 20], ['Magma Core level', 60], ['Hydro-Accelerator minute', 2]],
  [['BioTag spent', 4], ['Combat Manual spent', 1], ['Nutrient Slurry spent', 3]],
  [['Crew trained', 1], ['Drydock level', 40]],
  [['Research level', 40], ['Rig level', 25], ['Isotope level', 15]],
  [['Sea Monster hunted', 60], ['Trench Kraken felled', 200], ['Deep Trench stage', 25]],
] as const;
export const PODS = [[150, 500, 1200], [150, 500, 1200], [300, 1000, 2500], [120, 400, 1000], [150, 500, 1200]];
export const phaseOf = (day: number) => ((day % 5) + 5) % 5;
export const cycleOf = (day: number) => Math.floor(day / 5);
export const directive = (s: GameState): DirectiveState => systems(s).directive;

const plotLevels = (s: GameState) => Object.values(s.plots).reduce((a, p) => a + (p.building ? p.level : 0), 0);
const levelOf = (s: GameState, id: string) => Object.values(s.plots).reduce((a, p) => (p.building === id ? Math.max(a, p.level) : a), 0);
/** The phase's meter: a running total of its kind of progress. Points today = meter now - meter at 00:00. */
export function meter(s: GameState, phase: number): number {
  const d = directive(s), sp = d.spent;
  switch (phase) {
    case 0: return plotLevels(s) * 20 + levelOf(s, 'magmacore') * 60 + sp.accel * 2;
    case 1: return sp.bio * 4 + sp.manuals + sp.slurry * 3;
    case 2: return (s.stats.troopsTrained ?? 0) + levelOf(s, 'subdock') * 40;
    case 3: { const r = rigScore(s); return Object.values(s.research).reduce((a, n) => a + n, 0) * 40 + r.rig * 25 + r.iso * 15; }
    default: return (s.stats.monstersKilled ?? 0) * 60 + (s.stats.rallies ?? 0) * 200 + (s.sublevel ? exp(s).stage : 0) * 25;
  }
}

/** What a command spent, read before and after it runs (commands.ts calls these). */
export interface SpendSnap { accel: number; bio: number; manuals: number; slurry: number }
export const spendSnap = (s: GameState): SpendSnap => ({
  accel: s.acceleratorMinutes ?? 0, manuals: s.combatManuals ?? 0, slurry: s.materials?.nutrientSlurry ?? 0,
  bio: (s.universalSignatures ?? 0) + Object.values(s.heroes).reduce((a, h) => a + (h?.signatures ?? 0), 0),
});
export function noteSpend(s: GameState, before: SpendSnap) {
  if (!s.systems) return;
  const after = spendSnap(s), sp = directive(s).spent;
  for (const k of ['accel', 'bio', 'manuals', 'slurry'] as const) if (after[k] < before[k]) sp[k] += before[k] - after[k];
  syncDirective(s);
}

/** Roll the day / cycle over and bring today's points up to date. Runs on every tick and after every command. */
export function syncDirective(s: GameState) {
  if (!s.systems) return;
  const d = directive(s), day = dayIndex(s.now), c = cycleOf(day), ph = phaseOf(day);
  // Close the finished day (and cycle) first: their scores wait in the owed lists for the payout.
  if (d.day !== day && d.day >= 0 && !d.paidDays.includes(d.day)) d.owedDays = [...d.owedDays, { day: d.day, score: d.today }].slice(-5);
  if (d.cycle !== c && d.cycle >= 0 && !d.paidCycles.includes(d.cycle)) d.owedCycles = [...d.owedCycles, { cycle: d.cycle, total: d.scores.reduce((a, n) => a + n, 0) }].slice(-3);
  if (d.cycle !== c) { d.cycle = c; d.scores = [0, 0, 0, 0, 0]; }
  if (d.day !== day) { d.day = day; d.base = meter(s, ph); d.today = 0; d.pods = []; }
  d.today = Math.max(d.today, Math.round(meter(s, ph) - d.base));
  d.scores[ph] = d.today;
}
export const cycleTotal = (s: GameState) => directive(s).scores.reduce((a, n) => a + n, 0);
export const phaseEndsAt = (s: GameState) => (dayIndex(s.now) + 1) * DAY;
export const cycleEndsAt = (s: GameState) => (cycleOf(dayIndex(s.now)) + 1) * 5 * DAY;

// ---------------- Supply pods ----------------
export function podReward(phase: number, tier: number): Grant[] {
  const r: Grant[][] = [
    [{ type: 'acceleratorMinutes', amount: 30 }, { type: 'resources', bag: { obsidian: 4000, ventgas: 3000 } }, { type: 'tagDraw', rarity: 'rare', amount: 1 }],
    [{ type: 'acceleratorMinutes', amount: 60 }, { type: 'material', id: 'rigPlating', amount: 25 }, { type: 'combatManuals', amount: 30 }, { type: 'tagDraw', rarity: 'rare', amount: 2 }],
    [{ type: 'crystals', amount: 60 }, { type: 'material', id: 'schematics', amount: 3 }, { type: 'material', id: 'isotopeSlivers', amount: 30 }, { type: 'tagDraw', rarity: 'epic', amount: 2 }],
  ];
  const extra: Grant[] = phase === 1 ? [{ type: 'material', id: 'nutrientSlurry', amount: 40 }] : phase === 4 ? [{ type: 'material', id: 'helixSamples', amount: 4 }] : [];
  return [...r[tier], ...(tier === 2 ? extra : [])];
}
export function claimPod(s: GameState, tier: number): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  syncDirective(s);
  const d = directive(s), ph = phaseOf(dayIndex(s.now));
  if (!Number.isInteger(tier) || tier < 0 || tier > 2) return { ok: false, reason: 'Unknown pod' };
  if (d.pods.includes(tier)) return { ok: false, reason: 'Already claimed' };
  if (d.today < PODS[ph][tier]) return { ok: false, reason: `Needs ${PODS[ph][tier]} Directive Points today` };
  d.pods.push(tier); teamCredit(s, 'directive', 1);
  return { ok: true, grants: podReward(ph, tier) };
}

// ---------------- Rankings and payouts ----------------
const mythics = HEROES.filter((h) => h.rarity === 'mythic').map((h) => h.id);
const mythic = (k: number) => mythics[((k % mythics.length) + mythics.length) % mythics.length] ?? 'universal';
const tierFor = <T>(table: [number, T][], rank: number): T | null => { if (rank < 1) return null; for (const [max, v] of table) if (rank <= max) return v; return null; };
export const DAILY_PAYOUT: [number, Grant[]][] = [
  [1, [{ type: 'crystals', amount: 300 }, { type: 'blankTags', rarity: 'rare', amount: 3 }]],
  [3, [{ type: 'crystals', amount: 200 }, { type: 'blankTags', rarity: 'rare', amount: 2 }]],
  [10, [{ type: 'crystals', amount: 120 }, { type: 'blankTags', rarity: 'rare', amount: 1 }]],
  [50, [{ type: 'crystals', amount: 60 }]],
  [100, [{ type: 'crystals', amount: 30 }]],
];
export function cyclePayout(cycle: number, rank: number, total: number): Grant[] {
  const k = mythic(cycle);
  const t = tierFor<Grant[]>([
    [1, [{ type: 'bioSignatures', heroId: k, amount: 3 }, { type: 'pearls', amount: 300 }, { type: 'frame', id: 'directive' }]],
    [3, [{ type: 'bioSignatures', heroId: k, amount: 3 }, { type: 'pearls', amount: 200 }, { type: 'frame', id: 'directive' }]],
    [10, [{ type: 'bioSignatures', heroId: k, amount: 2 }, { type: 'pearls', amount: 120 }, { type: 'frame', id: 'directive' }]],
    [100, [{ type: 'bioSignatures', heroId: k, amount: 1 }, { type: 'pearls', amount: 60 }]],
  ], rank);
  return t ?? (total > 0 ? [{ type: 'pearls', amount: 20 }] : []);
}
export function covenantPayout(cycle: number, rank: number): Grant[] {
  const k = mythic(cycle + 1);
  return tierFor<Grant[]>([
    [1, [{ type: 'bioSignatures', heroId: k, amount: 3 }, { type: 'pearls', amount: 150 }]],
    [3, [{ type: 'bioSignatures', heroId: k, amount: 2 }, { type: 'pearls', amount: 100 }]],
    [10, [{ type: 'bioSignatures', heroId: k, amount: 1 }, { type: 'pearls', amount: 50 }]],
  ], rank) ?? [];
}
const mail = (s: GameState, id: string, title: string, body: string, grants: Grant[]) => {
  if (!grants.length) return;
  const inbox = (s.inbox ??= []);
  inbox.push({ id, title, body, grants, until: new Date(s.now + 7 * DAY).toISOString() });
  if (inbox.length > 20) inbox.splice(0, inbox.length - 20);
};
export function payDay(s: GameState, day: number, rank: number, score: number) {
  const d = directive(s);
  d.paidDays = [...d.paidDays, day].slice(-10);
  const g = tierFor(DAILY_PAYOUT, rank);
  if (g && score > 0) mail(s, `dir-day-${day}`, `Trench Directive: #${rank} in ${PHASES[phaseOf(day)].name}`, `You placed #${rank} on the daily Top-100 Sector board.`, g);
}
export function payCycle(s: GameState, cycle: number, rank: number, covRank: number, total: number) {
  const d = directive(s);
  d.paidCycles = [...d.paidCycles, cycle].slice(-6);
  d.history = [{ cycle, total, rank }, ...d.history].slice(0, 8);
  mail(s, `dir-cycle-${cycle}`, rank ? `Trench Directive: #${rank} over five days` : 'Trench Directive complete', rank ? `You finished #${rank} on the 5-day Individual board with ${total} points.` : `You scored ${total} points this Directive.`, cyclePayout(cycle, rank, total));
  mail(s, `dir-cov-${cycle}`, `Trench Directive: Covenant #${covRank}`, `Your Covenant finished #${covRank} on the 5-day Covenant board.`, covenantPayout(cycle, covRank));
}
/** Pay finished days and cycles. `rank` comes from the caller: the server's boards, or the offline rival field. */
export function settle(s: GameState, rank: { day: (day: number, score: number) => number; cycle: (cycle: number, total: number) => { solo: number; cov: number } }) {
  syncDirective(s);
  const d = directive(s);
  for (const o of d.owedDays) if (!d.paidDays.includes(o.day)) payDay(s, o.day, rank.day(o.day, o.score), o.score);
  for (const o of d.owedCycles) if (!d.paidCycles.includes(o.cycle)) { const r = rank.cycle(o.cycle, o.total); payCycle(s, o.cycle, r.solo, r.cov, o.total); }
  d.owedDays = []; d.owedCycles = [];
}

// ---------------- The offline rival field ----------------
function hash(key: string): number { let h = 2166136261; for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619); return h >>> 0; }
const h01 = (key: string) => (hash(key) % 100000) / 100000;
/** A rival's points on one day: most commanders reach the first pod, a few clear the third by far. */
export const rivalDay = (day: number, i: number) => Math.round(PODS[phaseOf(day)][2] * Math.pow(h01(`d${day}r${i}`), 2.2) * 2.4);
export const RIVALS = 150;
export function offlineDayRank(day: number, score: number) { let r = 1; for (let i = 0; i < RIVALS; i++) if (rivalDay(day, i) > score) r++; return r; }
export function offlineCycleRank(cycle: number, total: number, covTag: string) {
  let solo = 1;
  for (let i = 0; i < RIVALS; i++) { let t = 0; for (let k = 0; k < 5; k++) t += rivalDay(cycle * 5 + k, i); if (t > total) solo++; }
  let cov = 1;
  const mine = total * 6 + 5 * 1800 * 6 * h01(`c${cycle}${covTag}`);
  for (let j = 0; j < 12; j++) if (5 * 1800 * 12 * h01(`c${cycle}v${j}`) > mine) cov++;
  return { solo, cov };
}
/** Offline: settle against the rival field (online the server settles with the real boards). */
export function settleOffline(s: GameState) { settle(s, { day: offlineDayRank, cycle: (c, t) => offlineCycleRank(c, t, s.covenant?.tag ?? '') }); }
/** Today's offline Top board: the leading rivals plus you. */
export function offlineBoard(s: GameState): { rank: number; name: string; score: number; you: boolean }[] {
  const d = directive(s), day = dayIndex(s.now);
  const names = ['Brinehart', 'Coldhook', 'Fathom', 'Gloam', 'Keelson', 'Silt', 'Marrow', 'Rivet', 'Tidewright', 'Deepwell', 'Ashgrove', 'Kettle'];
  const rows = Array.from({ length: RIVALS }, (_, i) => ({ name: `${names[i % names.length]}-${(hash(`n${i}`) % 900) + 100}`, score: Math.round(rivalDay(day, i) * Math.min(1, (s.now - day * DAY) / DAY + 0.15)), you: false }));
  rows.push({ name: s.commander, score: d.today, you: true });
  return rows.sort((a, b) => b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
}
