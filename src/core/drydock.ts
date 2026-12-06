/**
 * Drydock & Hull-Repair Bay. Battles wear down a fleet without deleting it:
 *
 *  - Units (Hullguards, Spearheads, Divers, Goliaths): a share of the fallen are damaged rather than sunk and go to
 *    the Trench Medbay berths (economy.addWounded), up to the Drydock Capacity, which grows with the Medbay and the
 *    Magma Core. A repair batch brings them back into service (actions.startRepair).
 *  - Submarines: four squadrons, one per class. The squadron that carried a fleet takes hull damage when the battle
 *    is lost (a long refit) or won at a heavy cost (a short one). A damaged squadron cannot sail on a new march until
 *    its refit ends or Hydro-Accelerators finish it. Refits start on their own, cost nothing, and run side by side.
 *
 * Which squadron sails: Scout for Sonar Radar contacts, Rally for rallies (Krakens, the Behemoth, Hostile strongholds),
 * Sentinel for dredging and Guard Fleets (and the Home Dome's own defense), Striker for every other attack.
 */
import { SUBMARINES, type SubClass } from '../data/submarines';
import { repairSpeedPct } from './economy';
import { squadSize, type Squad } from '../data/troops';
import { log, type GameState, type March } from './state';

export const SUB_CLASSES: readonly SubClass[] = ['scout', 'striker', 'sentinel', 'rally'];
export type HullDamage = 'heavy' | 'light';
export interface HullRefit { id: string; sub: SubClass; damage: HullDamage; cause: string; startAt: number; endAt: number }
export interface DrydockState { hulls: HullRefit[]; serial: number }
export const newDrydock = (): DrydockState => ({ hulls: [], serial: 0 });

/** Refit length before the Medbay's and research's repair bonuses. */
export const REFIT_MIN: Record<HullDamage, number> = { heavy: 15, light: 6 };
/** A won battle that cost at least this share of the fleet still dents the hull. */
export const HEAVY_LOSS_SHARE = 0.4;

const dock = (s: GameState): DrydockState => (s.drydock ??= newDrydock());
/** Refits still running. */
export const refits = (s: GameState) => dock(s).hulls.filter((h) => h.endAt > s.now).sort((a, b) => a.endAt - b.endAt);
export const refitOf = (s: GameState, sub: SubClass) => refits(s).find((h) => h.sub === sub);
export const subName = (sub: SubClass) => SUBMARINES[sub].name.replace(' Submarine', '');

/** The squadron a march sails with. */
export function marchSub(m: Pick<March, 'target' | 'rally' | 'allies' | 'guard' | 'gather'>): SubClass {
  if (m.rally || m.target.type === 'lure' || (m.target.type === 'tile' && (m.allies ?? 0) > 0)) return 'rally';
  if (m.gather || m.target.type === 'node' || m.guard?.mode === 'guard') return 'sentinel';
  if (m.target.type === 'intel') return 'scout';
  return 'striker';
}

/** Can this squadron put to sea? */
export function hullGate(s: GameState, sub: SubClass): { ok: true } | { ok: false; reason: string } {
  const r = refitOf(s, sub);
  if (!r) return { ok: true };
  const min = Math.ceil((r.endAt - s.now) / 60_000);
  return { ok: false, reason: `The ${subName(sub)} squadron is in the Hull-Repair Bay (${min} min left): use a Hydro-Accelerator in the Drydock` };
}

/** Minutes a refit of this kind takes for you now. */
export const refitMinutes = (s: GameState, damage: HullDamage) => Math.max(1, Math.round(REFIT_MIN[damage] / (1 + repairSpeedPct(s) / 100)));

/** Dent a squadron's hull. A second hit while it is in the bay adds to the refit (never shortens it). */
export function damageHull(s: GameState, sub: SubClass, damage: HullDamage, cause: string) {
  const d = dock(s), ms = refitMinutes(s, damage) * 60_000;
  const cur = refitOf(s, sub);
  if (cur) {
    cur.endAt = Math.max(cur.endAt, s.now) + Math.round(ms / 2);
    if (damage === 'heavy') cur.damage = 'heavy';
    cur.cause = cause;
  } else {
    d.serial = (d.serial ?? 0) + 1;
    d.hulls = [...d.hulls.filter((h) => h.endAt > s.now), { id: `h${d.serial}`, sub, damage, cause, startAt: s.now, endAt: s.now + ms }];
  }
  log(s, `🛠 ${subName(sub)} squadron ${damage === 'heavy' ? 'badly damaged' : 'dented'} (${cause}): into the Hull-Repair Bay.`);
}

/** After a battle: a loss, or a win that cost a heavy share of the fleet, sends the squadron for a refit. */
export function hullAfterBattle(s: GameState, sub: SubClass, won: boolean, start: Partial<Squad> | number, lost: Partial<Squad> | number, cause: string) {
  const a = typeof start === 'number' ? start : squadSize(start as Squad), b = typeof lost === 'number' ? lost : squadSize(lost as Squad);
  if (!won) damageHull(s, sub, 'heavy', cause);
  else if (a > 0 && b / a >= HEAVY_LOSS_SHARE) damageHull(s, sub, 'light', cause);
}

/** Spend Hydro-Accelerator minutes on one refit. */
export function accelerateRefit(s: GameState, id: string, minutes?: number): { ok: true } | { ok: false; reason: string } {
  const r = refits(s).find((h) => h.id === id);
  if (!r) return { ok: false, reason: 'That refit is already done' };
  const need = Math.ceil((r.endAt - s.now) / 60_000);
  const use = Math.min(minutes ?? need, need, Math.floor(s.acceleratorMinutes));
  if (use <= 0) return { ok: false, reason: 'No Hydro-Accelerators — get more in the Store' };
  s.acceleratorMinutes -= use;
  r.endAt = Math.max(s.now, r.endAt - use * 60_000);
  return { ok: true };
}

/** Hydro-Accelerator minutes to finish everything in the bay: the Unit repair batch and every hull refit. */
export function repairAllMinutes(s: GameState): number {
  const q = s.queues.repair, unit = q && q.endAt > s.now ? Math.ceil((q.endAt - s.now) / 60_000) : 0;
  return unit + refits(s).reduce((a, r) => a + Math.ceil((r.endAt - s.now) / 60_000), 0);
}
/** REPAIR ALL: spend Hydro-Accelerators across the bay, soonest first, finishing as much as they cover. */
export function repairAll(s: GameState): { ok: true; finished: number; used: number } | { ok: false; reason: string } {
  const need = repairAllMinutes(s);
  if (need <= 0) return { ok: false, reason: 'Nothing is in the Hull-Repair Bay' };
  if (s.acceleratorMinutes < 1) return { ok: false, reason: 'No Hydro-Accelerators — get more in the Store' };
  const items: { endAt: number; set: (t: number) => void }[] = refits(s).map((r) => ({ endAt: r.endAt, set: (t: number) => { r.endAt = t; } }));
  const q = s.queues.repair;
  if (q && q.endAt > s.now) items.push({ endAt: q.endAt, set: (t: number) => { q.endAt = t; } });
  items.sort((a, b) => a.endAt - b.endAt);
  let used = 0, finished = 0;
  for (const it of items) {
    const want = Math.ceil((it.endAt - s.now) / 60_000), use = Math.min(want, Math.floor(s.acceleratorMinutes));
    if (use <= 0) break;
    s.acceleratorMinutes -= use; used += use;
    it.set(Math.max(s.now, it.endAt - use * 60_000));
    if (use >= want) finished++;
  }
  return { ok: true, finished, used };
}
