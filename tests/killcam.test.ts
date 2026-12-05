import { describe, expect, it } from 'vitest';
import type { CombatReport } from '../src/core/reports';
import type { Squad } from '../src/data/troops';
import { timelineOf } from '../src/ui/killcam';

const sq = (ironclad: number, rifleman: number, sapper: number, rally: number): Squad => ({ ironclad, rifleman, sapper, rally });

/** A four-round Kraken rally: 28 subs against 31, with two heroes firing skills on rounds 1 and 3. */
function kraken(over: Partial<CombatReport> = {}): CombatReport {
  return {
    id: 'r_test', at: 0, kind: 'rally', title: 'Kraken Rally: The Kraken', won: true, damaged: sq(1, 2, 0, 0), lost: sq(0, 1, 0, 0), loot: [], read: true,
    scene: { mode: 'boss', name: 'The Kraken', kraken: true },
    battle: {
      winner: 'attacker', attackerStart: sq(8, 12, 6, 2), defenderStart: sq(31, 0, 0, 0), attackerEnd: sq(7, 9, 6, 2), defenderEnd: sq(0, 0, 0, 0), attackerPower: 48200, defenderPower: 39100,
      heroes: ['a', 'b'], bursts: [1, 3].flatMap((round) => [{ round, hero: 'a', skill: 'Riptide', pct: 12 }, { round, hero: 'b', skill: 'Rupture', pct: 6 }]),
      rounds: [
        { round: 1, attackerLosses: sq(0, 1, 0, 0), defenderLosses: sq(9, 0, 0, 0), attackerLeft: sq(8, 11, 6, 2), defenderLeft: sq(22, 0, 0, 0) },
        { round: 2, attackerLosses: sq(0, 0, 0, 0), defenderLosses: sq(7, 0, 0, 0), attackerLeft: sq(8, 11, 6, 2), defenderLeft: sq(15, 0, 0, 0) },
        { round: 3, attackerLosses: sq(1, 1, 0, 0), defenderLosses: sq(9, 0, 0, 0), attackerLeft: sq(7, 10, 6, 2), defenderLeft: sq(6, 0, 0, 0) },
        { round: 4, attackerLosses: sq(0, 1, 0, 0), defenderLosses: sq(6, 0, 0, 0), attackerLeft: sq(7, 9, 6, 2), defenderLeft: sq(0, 0, 0, 0) },
      ],
    },
    ...over,
  };
}

describe('Kill Cam timeline', () => {
  const tl = timelineOf(kraken());

  it('opens on the sonar contact and tells every round: skills, the volley, the counter-attack', () => {
    expect(tl.model).toBe('kraken');
    expect(tl.events.map((e) => `${e.round}:${e.kind}`)).toEqual([
      '0:contact', '1:skill', '1:skill', '1:volley', '1:counter', '2:volley', '2:counter', '3:skill', '3:skill', '3:volley', '3:counter', '4:counter', '4:volley',
    ]);
    expect(tl.events.map((e) => e.i)).toEqual(tl.events.map((_, i) => i));
  });

  it('carries both gauges through the fight without a gap', () => {
    expect(tl.foeMax).toBe(3100);
    expect(tl.youMax).toBe(2800);
    expect(tl.events[0].foe).toEqual([3100, 3100]);
    for (let i = 1; i < tl.events.length; i++) {
      expect(tl.events[i].foe[0]).toBe(tl.events[i - 1].foe[1]);
      expect(tl.events[i].you[0]).toBe(tl.events[i - 1].you[1]);
      expect(tl.events[i].left[0]).toBe(tl.events[i - 1].left[1]);
    }
    const last = tl.events[tl.events.length - 1];
    expect(last.foe[1]).toBe(0);
    expect(last.you[1]).toBe(2400);
    expect(last.left[1]).toEqual(sq(7, 9, 6, 2));
  });

  it('words each row as the log shows it', () => {
    const [, skill, , volley, lash, , matrix] = tl.events;
    expect(skill).toMatchObject({ action: 'Riptide', hero: 'a', result: '+12% dmg', tone: 'buff', actor: 'hero' });
    expect(volley).toMatchObject({ action: 'Torpedo Volley', target: 'The Kraken', result: '−900 HP', tone: 'out', kill: false });
    expect(lash).toMatchObject({ action: 'Tentacle Lash', target: 'Your fleet', result: '−100 HP', tone: 'in', actor: 'foe' });
    expect(matrix).toMatchObject({ action: 'Defense Matrix', target: 'Tentacle Lash', result: 'Blocked', blocked: true, actor: 'fleet' });
  });

  it('tells the blow that ends the fight last', () => {
    const last = tl.events[tl.events.length - 1];
    expect(last).toMatchObject({ kind: 'volley', kill: true, round: 4 });
    expect(tl.events.filter((e) => e.kill)).toHaveLength(1);

    const base = kraken();
    const rounds = base.battle.rounds.slice(0, 3).concat({ round: 4, attackerLosses: sq(7, 10, 6, 2), defenderLosses: sq(0, 0, 0, 0), attackerLeft: sq(0, 0, 0, 0), defenderLeft: sq(6, 0, 0, 0) });
    const lost = timelineOf(kraken({ id: 'r_lost', won: false, battle: { ...base.battle, winner: 'defender', rounds } }));
    const end = lost.events.slice(-2);
    expect(end[0]).toMatchObject({ kind: 'volley', result: 'No damage', blocked: true, kill: false });
    expect(end[1]).toMatchObject({ kind: 'counter', kill: true, result: '−2,500 HP' });
    expect(end[1].you).toEqual([2500, 0]);
  });

  it('picks the target model from the encounter', () => {
    const model = (over: Partial<CombatReport>) => timelineOf(kraken(over)).model;
    expect(model({ id: 'm1', kind: 'assault', scene: { mode: 'siege', name: 'Rival Dome', tile: 'rival' } })).toBe('dome');
    expect(model({ id: 'm2', kind: 'hunt', scene: { mode: 'hunt', name: 'Angler', monster: 'angler' } })).toBe('beast');
    expect(model({ id: 'm3', kind: 'intel', scene: { mode: 'beacon', name: 'Stranded Pod' } })).toBe('pack');
    expect(model({ id: 'm4', kind: 'arena', scene: undefined })).toBe('fleet');
    expect(model({ id: 'm5', kind: 'expedition', scene: { mode: 'expedition', name: 'Stage 5', stage: 5, boss: true } })).toBe('beast');
  });

  it('is the same list every time, and survives a battle with no rounds', () => {
    const r = kraken({ id: 'r_same' });
    expect(timelineOf(r)).toBe(timelineOf(r));
    expect(timelineOf(kraken({ id: 'r_same' })).events).toEqual(timelineOf(r).events);
    const empty = timelineOf(kraken({ id: 'r_empty', battle: { ...r.battle, rounds: [], bursts: undefined } }));
    expect(empty.events).toHaveLength(1);
    expect(empty.events[0].kind).toBe('contact');
  });
});
