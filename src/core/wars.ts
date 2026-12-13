/**
 * The two recurring wars in the Events hub.
 *
 * Covenant Showdown (CvC, weekly): your Covenant against one matched rival Covenant.
 *   Prep Days  Monday-Friday (UTC): points for building, Naval Academy research, training, Dredging and Sea Monsters.
 *   Battle Day Saturday: points for raids, rallies and captured strongholds (and the prep actions, at half value).
 *   The higher score at Sunday 00:00 UTC wins; a win gives the Warlord one prestige Covenant Flag pick.
 *
 * Trench vs Trench (SvS, monthly): your Trench against a rival Trench in the week of the month's last Sunday.
 *   Prep       Monday-Friday: a server-wide point race with daily personal and server milestone chests.
 *   Battle     that Sunday's Battle Of The Abyss: cross-trench teleports open, and the winning Trench's top leader is
 *              crowned Supreme Lord Abyss.
 *
 * Fellow members and the rival side are simulated from the clock (like the rest of the offline Covenant), so the
 * race moves while you are away and your own actions can swing it. Your points come from your stats.
 */
import { COVENANT_BY_ID, COVENANTS } from '../data/covenant';
import type { Grant } from '../monetization/catalog';
import { weekIdxOf, weekStart } from './calendar';
import { BATTLE_DURATION, BATTLE_OFFSET, LORD_TITLE } from './citadel';
import { creditCvcWin } from './covenant';
import { applyGrants } from './grants';
import { hash01 } from './mapgeo';
import { yourCovenantReigns } from './reign';
import { DAY, log, type GameState } from './state';
import type { StatKey } from '../data/content';

// ---------------- Scoring ----------------
export interface ScoreRule { stat: StatKey; pts: number; label: string; icon: string }
export const PREP_RULES: ScoreRule[] = [
  { stat: 'buildsCompleted', pts: 120, label: 'Dome upgrade', icon: 'act_build' },
  { stat: 'researchCompleted', pts: 150, label: 'Naval Academy research', icon: 'act_research' },
  { stat: 'troopsTrained', pts: 2, label: 'Sub trained', icon: 'act_defend' },
  { stat: 'dredges', pts: 80, label: 'Dredging run', icon: 'act_dredge' },
  { stat: 'monstersKilled', pts: 90, label: 'Sea Monster', icon: 'act_hunt' },
];
export const BATTLE_RULES: ScoreRule[] = [
  { stat: 'raidsWon', pts: 600, label: 'Raid won', icon: 'act_raid' },
  { stat: 'rallies', pts: 400, label: 'Rally', icon: 'act_rally' },
  { stat: 'cellsCaptured', pts: 500, label: 'Stronghold taken', icon: 'act_assault' },
];
type Snap = Partial<Record<StatKey, number>>;
const snap = (s: GameState): Snap => Object.fromEntries([...PREP_RULES, ...BATTLE_RULES].map((r) => [r.stat, s.stats[r.stat] ?? 0]));
const gain = (s: GameState, base: Snap | undefined, rules: ScoreRule[], mult = 1) =>
  base ? Math.round(rules.reduce((a, r) => a + Math.max(0, (s.stats[r.stat] ?? 0) - (base[r.stat] ?? 0)) * r.pts * mult, 0)) : 0;

export interface WarsState {
  cvc: { week: number; base?: Snap; battleBase?: Snap; got: number[]; settled: number; wins: number; last?: { week: number; won: boolean; ours: number; theirs: number; foe: string } };
  svs: { week: number; base?: Snap; dayBase?: Snap; day: number; got: string[]; settled: number; last?: { week: number; won: boolean; supreme: boolean } };
}
export const wars = (s: GameState): WarsState => (s.wars ??= { cvc: { week: -1, got: [], settled: -1, wins: 0 }, svs: { week: -1, day: -1, got: [], settled: -1 } });

// ---------------- Covenant Showdown (weekly) ----------------
export interface CvcWindow { week: number; startAt: number; battleAt: number; endAt: number; phase: 'prep' | 'battle'; day: number }
export function cvcWindow(t: number): CvcWindow {
  const week = weekIdxOf(t), startAt = weekStart(week), battleAt = startAt + 5 * DAY, endAt = startAt + 6 * DAY;
  // Sunday is the gap between Showdowns: show the next week's.
  if (t >= endAt) return { ...cvcWindow(startAt + 7 * DAY), phase: 'prep' };
  return { week, startAt, battleAt, endAt, phase: t >= battleAt ? 'battle' : 'prep', day: Math.min(5, Math.floor((t - startAt) / DAY)) };
}
export const cvcLive = (t: number) => { const w = cvcWindow(t); return t >= w.startAt && t < w.endAt; };
/** This week's matched rival Covenant (never your own). */
export function cvcFoe(s: GameState, week: number) {
  // A real Covenant fights a real one matched by the server; until one is matched there is no rival at all.
  if (s.pact?.id) { const r = s.cvcReal?.week === week ? s.cvcReal.foe : null; return r ? { id: 'real', tag: r.tag, name: r.name } : { id: '', tag: '—', name: 'Awaiting a rival Covenant' }; }
  const pool = COVENANTS.filter((c) => c.id !== s.covenant?.id);
  const c = pool[Math.floor(hash01(`cvc:${s.covenant?.id}:${week}`) * pool.length)] ?? pool[0];
  return { id: c.id, tag: c.tag, name: c.name };
}
export function cvcMine(s: GameState): number {
  const c = wars(s).cvc, w = cvcWindow(s.now);
  if (c.week !== w.week) return 0;
  return gain(s, c.base, PREP_RULES, 1) - (c.battleBase ? gain(s, c.battleBase, PREP_RULES, 0.5) : 0) + gain(s, c.battleBase, BATTLE_RULES);
}
/** The two Covenant totals right now: your members (simulated, rising through the week) plus you, against the rival. */
export function cvcScores(s: GameState, t = s.now): { ours: number; theirs: number; mine: number } {
  // A real Covenant: the real totals from the server's war board (your own points count at once).
  if (s.pact?.id) {
    const r = s.cvcReal, mine = cvcMine(s), w = cvcWindow(t);
    if (!r || r.week !== w.week) return { ours: mine, theirs: 0, mine };
    return { ours: r.ours - r.posted + mine, theirs: r.theirs, mine };
  }
  const w = cvcWindow(t), d = s.covenant?.id ? COVENANT_BY_ID[s.covenant.id] : undefined, members = Math.max(8, (d?.members ?? 20) - 1);
  const prog = Math.max(0, Math.min(1, (t - w.startAt) / (w.endAt - w.startAt)));
  const curve = prog * (0.85 + 0.15 * prog);
  const base = Math.round(members * 2600 * curve);
  const f = 0.86 + hash01(`cvcf:${s.covenant?.id}:${w.week}`) * 0.26;
  const mine = cvcMine(s);
  return { ours: base + mine, theirs: Math.round(base * f + members * 140 * curve), mine };
}
export const CVC_MILES: { pts: number; reward: Grant[] }[] = [
  { pts: 800, reward: [{ type: 'acceleratorMinutes', amount: 30 }, { type: 'crystals', amount: 40 }] },
  { pts: 2500, reward: [{ type: 'silverKeys', amount: 1 }, { type: 'batteryCells', amount: 2 }] },
  { pts: 6000, reward: [{ type: 'material', id: 'rigPlating', amount: 10 }, { type: 'acceleratorMinutes', amount: 120 }] },
  { pts: 12000, reward: [{ type: 'goldKeys', amount: 1 }, { type: 'crystals', amount: 200 }] },
];
export const CVC_WIN: Grant[] = [{ type: 'crystals', amount: 300 }, { type: 'silverKeys', amount: 3 }, { type: 'acceleratorMinutes', amount: 240 }];
export const CVC_LOSS: Grant[] = [{ type: 'crystals', amount: 80 }, { type: 'acceleratorMinutes', amount: 60 }];
export const cvcReady = (s: GameState) => { const m = cvcMine(s), got = wars(s).cvc.got; return CVC_MILES.filter((x, i) => m >= x.pts && !got.includes(i)).length; };
export function claimCvc(s: GameState, i: number): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const c = wars(s).cvc, x = CVC_MILES[i];
  if (!x) return { ok: false, reason: 'No such chest' };
  if (c.got.includes(i)) return { ok: false, reason: 'Already claimed' };
  if (cvcMine(s) < x.pts) return { ok: false, reason: `Earn ${x.pts.toLocaleString('en-US')} Showdown points first` };
  c.got = [...c.got, i]; applyGrants(s, x.reward);
  return { ok: true, grants: x.reward };
}

// ---------------- Trench vs Trench (monthly) ----------------
/** The month's SvS week: the one whose Sunday is the last Sunday of the month. */
export const isSvsWeek = (week: number) => { const sun = new Date(weekStart(week) + 6 * DAY); return new Date(sun.getTime() + 7 * DAY).getUTCMonth() !== sun.getUTCMonth(); };
export function svsWeekAtOrAfter(t: number): number { let w = weekIdxOf(t); while (!isSvsWeek(w) || t >= svsWindow(w).endAt) w++; return w; }
export interface SvsWindow { week: number; startAt: number; prepEnd: number; battleAt: number; endAt: number }
export function svsWindow(week: number): SvsWindow {
  const startAt = weekStart(week), battleAt = startAt + 6 * DAY + BATTLE_OFFSET;
  return { week, startAt, prepEnd: startAt + 5 * DAY, battleAt, endAt: battleAt + BATTLE_DURATION };
}
export type SvsPhase = 'upcoming' | 'prep' | 'rest' | 'battle';
export function svsNow(t: number): { w: SvsWindow; phase: SvsPhase; day: number } {
  const w = svsWindow(svsWeekAtOrAfter(t));
  const phase: SvsPhase = t < w.startAt ? 'upcoming' : t < w.prepEnd ? 'prep' : t < w.battleAt ? 'rest' : 'battle';
  return { w, phase, day: phase === 'prep' ? Math.floor((t - w.startAt) / DAY) : -1 };
}
export const trenchOf = (s: GameState) => s.trench ?? 1;
export const rivalTrench = (s: GameState) => (trenchOf(s) % 2 === 1 ? trenchOf(s) + 1 : trenchOf(s) - 1);
export const SVS_DAY_MILES = [400, 1200, 2500];
export const SVS_DAY_REWARD: Grant[][] = [
  [{ type: 'acceleratorMinutes', amount: 30 }], [{ type: 'batteryCells', amount: 2 }, { type: 'crystals', amount: 50 }], [{ type: 'silverKeys', amount: 1 }, { type: 'material', id: 'rigPlating', amount: 6 }],
];
export const SVS_SERVER_MILES = [2_000_000, 5_000_000, 9_000_000];
export const SVS_SERVER_REWARD: Grant[][] = [
  [{ type: 'crystals', amount: 60 }], [{ type: 'acceleratorMinutes', amount: 90 }, { type: 'batteryCells', amount: 2 }], [{ type: 'goldKeys', amount: 1 }],
];
export const SVS_WIN: Grant[] = [{ type: 'crystals', amount: 500 }, { type: 'goldKeys', amount: 1 }, { type: 'acceleratorMinutes', amount: 480 }];
/** Today's personal SvS points (prep days only). */
export function svsToday(s: GameState): number {
  const v = wars(s).svs, n = svsNow(s.now);
  return n.phase === 'prep' && v.week === n.w.week && v.day === n.day ? gain(s, v.dayBase, PREP_RULES) : 0;
}
export function svsMine(s: GameState): number { const v = wars(s).svs, n = svsNow(s.now); return v.week === n.w.week ? gain(s, v.base, PREP_RULES) : 0; }
/** The two Trenches' totals: a few thousand commanders each, simulated, plus your share. */
export function svsScores(s: GameState, t = s.now): { ours: number; theirs: number } {
  const { w } = svsNow(t), prog = Math.max(0, Math.min(1, (t - w.startAt) / (w.prepEnd - w.startAt)));
  const base = Math.round(10_500_000 * prog), f = 0.88 + hash01(`svs:${trenchOf(s)}:${w.week}`) * 0.24;
  return { ours: base + svsMine(s) * 40, theirs: Math.round(base * f) };
}
const svsKey = (week: number, kind: 'd' | 's', day: number, i: number) => `${week}:${kind}${day}:${i}`;
export function svsReady(s: GameState): number {
  const n = svsNow(s.now);
  if (n.phase !== 'prep') return 0;
  const got = wars(s).svs.got, me = svsToday(s), srv = svsScores(s).ours;
  return SVS_DAY_MILES.filter((p, i) => me >= p && !got.includes(svsKey(n.w.week, 'd', n.day, i))).length
    + SVS_SERVER_MILES.filter((p, i) => srv >= p && !got.includes(svsKey(n.w.week, 's', 0, i))).length;
}
export function claimSvs(s: GameState, kind: 'd' | 's', i: number): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const n = svsNow(s.now), v = wars(s).svs;
  if (n.phase !== 'prep') return { ok: false, reason: 'Trench vs Trench chests open during the Prep phase' };
  const key = svsKey(n.w.week, kind, kind === 'd' ? n.day : 0, i);
  if (v.got.includes(key)) return { ok: false, reason: 'Already claimed' };
  const need = kind === 'd' ? SVS_DAY_MILES[i] : SVS_SERVER_MILES[i], have = kind === 'd' ? svsToday(s) : svsScores(s).ours;
  if (need === undefined) return { ok: false, reason: 'No such chest' };
  if (have < need) return { ok: false, reason: 'Not reached yet' };
  const g = (kind === 'd' ? SVS_DAY_REWARD : SVS_SERVER_REWARD)[i];
  v.got = [...v.got, key].slice(-60); applyGrants(s, g);
  return { ok: true, grants: g };
}
/** During the SvS battle, the Battle Of The Abyss crowns a Supreme Lord Abyss. */
export const svsBattleLive = (t: number) => svsNow(t).phase === 'battle';
export const SUPREME_TITLE = 'Supreme Lord Abyss';
/** The reigning title: a ruler crowned in a Trench vs Trench battle is Supreme Lord Abyss. */
export const reignTitle = (s: GameState) => (s.citadel?.reign && isSvsWeek(s.citadel.reign.cycle) ? SUPREME_TITLE : LORD_TITLE);

// ---------------- Upkeep (core/tick.ts) ----------------
export function tickWars(s: GameState) {
  if (!s.covenant?.id && !s.pact?.id) return;
  const v = wars(s), now = s.now;
  // Covenant Showdown: snapshot at the start of the week and of Battle Day; settle last week's.
  const w = cvcWindow(now), live = now >= w.startAt && now < w.endAt;
  if (v.cvc.settled < v.cvc.week && v.cvc.week >= 0 && now >= cvcWindow(weekStart(v.cvc.week)).endAt) settleCvc(s);
  if (live && v.cvc.week !== w.week) v.cvc = { ...v.cvc, week: w.week, base: snap(s), battleBase: undefined, got: [] };
  if (live && w.phase === 'battle' && !v.cvc.battleBase) v.cvc.battleBase = snap(s);
  // Trench vs Trench: snapshot the week and each prep day; settle after the battle.
  const n = svsNow(now);
  if (v.svs.settled < v.svs.week && v.svs.week >= 0 && now >= svsWindow(v.svs.week).endAt) settleSvs(s);
  if (n.phase !== 'upcoming' && v.svs.week !== n.w.week) v.svs = { ...v.svs, week: n.w.week, base: snap(s), dayBase: snap(s), day: Math.max(0, n.day), got: [] };
  if (n.phase === 'prep' && v.svs.day !== n.day) { v.svs.day = n.day; v.svs.dayBase = snap(s); }
}
function settleCvc(s: GameState) {
  const v = wars(s), week = v.cvc.week, end = cvcWindow(weekStart(week)).endAt - 1;
  // A real Covenant waits for the server's final totals (written on the first request after the week ends);
  // after 3 days without them it settles on the last totals it saw.
  if (s.pact?.id && !(s.cvcReal?.week === week && s.cvcReal.final) && s.now < end + 3 * DAY) return;
  const real = s.pact?.id && s.cvcReal?.week === week ? s.cvcReal : null;
  const sc = real ? { ours: real.ours, theirs: real.theirs } : cvcScores(s, end), foe = cvcFoe(s, week);
  // Unmatched (no real rival all week): the participation reward, no win.
  const won = real ? !!real.foe && sc.ours > sc.theirs : sc.ours > sc.theirs;
  v.cvc.settled = week;
  v.cvc.last = { week, won, ours: sc.ours, theirs: sc.theirs, foe: foe.tag };
  applyGrants(s, won ? CVC_WIN : CVC_LOSS);
  if (won) { v.cvc.wins++; creditCvcWin(s, `cvc:${week}`, `won the Covenant Showdown against [${foe.tag}]`); }
  log(s, `Covenant Showdown ${won ? 'VICTORY' : 'over'}: ${sc.ours.toLocaleString('en-US')} to [${foe.tag}]'s ${sc.theirs.toLocaleString('en-US')}.`);
}
function settleSvs(s: GameState) {
  const v = wars(s), week = v.svs.week, w = svsWindow(week);
  const sc = svsScores(s, w.prepEnd), supreme = yourCovenantReigns(s);
  const won = sc.ours + (supreme ? 2_000_000 : 0) > sc.theirs;
  v.svs.settled = week;
  v.svs.last = { week, won, supreme: supreme && won };
  if (won) applyGrants(s, SVS_WIN);
  log(s, `Trench vs Trench: Trench #${trenchOf(s)} ${won ? 'WINS' : 'falls'} against Trench #${rivalTrench(s)}${supreme && won ? `. Your Covenant's leader is crowned ${SUPREME_TITLE}!` : '.'}`);
}
