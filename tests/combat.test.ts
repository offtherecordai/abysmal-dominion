import { describe, expect, it } from 'vitest';
import { simulateBattle, armyPower } from '../src/core/combat';
import { newGame } from '../src/core/state';
import { sendMarch } from '../src/core/actions';
import { advance } from '../src/core/tick';

const mods = { tier: 1, attackPct: 0, defensePct: 0, hpPct: 0 };

describe('combat', () => {
  it('is deterministic for the same seed', () => {
    const a = simulateBattle({ rngSeed: 42 }, { ironclad: 50, rifleman: 50, sapper: 50, rally: 0 }, mods, { ironclad: 60, rifleman: 40, sapper: 30, rally: 0 }, mods);
    const b = simulateBattle({ rngSeed: 42 }, { ironclad: 50, rifleman: 50, sapper: 50, rally: 0 }, mods, { ironclad: 60, rifleman: 40, sapper: 30, rally: 0 }, mods);
    expect(a).toEqual(b);
  });

  it('a much stronger army wins', () => {
    const r = simulateBattle({ rngSeed: 1 }, { ironclad: 200, rifleman: 200, sapper: 100, rally: 0 }, mods, { ironclad: 20, rifleman: 20, sapper: 10, rally: 0 }, mods);
    expect(r.winner).toBe('attacker');
  });

  it('counter triangle: riflemen beat an equal-power ironclad wall', () => {
    const rifles = { ironclad: 0, rifleman: 100, sapper: 0, rally: 0 };
    const target = armyPower(rifles, mods);
    const ironN = Math.round(target / armyPower({ ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, mods));
    const r = simulateBattle({ rngSeed: 7 }, rifles, mods, { ironclad: ironN, rifleman: 0, sapper: 0, rally: 0 }, mods);
    expect(r.winner).toBe('attacker');
  });

  it('sappers flank past ironclads to hit riflemen first', () => {
    const r = simulateBattle({ rngSeed: 3 }, { ironclad: 0, rifleman: 0, sapper: 50, rally: 0 }, mods, { ironclad: 100, rifleman: 30, sapper: 0, rally: 0 }, mods);
    expect(r.rounds[0].defenderLosses.rifleman).toBeGreaterThan(0);
    expect(r.rounds[0].defenderLosses.ironclad).toBe(0);
  });

  it('Leviathan hunt march spends Searchlight Charge, resolves, returns survivors and grants loot', () => {
    const s = newGame(1_700_000_000_000);
    s.troops = { ironclad: 80, rifleman: 60, sapper: 40, rally: 0 };
    const before = s.resources.rations, st = s.charge;
    expect(sendMarch(s, { type: 'monster', id: 'eel1' }, { ironclad: 60, rifleman: 50, sapper: 40, rally: 0 }, null).ok).toBe(true);
    expect(s.charge).toBe(st - 8);
    expect(s.troops.ironclad).toBe(20);
    advance(s, s.marches[0].returnAt);
    expect(s.marches).toHaveLength(0);
    expect(s.lastReport?.winner).toBe('attacker');
    expect(s.troops.ironclad).toBeGreaterThan(20);
    expect(s.resources.rations).toBeGreaterThan(before);
  });
});
