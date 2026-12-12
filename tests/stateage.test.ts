import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import * as A from '../src/core/actions';
import { armyPower } from '../src/core/combat';
import { HOME_RING, liveMonsters, spawnDef } from '../src/core/spawns';
import { zoneAt, tilePos } from '../src/core/mapgeo';
import { homeTile } from '../src/core/world';
import { STATE_LAUNCH, STATE_STAGES, leveledMonster, stageFor, stateDay, stateLevelCap } from '../src/core/stateage';
import { serialize, deserialize } from '../src/core/save';

const DAY = 86_400_000;
const at = (day: number, seed = 7): GameState => { const s = newGame(STATE_LAUNCH + (day - 1) * DAY + 2 * 3600_000, seed); advance(s, s.now); return s; };
const power = (id: string, lv?: number) => { const d = leveledMonster(id, lv)!; return armyPower(d.enemy, { tier: d.tier, attackPct: 0, defensePct: 0, hpPct: 0 }); };
const levels = (s: GameState) => liveMonsters(s).map((m) => ({ m, d: spawnDef(m) }));

describe('State Age', () => {
  it('counts days from the state launch, and moves through its stages', () => {
    expect(stateDay(STATE_LAUNCH - DAY)).toBe(1);
    expect(stateDay(STATE_LAUNCH)).toBe(1);
    expect(stateDay(STATE_LAUNCH + 3 * DAY - 1)).toBe(3);
    expect(stateDay(STATE_LAUNCH + 3 * DAY)).toBe(4);
    expect([1, 4, 8, 15].map((d) => stageFor(STATE_LAUNCH + (d - 1) * DAY).name)).toEqual(STATE_STAGES.map((x) => x.name));
    expect([1, 4, 8, 15, 30].map((d) => stateLevelCap(STATE_LAUNCH + (d - 1) * DAY))).toEqual([5, 8, 12, 16, 16]);
  });

  for (const seed of [7, 42, 0x5eabed]) {
    it(`seed ${seed}: an early state (Days 1–3) is full of Lv 1–5 beasts, with Lv 1–2 Guardians, and low ones round the Home Dome`, () => {
      const s = at(2, seed), all = levels(s).filter(({ m }) => m.storm === undefined);
      expect(all.length).toBeGreaterThanOrEqual(60);
      for (const { d } of all) {
        if (d.kind === 'guardian') expect(d.level, d.id).toBeLessThanOrEqual(2);
        else expect(d.level, d.id).toBeLessThanOrEqual(5);
        expect(['eel1', 'crab3', 'angler4', 'sentinel']).toContain(d.id);
      }
      const h = tilePos(homeTile(s.world));
      const near = all.filter(({ m }) => Math.hypot(m.x - h.x, m.y - h.y) <= HOME_RING && m.role !== 'boss');
      expect(near.length).toBeGreaterThanOrEqual(6);
      for (const { d } of near) expect(d.level).toBeLessThanOrEqual(3);
      expect(near.filter(({ d }) => d.level <= 2).length).toBeGreaterThanOrEqual(2);
      // deeper rings, higher levels (within the stage's cap)
      const avg = (z: string) => { const l = all.filter(({ m }) => m.zone === 'map' && zoneAt(m.x, m.y) === z && m.role !== 'boss').map(({ d }) => d.level); return l.reduce((a, b) => a + b, 0) / l.length; };
      expect(avg('outer')).toBeLessThan(avg('mid'));
      expect(avg('mid')).toBeLessThan(avg('core'));
    });
  }

  it('grows with the state: up to Lv 8 in the first week, the Colossus and Lv 12 in week two, Lv 13+ from week three', () => {
    const max = (s: GameState, kind?: string) => Math.max(...levels(s).filter(({ d }) => !kind || d.kind === kind).map(({ d }) => d.level));
    const d5 = at(5), d10 = at(10), d20 = at(20);
    expect(max(d5)).toBeLessThanOrEqual(8); expect(max(d5)).toBeGreaterThan(5);
    expect(levels(d5).some(({ d }) => d.id === 'wyrm5' || d.id === 'lev6')).toBe(true);
    expect(levels(d5).some(({ d }) => d.id === 'colossus')).toBe(false);
    expect(max(d10)).toBeLessThanOrEqual(12); expect(max(d10)).toBeGreaterThan(8);
    expect(levels(d10).some(({ d }) => d.id === 'colossus')).toBe(true);
    expect(max(d20)).toBeGreaterThanOrEqual(13);
  });

  it('Trench Kraken sightings come up on the Sonar Radar only from week three', () => {
    expect(at(2).intel.contacts.some((c) => c.kind === 'kraken')).toBe(false);
    expect(at(10).intel.contacts.some((c) => c.kind === 'kraken')).toBe(false);
    expect(at(20).intel.contacts.some((c) => c.kind === 'kraken')).toBe(true);
    for (const c of at(2).intel.contacts) if (c.kind === 'hunt') expect(c.level).toBeLessThanOrEqual(5);
  });

  it('a monster at another level: its fleet scaled with it, its rewards too, keys only near its own level', () => {
    for (const id of ['eel1', 'angler4', 'sentinel', 'colossus']) {
      const ps = [1, 2, 3, 5, 8, 12, 15].map((lv) => power(id, lv));
      for (let i = 1; i < ps.length; i++) expect(ps[i], `${id} Lv ${i}`).toBeGreaterThan(ps[i - 1]);
    }
    expect(power('sentinel', 1)).toBeLessThan(power('sentinel') / 10);
    expect(leveledMonster('sentinel', 1)!.reward.some((g) => g.type === 'silverKeys' || g.type === 'blankTags')).toBe(false);
    expect(leveledMonster('sentinel', 8)).toBe(leveledMonster('sentinel'));
    // troop tier: 1 below Lv 5, the kind's own above it, at least 3 from Lv 13
    expect([leveledMonster('sentinel', 1)!.tier, leveledMonster('angler4', 9)!.tier, leveledMonster('sentinel', 14)!.tier]).toEqual([1, 1, 3]);
  });

  it('a hunt is fought against the monster at the level it had when the fleet set out', () => {
    const s = at(2);
    s.troops = { ironclad: 400, rifleman: 400, sapper: 400, rally: 0 }; s.charge = 100;
    const target = liveMonsters(s).find((m) => m.def === 'eel1' && m.zone === 'home')!;
    expect(A.sendMarch(s, { type: 'monster', id: 'eel1' }, { ironclad: 60, rifleman: 50, sapper: 50, rally: 0 }, [], target.id)).toEqual({ ok: true });
    const m = s.marches[0];
    expect(m.lv).toBe(target.lv);
    advance(s, m.arriveAt + 1);
    expect(s.reports[0].scene).toMatchObject({ level: target.lv, monster: 'eel1' });
  });

  it('an older save: the whole population surfaces again under the State Age rules', () => {
    const s = at(2), raw = JSON.parse(serialize(s));
    raw.monsters.v = 2; for (const sp of raw.monsters.spawns) { sp.def = 'colossus'; delete sp.lv; }
    const back = deserialize(JSON.stringify(raw))!; advance(back, back.now + 1000);
    expect(back.monsters!.v).toBe(3);
    expect(liveMonsters(back).every((m) => m.lv !== undefined && m.def !== 'colossus')).toBe(true);
  });
});
