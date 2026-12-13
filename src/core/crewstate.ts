/**
 * The Dominion's crew as the save keeps it, and the bonuses it gives, with no game-logic imports, so the economy
 * can read crew bonuses without import cycles. The rules (training, morale, growth, settlement events) live in
 * core/crew.ts.
 */
import type { GameState } from './state';

export type CrewRole = 'engineer' | 'scientist' | 'diver' | 'medic' | 'guard' | 'subcrew' | 'worker';
export const CREW_ROLES: CrewRole[] = ['engineer', 'scientist', 'diver', 'medic', 'guard', 'subcrew', 'worker'];
export type CrewJobKind = 'hull' | 'equipment' | 'rescue' | 'sub' | 'reactor' | 'outbreak';
export interface CrewEvent { id: string; kind: CrewJobKind; at: number; /** When the dispatched crew finish (0 until sent). */ until: number; done: boolean; seed: number; /** Left too long: someone got hurt (once per event). */ hurt?: boolean }
export interface CrewState {
  roles: Record<CrewRole, number>;
  /** Crew away on settlement jobs (not giving their bonus until they return). */
  busy: Record<CrewRole, number>;
  events: CrewEvent[];
  nextEventAt: number; lastTick: number; lastGrowth: number;
  /** Fed through the last hour of upkeep. */
  fed: boolean;
  /** A resolved event lifts spirits for a while. */
  boostUntil: number;
  rescued: number; resolved: number;
  /** Crew in the Sickbay by role (no bonus until healed), and when the last patient was discharged. */
  injured?: Partial<Record<CrewRole, number>>; lastHeal?: number;
}
/** Healing: one patient per this long for each medic on duty (and one per HEAL_ALONE with no medic). */
export const HEAL_PER_MEDIC = 2 * 3_600_000, HEAL_ALONE = 12 * 3_600_000;
export const injuredOf = (c: CrewState, r: CrewRole) => c.injured?.[r] ?? 0;
export const injuredTotal = (c: CrewState) => Object.values(c.injured ?? {}).reduce((a, n) => a + (n ?? 0), 0);

/** Per-head bonus of each role (in %), and the building whose level (plus 4) caps how many heads count. */
export const ROLE_INFO: Record<CrewRole, { name: string; plural: string; perHead: number; effect: string; building: string; buildingName: string }> = {
  engineer: { name: 'Engineer', plural: 'Engineers', perHead: 1, effect: 'resource output', building: 'exchanger', buildingName: 'Thermal Exchanger' },
  scientist: { name: 'Scientist', plural: 'Scientists', perHead: 1.5, effect: 'Naval Academy research speed', building: 'archive', buildingName: 'Archive' },
  diver: { name: 'Diver', plural: 'Divers', perHead: 2, effect: 'Dredging yield', building: 'diverbay', buildingName: 'Diver Bay' },
  medic: { name: 'Medic', plural: 'Medics', perHead: 3, effect: 'crew morale', building: 'sickbay', buildingName: 'Sickbay' },
  guard: { name: 'Security', plural: 'Security', perHead: 1, effect: 'sub training speed', building: 'barracks', buildingName: 'Barracks' },
  subcrew: { name: 'Sub crew', plural: 'Sub crews', perHead: 1, effect: 'fleet march speed', building: 'subdock', buildingName: 'Sub Dock' },
  worker: { name: 'Worker', plural: 'Workers', perHead: 0.5, effect: 'construction speed', building: 'quarters', buildingName: 'Crew Quarters' },
};

const lv = (s: GameState, b: string) => { let m = 0; for (const p of Object.values(s.plots)) if (p.building === b && p.level > m) m = p.level; return m; };
export const roleCap = (s: GameState, r: CrewRole) => 4 + lv(s, ROLE_INFO[r].building);
export const housing = (s: GameState) => 8 + lv(s, 'quarters') * 3 + lv(s, 'magmacore');
export const lifeSupport = (s: GameState) => 10 + lv(s, 'dome') * 3 + lv(s, 'magmacore');
export const population = (c: CrewState) => Object.values(c.roles).reduce((a, n) => a + n, 0);
/** Heads working (not away on a job) that count toward the role's bonus. */
export const working = (s: GameState, c: CrewState, r: CrewRole) => Math.max(0, Math.min(roleCap(s, r), c.roles[r] - c.busy[r] - injuredOf(c, r)));

/** Morale 0–100 and its reasons. Nothing here falls while you are away except food (and food only dims the bonus). */
export function morale(s: GameState, c: CrewState): { value: number; parts: { label: string; v: number }[] } {
  const pop = population(c), ls = lifeSupport(s), parts: { label: string; v: number }[] = [{ label: 'Baseline', v: 60 }];
  parts.push({ label: c.fed ? 'Well fed' : 'Short of rations', v: c.fed ? 10 : -20 });
  const med = working(s, c, 'medic') * ROLE_INFO.medic.perHead; if (med) parts.push({ label: 'Medics on duty', v: Math.min(18, med) });
  parts.push(pop <= ls ? { label: 'Life support holding', v: 5 } : { label: 'Air scrubbers overloaded', v: -3 * (pop - ls) });
  if (s.now < c.boostUntil) parts.push({ label: 'Settlement crisis handled', v: 10 });
  const hurt = injuredTotal(c); if (hurt) parts.push({ label: `${hurt} in the Sickbay`, v: -Math.min(20, 4 * hurt) });
  const value = Math.max(0, Math.min(100, parts.reduce((a, p) => a + p.v, 0)));
  return { value, parts };
}
/** Crew bonuses scale with morale: ×0.6 at 0, ×1.2 at 100. */
export const moraleMult = (m: number) => 0.6 + (m / 100) * 0.6;

/** The % a role gives right now (0 before the crew exists). Read by the economy and combat code. */
export function crewPct(s: GameState, r: Exclude<CrewRole, 'medic'>): number {
  const c = s.crew; if (!c) return 0;
  return working(s, c, r) * ROLE_INFO[r].perHead * moraleMult(morale(s, c).value);
}
