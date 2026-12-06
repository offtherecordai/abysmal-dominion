import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { REFIT_MIN, damageHull, hullAfterBattle, hullGate, marchSub, refitMinutes, refitOf, refits, repairAllMinutes } from '../src/core/drydock';
import { hospitalCap } from '../src/core/economy';
import { ensureNodes } from '../src/core/gather';

const T0 = Date.UTC(2026, 11, 6, 9);
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState {
  const s = newGame(T0); advance(s, T0);
  s.tutorial = { ...s.tutorial, done: true };
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 2000;
  return s;
}

describe('Drydock: submarine refits', () => {
  it('a lost battle is a heavy refit, a costly win a light one, a clean win none', () => {
    const s = game();
    hullAfterBattle(s, 'striker', true, 100, 10, 'test');
    expect(refits(s)).toEqual([]);
    hullAfterBattle(s, 'striker', true, 100, 45, 'test');
    expect(refitOf(s, 'striker')?.damage).toBe('light');
    hullAfterBattle(s, 'scout', false, 100, 5, 'test');
    const r = refitOf(s, 'scout')!;
    expect(r.damage).toBe('heavy');
    expect(r.endAt - s.now).toBe(refitMinutes(s, 'heavy') * 60_000);
    expect(refitMinutes(s, 'heavy')).toBeLessThanOrEqual(REFIT_MIN.heavy);
  });

  it('a damaged squadron cannot sail; the others can', () => {
    const s = game();
    ensureNodes(s);
    damageHull(s, 'sentinel', 'heavy', 'test');
    expect(hullGate(s, 'sentinel').ok).toBe(false);
    const n = s.gather.nodes[0];
    const squad = { ironclad: 20, rifleman: 20, sapper: 0, rally: 0 };
    expect(run(s, 'gather', n.id, squad, []).reason).toMatch(/Sentinel squadron is in the Hull-Repair Bay/);
    expect(hullGate(s, 'striker').ok).toBe(true);
    // After the refit it sails again.
    s.now = refitOf(s, 'sentinel')!.endAt;
    expect(hullGate(s, 'sentinel').ok).toBe(true);
    expect(run(s, 'gather', n.id, squad, []).ok).toBe(true);
  });

  it('a second hit extends the refit rather than resetting it', () => {
    const s = game();
    damageHull(s, 'striker', 'light', 'a');
    const end = refitOf(s, 'striker')!.endAt;
    damageHull(s, 'striker', 'heavy', 'b');
    const r = refitOf(s, 'striker')!;
    expect(r.endAt).toBeGreaterThan(end);
    expect(r.damage).toBe('heavy');
    expect(refits(s)).toHaveLength(1);
  });

  it('Hydro-Accelerators finish one refit, and REPAIR ALL spends across the bay', () => {
    const s = game();
    damageHull(s, 'striker', 'heavy', 'a');
    damageHull(s, 'scout', 'light', 'b');
    const need = repairAllMinutes(s);
    expect(need).toBeGreaterThan(0);
    s.acceleratorMinutes = 0;
    expect(run(s, 'hullaccel', refitOf(s, 'striker')!.id).reason).toMatch(/Hydro-Accelerators/);
    s.acceleratorMinutes = 1000;
    expect(run(s, 'hullaccel', refitOf(s, 'scout')!.id).ok).toBe(true);
    expect(refitOf(s, 'scout')).toBeUndefined();
    expect(run(s, 'repairall').ok).toBe(true);
    expect(refits(s)).toEqual([]);
    expect(s.acceleratorMinutes).toBe(1000 - need);
    expect(run(s, 'repairall').reason).toMatch(/Nothing/);
  });

  it('REPAIR ALL with too few minutes finishes what it can, soonest first', () => {
    const s = game();
    damageHull(s, 'striker', 'heavy', 'a');
    damageHull(s, 'scout', 'light', 'b');
    s.acceleratorMinutes = refitMinutes(s, 'light');
    expect(run(s, 'repairall').ok).toBe(true);
    expect(refitOf(s, 'scout')).toBeUndefined();
    expect(refitOf(s, 'striker')).toBeTruthy();
    expect(s.acceleratorMinutes).toBe(0);
  });

  it('the squadron a march sails with', () => {
    expect(marchSub({ target: { type: 'monster', id: 'x' } })).toBe('striker');
    expect(marchSub({ target: { type: 'intel', id: 'x' } })).toBe('scout');
    expect(marchSub({ target: { type: 'node', id: 'x' } })).toBe('sentinel');
    expect(marchSub({ target: { type: 'lure', id: 'x' } })).toBe('rally');
    expect(marchSub({ target: { type: 'dome', id: 'x' }, guard: { domeId: 'x', mode: 'guard' } })).toBe('sentinel');
  });

  it('a raid that breaches the Home Dome sends the Sentinel squadron for a refit', () => {
    const s = game();
    s.pvp.veilUntil = 0;
    for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 0;
    s.pvp.incoming = { attacker: 'Maren Pike', pact: 'ASH', squad: { ironclad: 500, rifleman: 500, sapper: 500, rally: 0 }, tier: 3, arriveAt: s.now + 1000 };
    s.pvp.nextIncomingAt = s.now + 100 * 3600_000;
    advance(s, s.now + 2000);
    expect(refitOf(s, 'sentinel')).toBeTruthy();
  });

  it('Drydock Capacity grows with the Magma Core, and refits survive a save round-trip', () => {
    const s = game();
    const a = hospitalCap(s);
    s.plots.p_magmacore.level += 2;
    expect(hospitalCap(s)).toBe(a + 80);
    damageHull(s, 'rally', 'heavy', 'x');
    const back = deserialize(serialize(s))!;
    expect(refitOf(back, 'rally')?.damage).toBe('heavy');
  });
});
