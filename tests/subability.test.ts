import { describe, expect, it } from 'vitest';
import { simulateBattle, type ArmyModifiers } from '../src/core/combat';
import { SUB_ABILITY } from '../src/data/submarines';
import { marchSub } from '../src/core/drydock';
import { squadSize } from '../src/data/troops';

const fleet = { ironclad: 300, rifleman: 300, sapper: 200, rally: 0 };
const foe = { ironclad: 320, rifleman: 320, sapper: 220, rally: 0 };
const base: ArmyModifiers = { tier: 3, attackPct: 0, defensePct: 0, hpPct: 0 };
const fight = (sub?: ArmyModifiers['sub']) => simulateBattle({ rngSeed: 42 }, fleet, { ...base, sub }, foe, { ...base, fortified: true });

describe('Squadron abilities', () => {
  it('every class has one ability that fires on its rounds, logged in the report', () => {
    for (const sub of ['scout', 'striker', 'sentinel', 'rally'] as const) {
      const rep = fight(sub), rounds = (rep.subFx ?? []).map((x) => x.round);
      expect(rounds.length, sub).toBeGreaterThan(0);
      expect(rounds.every((r) => SUB_ABILITY[sub].rounds.includes(r))).toBe(true);
      expect(new Set((rep.subFx ?? []).map((x) => x.id))).toEqual(new Set([SUB_ABILITY[sub].id]));
    }
    expect(fight().subFx).toBeUndefined();
  });
  it('the salvo and the flare hit harder; the deflector saves subs', () => {
    const plain = fight();
    const lostFoe = (r: ReturnType<typeof fight>) => squadSize(r.defenderStart) - squadSize(r.defenderEnd);
    const lostOwn = (r: ReturnType<typeof fight>) => squadSize(r.attackerStart) - squadSize(r.attackerEnd);
    expect(lostFoe(fight('striker'))).toBeGreaterThan(lostFoe(plain));
    expect(lostFoe(fight('scout'))).toBeGreaterThan(lostFoe(plain));
    expect(lostOwn(fight('sentinel'))).toBeLessThan(lostOwn(plain));
  });
  it('a march sails with the squadron its order calls for', () => {
    expect(marchSub({ target: { type: 'monster', id: 'x' } } as never)).toBe('striker');
    expect(marchSub({ target: { type: 'intel', id: 'x' } } as never)).toBe('scout');
    expect(marchSub({ target: { type: 'node', id: 'x' } } as never)).toBe('sentinel');
    expect(marchSub({ target: { type: 'tile', id: 'x' }, rally: true } as never)).toBe('rally');
  });
});
