import { describe, expect, it } from 'vitest';
import { simulateBattle } from '../src/core/combat';
import { debrief } from '../src/core/debrief';
import type { HeroState } from '../src/core/state';

const mods = (heroes: string[] = []) => ({ tier: 1, attackPct: 0, defensePct: 0, hpPct: 0, heroes: heroes.map((id): HeroState => ({ id, stars: 1, step: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} })) });

describe('Battle debrief', () => {
  it('explains a clear win by power and credits the heroes and their faction set', () => {
    const b = simulateBattle({ rngSeed: 7 }, { ironclad: 400, rifleman: 300, sapper: 200, rally: 0 }, mods(['vex', 'mara', 'cassia']), { ironclad: 100, rifleman: 100, sapper: 50, rally: 0 }, mods());
    const d = debrief(b);
    expect(b.winner).toBe('attacker');
    expect(d.verdict).toMatch(/win/);
    expect(d.reasons.some((r) => r.good && /power/.test(r.text))).toBe(true);
    expect(d.reasons.some((r) => /Rift Legion full set/.test(r.text))).toBe(true);
  });
  it('explains a loss and suggests what to change', () => {
    const b = simulateBattle({ rngSeed: 3 }, { ironclad: 50, rifleman: 50, sapper: 0, rally: 0 }, mods(), { ironclad: 300, rifleman: 300, sapper: 100, rally: 0 }, mods());
    const d = debrief(b, { fortified: true });
    expect(b.winner).toBe('defender');
    expect(d.reasons.some((r) => !r.good)).toBe(true);
    expect(d.tips.length).toBeGreaterThan(0);
    expect(d.tips.join(' ')).toMatch(/hero|siege|tier|Goliath/i);
  });
});
