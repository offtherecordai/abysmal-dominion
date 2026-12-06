/**
 * Saved state for the long-term Command Programs (core/systems/): Benthic Surge, Symbionts & Recon Probes, the
 * Commander Pressure Rig, the 5-Day Trench Directive and the Dome Observation Vault. Free of game-logic imports so
 * the save code can use it without import cycles; every part is repaired on load by `normalizeSystems`.
 */
import type { GameState } from '../state';

// ---------------- Benthic Surge ----------------
export type SurgeSub = 'sentinel' | 'rally';
/** One scheduled Surge for a Covenant. The same id, start and roster size give every member the same waves. */
export interface SurgeEvent { id: string; startAt: number; cov: string; size: number; by: string }
/** Your submarine posted on a teammate's Dome for waves `from`..`to` (inclusive). */
export interface SurgeReinforce { target: string; name: string; sub: SurgeSub; power: number; from: number; to: number }
export interface SurgeIncoming { from: string; name: string; sub: SurgeSub; power: number; first: number; last: number }
export interface SurgeLogEntry { wave: number; text: string; good: boolean }
export interface SurgeState {
  event: SurgeEvent | null;
  /** Your garrison power when the event began: the waves that hit your Dome scale from it. */
  base: number;
  /** Waves already resolved, Defense Merits, breaches in a row, and whether waves now pass your Dome by. */
  settled: number; merits: number; streak: number; bypass: boolean;
  held: number; breached: number; citadelHeld: number; citadelFell: number;
  reinforce: SurgeReinforce[]; incoming: SurgeIncoming[];
  /** Personal Containment Cache tiers claimed, and whether this event's Covenant Sector Chest was opened. */
  caches: number[]; chest: boolean;
  log: SurgeLogEntry[];
  /** Day index of the last Surge your Covenant started (offline play: one per day). */
  lastDay: number;
  history: { id: string; merits: number; held: number; at: number }[];
}
export const newSurge = (): SurgeState => ({ event: null, base: 0, settled: 0, merits: 0, streak: 0, bypass: false, held: 0, breached: 0, citadelHeld: 0, citadelFell: 0, reinforce: [], incoming: [], caches: [], chest: false, log: [], lastDay: -1, history: [] });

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

export interface SystemsState { surge: SurgeState; probes: ProbesState }
export const newSystems = (): SystemsState => ({ surge: newSurge(), probes: newProbes() });

const arr = <T>(v: unknown, keep: (x: T) => boolean, max: number): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => x && keep(x)).slice(-max) : []);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function normalizeSystems(raw: Partial<SystemsState> | undefined): SystemsState {
  const b = newSystems(), r = (raw ?? {}) as Partial<SystemsState>;
  const su = { ...b.surge, ...(r.surge ?? {}) } as SurgeState;
  const ev = su.event as SurgeEvent | null;
  su.event = ev && typeof ev.id === 'string' && Number.isFinite(ev.startAt) ? { id: ev.id, startAt: ev.startAt, cov: String(ev.cov ?? ''), size: Math.max(1, Math.min(100, num(ev.size, 1))), by: String(ev.by ?? '') } : null;
  for (const k of ['base', 'settled', 'merits', 'streak', 'held', 'breached', 'citadelHeld', 'citadelFell', 'lastDay'] as const) su[k] = num(su[k], b.surge[k]);
  su.bypass = !!su.bypass; su.chest = !!su.chest;
  su.reinforce = arr<SurgeReinforce>(su.reinforce, (x) => typeof x.target === 'string', 6);
  su.incoming = arr<SurgeIncoming>(su.incoming, (x) => typeof x.from === 'string', 12);
  su.caches = arr<number>(su.caches, (x) => Number.isInteger(x), 8);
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
  return { surge: su, probes: pr };
}
/** The Command Programs state, created or repaired in place. */
export function systems(s: GameState): SystemsState {
  const o = s.systems as SystemsState | undefined;
  if (!o || !o.surge || !o.probes) s.systems = normalizeSystems(o);
  return s.systems;
}
