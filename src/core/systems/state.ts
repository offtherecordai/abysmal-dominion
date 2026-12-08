/**
 * Saved state for the long-term Command Programs (core/systems/): Abyssal Pressure Storm defense, Symbionts & Recon Probes, the
 * Commander Pressure Rig, the 5-Day Trench Directive and the Dome Observation Vault. Free of game-logic imports so
 * the save code can use it without import cycles; every part is repaired on load by `normalizeSystems`.
 */
import type { GameState } from '../state';

// ---------------- Abyssal Pressure Storm defense ----------------
export type SurgeSub = 'sentinel' | 'rally';
/** One storm defense for a Covenant. The same id, start and roster size give every member the same waves. */
export interface SurgeEvent { id: string; startAt: number; cov: string; size: number; by: string; /** The default start: no officer has locked a time in yet. */ auto?: boolean }
/** Your submarine posted on a teammate's Dome for waves `from`..`to` (inclusive). */
export interface SurgeReinforce { target: string; name: string; sub: SurgeSub; power: number; from: number; to: number }
export interface SurgeIncoming { from: string; name: string; sub: SurgeSub; power: number; first: number; last: number }
export interface SurgeLogEntry { wave: number; text: string; good: boolean }
export interface SurgeState {
  event: SurgeEvent | null;
  /** Your garrison power when the event began: the waves that hit your Dome scale from it. */
  base: number;
  /** Waves already resolved, Personal Points, breaches, and whether waves now pass your Dome by. */
  settled: number; merits: number; streak: number; bypass: boolean;
  held: number; breached: number; citadelHeld: number; citadelFell: number;
  reinforce: SurgeReinforce[]; incoming: SurgeIncoming[];
  /** Personal milestones claimed (`chest` is kept for old saves). */
  caches: number[]; chest: boolean;
  /** Covenant milestones claimed, the Covenant's points (online: from the server), and whether the Elite Boss Waves strike your Dome. */
  covClaimed: number[]; covPts: number; top: boolean;
  log: SurgeLogEntry[];
  /** Kept for old saves. */
  lastDay: number;
  history: { id: string; merits: number; held: number; at: number }[];
}
export const newSurge = (): SurgeState => ({ event: null, base: 0, settled: 0, merits: 0, streak: 0, bypass: false, held: 0, breached: 0, citadelHeld: 0, citadelFell: 0, reinforce: [], incoming: [], caches: [], chest: false, covClaimed: [], covPts: 0, top: false, log: [], lastDay: -1, history: [] });

// ---------------- Symbionts & Recon Probes ----------------
export type SymbiontId = 'eel' | 'nautilus' | 'mantis' | 'larva';
export const SYMBIONT_IDS: SymbiontId[] = ['eel', 'nautilus', 'mantis', 'larva'];
export interface SymbiontState { lv: number; tier: number }
export interface ProbesState {
  owned: Partial<Record<SymbiontId, SymbiontState>>;
  /** The one companion linked, and whether it sails with the 5-hero squad or the primary march. */
  linked: SymbiontId | null; link: 'squad' | 'march';
  /** When the last Tactical Field Pulse began. */
  pulseAt: number;
}
export const newProbes = (): ProbesState => ({ owned: { eel: { lv: 1, tier: 1 } }, linked: 'eel', link: 'squad', pulseAt: -1e15 });

// ---------------- Commander Pressure Rig ----------------
export type RigSlot = 'rebreather' | 'optics' | 'mantle' | 'manifold' | 'thrusters' | 'gauntlets';
export const RIG_SLOTS: RigSlot[] = ['rebreather', 'optics', 'mantle', 'manifold', 'thrusters', 'gauntlets'];
export type IsotopeKind = 'crimson' | 'cyan' | 'violet';
export const ISOTOPE_KINDS: IsotopeKind[] = ['crimson', 'cyan', 'violet'];
export interface Isotope { id: number; kind: IsotopeKind; lv: number }
/** Mark 0 = not fabricated yet; level 1-10 within a Mark; three Abyssal Lattice sockets (isotope ids). */
export interface RigPiece { mark: number; lv: number; sockets: (number | null)[] }
export interface RigState { pieces: Record<RigSlot, RigPiece>; isotopes: Isotope[]; nextIso: number }
const emptyPiece = (): RigPiece => ({ mark: 0, lv: 0, sockets: [null, null, null] });
export const newRig = (): RigState => ({ pieces: Object.fromEntries(RIG_SLOTS.map((k) => [k, emptyPiece()])) as Record<RigSlot, RigPiece>, isotopes: [], nextIso: 1 });

// ---------------- 5-Day Trench Directive ----------------
export interface DirectiveState {
  /** The 5-day cycle and UTC day the scores belong to; today's meter reading at 00:00 and today's points. */
  cycle: number; day: number; base: number; today: number;
  /** Points per phase this cycle (index = phase 0-4). */
  scores: number[];
  /** Supply pods claimed today (tiers 0-2). */
  pods: number[];
  /** Running totals of what was spent, read by the phase meters. */
  spent: { accel: number; bio: number; manuals: number; slurry: number };
  /** Daily and cycle payouts already mailed. */
  paidDays: number[]; paidCycles: number[];
  /** Finished days and cycles waiting for their payout (filled at the rollover, so the scores are kept). */
  owedDays: { day: number; score: number }[]; owedCycles: { cycle: number; total: number }[];
  history: { cycle: number; total: number; rank: number }[];
}
export const newDirective = (): DirectiveState => ({ cycle: -1, day: -1, base: 0, today: 0, scores: [0, 0, 0, 0, 0], pods: [], spent: { accel: 0, bio: 0, manuals: 0, slurry: 0 }, paidDays: [], paidCycles: [], owedDays: [], owedCycles: [], history: [] });

// ---------------- Dome Observation Vault ----------------
export const VAULT_PADS = 16;
export interface VaultState {
  /** Expansion sectors cleared (1-4; four mounting pads each). */
  sectors: number;
  /** What stands on each pad (item ids). */
  pads: (string | null)[];
  /** Coral and monuments bought (trophies unlock from achievements). */
  owned: string[];
  /** Sonar Pulse / Commendations: today's sends, and how many this Vault has received. */
  day: number; sent: string[]; got: number;
  log: { at: number; from: string }[];
}
export const newVault = (): VaultState => ({ sectors: 1, pads: Array.from({ length: VAULT_PADS }, () => null), owned: [], day: -1, sent: [], got: 0, log: [] });

export interface SystemsState { surge: SurgeState; probes: ProbesState; rig: RigState; directive: DirectiveState; vault: VaultState }
export const newSystems = (): SystemsState => ({ surge: newSurge(), probes: newProbes(), rig: newRig(), directive: newDirective(), vault: newVault() });

const arr = <T>(v: unknown, keep: (x: T) => boolean, max: number): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => x && keep(x)).slice(-max) : []);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function normalizeSystems(raw: Partial<SystemsState> | undefined): SystemsState {
  const b = newSystems(), r = (raw ?? {}) as Partial<SystemsState>;
  const su = { ...b.surge, ...(r.surge ?? {}) } as SurgeState;
  const ev = su.event as SurgeEvent | null;
  su.event = ev && typeof ev.id === 'string' && Number.isFinite(ev.startAt) ? { id: ev.id, startAt: ev.startAt, cov: String(ev.cov ?? ''), size: Math.max(1, Math.min(100, num(ev.size, 1))), by: String(ev.by ?? ''), ...(ev.auto ? { auto: true } : {}) } : null;
  for (const k of ['base', 'settled', 'merits', 'streak', 'held', 'breached', 'citadelHeld', 'citadelFell', 'lastDay', 'covPts'] as const) su[k] = num(su[k], b.surge[k]);
  su.bypass = !!su.bypass; su.chest = !!su.chest; su.top = !!su.top;
  su.reinforce = arr<SurgeReinforce>(su.reinforce, (x) => typeof x.target === 'string', 6);
  su.incoming = arr<SurgeIncoming>(su.incoming, (x) => typeof x.from === 'string', 12);
  su.caches = arr<number>(su.caches, (x) => Number.isInteger(x), 8);
  su.covClaimed = arr<number>(su.covClaimed, (x) => Number.isInteger(x), 8);
  su.log = Array.isArray(su.log) ? su.log.filter((x) => x && typeof x.text === 'string').slice(0, 30) : [];
  su.history = arr<SurgeState['history'][number]>(su.history, (x) => typeof x.id === 'string', 10);
  const pr = { ...b.probes, ...(r.probes ?? {}) } as ProbesState;
  const owned: ProbesState['owned'] = {};
  for (const id of SYMBIONT_IDS) {
    const o = (pr.owned ?? {})[id];
    if (o && typeof o === 'object') owned[id] = { lv: Math.max(1, Math.min(30, Math.floor(num(o.lv, 1)))), tier: Math.max(1, Math.min(5, Math.floor(num(o.tier, 1)))) };
  }
  owned.eel ??= { lv: 1, tier: 1 };
  pr.owned = owned;
  if (!pr.linked || !owned[pr.linked]) pr.linked = null;
  if (pr.link !== 'march') pr.link = 'squad';
  pr.pulseAt = num(pr.pulseAt, -1e15);
  const rr = (r.rig ?? {}) as Partial<RigState>;
  const isotopes = (Array.isArray(rr.isotopes) ? rr.isotopes : []).filter((x) => x && Number.isInteger(x.id) && ISOTOPE_KINDS.includes(x.kind))
    .map((x) => ({ id: x.id, kind: x.kind, lv: Math.max(1, Math.min(10, Math.floor(num(x.lv, 1)))) })).slice(0, 60);
  const ids = new Set(isotopes.map((x) => x.id)), used = new Set<number>();
  const pieces = Object.fromEntries(RIG_SLOTS.map((k) => {
    const p = (rr.pieces ?? ({} as Record<RigSlot, RigPiece>))[k];
    const mark = Math.max(0, Math.min(5, Math.floor(num(p?.mark, 0)))), lv = mark ? Math.max(1, Math.min(10, Math.floor(num(p?.lv, 1)))) : 0;
    const sockets = [0, 1, 2].map((i) => { const v = Array.isArray(p?.sockets) ? p!.sockets[i] : null; if (typeof v !== 'number' || !ids.has(v) || used.has(v)) return null; used.add(v); return v; });
    return [k, { mark, lv, sockets }];
  })) as Record<RigSlot, RigPiece>;
  const nextIso = Math.max(num(rr.nextIso, 1), ...isotopes.map((x) => x.id + 1), 1);
  const dr = { ...b.directive, ...(r.directive ?? {}) } as DirectiveState;
  for (const k of ['cycle', 'day', 'base', 'today'] as const) dr[k] = num(dr[k], b.directive[k]);
  dr.scores = [0, 1, 2, 3, 4].map((i) => Math.max(0, num(Array.isArray(dr.scores) ? dr.scores[i] : 0)));
  dr.pods = arr<number>(dr.pods, (x) => Number.isInteger(x), 3);
  const sp = (dr.spent ?? {}) as Partial<DirectiveState['spent']>;
  dr.spent = { accel: num(sp.accel), bio: num(sp.bio), manuals: num(sp.manuals), slurry: num(sp.slurry) };
  dr.paidDays = arr<number>(dr.paidDays, (x) => Number.isInteger(x), 10);
  dr.paidCycles = arr<number>(dr.paidCycles, (x) => Number.isInteger(x), 6);
  dr.owedDays = arr<DirectiveState['owedDays'][number]>(dr.owedDays, (x) => Number.isInteger(x.day), 5);
  dr.owedCycles = arr<DirectiveState['owedCycles'][number]>(dr.owedCycles, (x) => Number.isInteger(x.cycle), 3);
  dr.history = arr<DirectiveState['history'][number]>(dr.history, (x) => Number.isInteger(x.cycle), 8);
  const vr = { ...b.vault, ...(r.vault ?? {}) } as VaultState;
  vr.sectors = Math.max(1, Math.min(4, Math.floor(num(vr.sectors, 1))));
  const seen = new Set<string>();
  vr.pads = Array.from({ length: VAULT_PADS }, (_, i) => { const v = Array.isArray(vr.pads) ? vr.pads[i] : null; if (typeof v !== 'string' || seen.has(v) || i >= vr.sectors * 4) return null; seen.add(v); return v; });
  vr.owned = arr<string>(vr.owned, (x) => typeof x === 'string', 40);
  vr.day = num(vr.day, -1); vr.got = Math.max(0, num(vr.got));
  vr.sent = arr<string>(vr.sent, (x) => typeof x === 'string', 10);
  vr.log = Array.isArray(vr.log) ? vr.log.filter((x) => x && typeof x.from === 'string').slice(0, 20) : [];
  return { surge: su, probes: pr, rig: { pieces, isotopes, nextIso }, directive: dr, vault: vr };
}
/** The Command Programs state, created or repaired in place. */
export function systems(s: GameState): SystemsState {
  const o = s.systems as SystemsState | undefined;
  if (!o || !o.surge || !o.probes || !o.rig || !o.directive || !o.vault) s.systems = normalizeSystems(o);
  return s.systems;
}
