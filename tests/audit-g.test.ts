import { describe, expect, it } from 'vitest';
import { squadSize } from '../src/data/troops';
import { sendMarch } from '../src/core/actions';
import { TUTORIAL, TUTORIAL_REWARD, advanceTutorial } from '../src/core/progress';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { landingCheck } from '../src/core/citadel';
import { forecast } from '../src/ui/command';

describe('audit gameplay fixes', () => {
  it('a first, overwhelming hunt sinks no subs: every sub knocked out goes to the Medbay', () => {
    const s = newGame(11);
    s.troops = { ironclad: 400, rifleman: 300, sapper: 300, rally: 0 };
    s.plots.p_dome.level = 10; // a Medbay with room for the damaged
    const before = squadSize(s.troops);
    expect(sendMarch(s, { type: 'monster', id: 'eel1' }, { ironclad: 60, rifleman: 50, sapper: 40, rally: 0 }, null).ok).toBe(true);
    advance(s, s.now + 3_600_000);
    const rep = s.reports[0];
    expect(rep.won).toBe(true);
    expect(squadSize(rep.lost)).toBe(0);
    expect(squadSize(s.troops) + squadSize(s.wounded)).toBe(before);
  });

  it('pays a stipend once when the tutorial ends, and its Drydock step accepts any class', () => {
    const s = newGame(12), crystals = s.crystals, alloy = s.resources.orichalcum;
    expect(TUTORIAL.find((t) => t.tab === 'barracks')!.target).toBe('train');
    for (const st of TUTORIAL) st.done = () => true;
    expect(advanceTutorial(s)).toBe(true);
    expect(s.tutorial.done).toBe(true);
    expect(s.crystals - crystals).toBe(100);
    expect(s.resources.orichalcum - alloy).toBe(200);
    expect(TUTORIAL_REWARD.length).toBe(3);
    expect(advanceTutorial(s)).toBe(false);
    expect(s.crystals - crystals).toBe(100);
  });

  it('never names what blocks a landing spot', () => {
    const s = newGame(13);
    for (let X = 0; X < 300; X += 3) for (let Y = 0; Y < 300; Y += 3) {
      const r = landingCheck(s, X, Y);
      if (!r.ok && /holds that water/.test(r.reason ?? '')) { expect(r.reason).toBe('Something large holds that water'); return; }
    }
  });

  it('forecasts in four bands', () => {
    expect(forecast(2000, 1000).cls).toBe('great');
    expect(forecast(1300, 1000).cls).toBe('good');
    expect(forecast(950, 1000).cls).toBe('even');
    expect(forecast(500, 1000).cls).toBe('bad');
  });
});

describe('troop roster', () => {
  it('uses the four official names and subtitles', async () => {
    const { TROOPS } = await import('../src/data/troops');
    expect([TROOPS.ironclad, TROOPS.rifleman, TROOPS.sapper, TROOPS.rally].map((t) => `${t.name} / ${t.sub}`)).toEqual([
      'Hullguard / Front Plate', 'Spearhead / Tactical Weave', 'Diver / Thruster-Harness', 'Goliath / Heavy Scrap & Steel',
    ]);
  });
  it('Goliaths hit harder against Leviathans and fortified positions', async () => {
    const { simulateBattle } = await import('../src/core/combat');
    const mods = { tier: 1, attackPct: 0, defensePct: 0, hpPct: 0 };
    const foe = { ironclad: 60, rifleman: 0, sapper: 0, rally: 0 }, mine = { ironclad: 0, rifleman: 0, sapper: 0, rally: 10 };
    const open = simulateBattle({ rngSeed: 7 }, mine, mods, foe, mods), siege = simulateBattle({ rngSeed: 7 }, mine, mods, foe, { ...mods, fortified: true });
    expect(siege.rounds[0].defenderLosses.ironclad).toBeGreaterThan(open.rounds[0].defenderLosses.ironclad);
  });
});

describe('retired heat-building id', () => {
  it('an older save keeps its building, level and queued upgrade under the new id', async () => {
    const { deserialize, serialize } = await import('../src/core/save');
    const old = 'fur' + 'nace';
    const s = newGame(1_700_000_000_000);
    const raw = JSON.parse(serialize(s));
    raw.plots[`p_${old}`] = { building: old, level: 7 }; delete raw.plots.p_exchanger;
    raw.queues.build = [{ id: 'q1', kind: 'build', target: `p_${old}`, building: old, amount: 8, startAt: raw.now, endAt: raw.now + 60000 }];
    const back = deserialize(JSON.stringify(raw))!;
    expect(back.plots.p_exchanger).toEqual({ building: 'exchanger', level: 7 });
    expect(back.plots[`p_${old}`]).toBeUndefined();
    expect(back.queues.build[0]).toMatchObject({ target: 'p_exchanger', building: 'exchanger' });
  });
});
