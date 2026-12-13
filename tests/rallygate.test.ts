import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { liveMonsters } from '../src/core/spawns';
import { STATE_LAUNCH } from '../src/core/stateage';

const game = () => { const s = newGame(STATE_LAUNCH + 2 * 3600_000, 7); advance(s, s.now); s.charge = 100; s.troops = { ironclad: 300, rifleman: 300, sapper: 300, rally: 10 }; return s; };

describe('Kraken rallies and solo hunts: the Covenant check', () => {
  it('the Warlord of a real (server) Covenant can start a rally', () => {
    const s = game();
    s.covenant.id = null; // no offline Covenant: the real one lives on the game server, mirrored onto the save
    s.pact = { id: 'grp_usa', name: 'FOUNDING FATHERS', tag: 'USA' } as typeof s.pact;
    const boss = liveMonsters(s).find((m) => m.def === 'sentinel')!;
    const r = runCommand(s, { t: 'march', a: ['monster', `sentinel:${boss.id}`, { ironclad: 40, rifleman: 40, sapper: 40, rally: 1 }, []] });
    expect(r).toMatchObject({ ok: true });
    expect(s.marches.some((m) => m.rally && m.target.id === 'sentinel')).toBe(true);
  });

  it('a regular sea monster is always a solo hunt, Covenant or not', () => {
    const s = game();
    s.covenant.id = null; s.pact = undefined;
    const eel = liveMonsters(s).find((m) => m.def === 'eel1')!;
    expect(runCommand(s, { t: 'march', a: ['monster', `eel1:${eel.id}`, { ironclad: 40, rifleman: 40, sapper: 40, rally: 0 }, []] })).toMatchObject({ ok: true });
    expect(s.marches.some((m) => !m.rally && m.target.id === 'eel1')).toBe(true);
  });

  it('without any Covenant, a rally is refused', () => {
    const s = game();
    s.covenant.id = null; s.pact = undefined;
    const boss = liveMonsters(s).find((m) => m.def === 'sentinel')!;
    expect(runCommand(s, { t: 'march', a: ['monster', `sentinel:${boss.id}`, { ironclad: 40, rifleman: 40, sapper: 40, rally: 1 }, []] })).toMatchObject({ ok: false });
  });
});
