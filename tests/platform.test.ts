import { describe, expect, it } from 'vitest';
import { newGame, HOUR } from '../src/core/state';
import { startBuild } from '../src/core/actions';
import { upcoming } from '../src/platform/notify';
import { LANGS, missingKeys } from '../src/platform/i18n';
import { validate, applyLiveOps, pendingMail, claimMail, activeMotd } from '../src/platform/liveops';
import { valueTargets } from '../src/monetization/offers';
import { award, eventWindows } from '../src/core/progress';

const T0 = 1_700_000_000_000;

describe('notifications', () => {
  it('lists upcoming timers soonest-first, including builds and surges', () => {
    const s = newGame(T0); startBuild(s, 'p_magmacore'); s.charge = 0;
    const r = upcoming(s);
    expect(r[0].title).toBe('Construction complete');
    expect(r.map((x) => x.tag)).toEqual(expect.arrayContaining(['stamina', 'surge']));
    for (let i = 1; i < r.length; i++) expect(r[i].at).toBeGreaterThanOrEqual(r[i - 1].at);
  });
});

describe('i18n', () => {
  it('every language translates all tab labels', () => {
    for (const l of LANGS) expect(missingKeys(l.id).filter((k) => k.startsWith('tab.'))).toEqual([]);
  });
});

describe('live-ops config', () => {
  it('clamps tunables and strips dangerous mail grants', () => {
    const cfg = validate({ version: 2, offers: { valueTargets: [50, 0, 5], popupDailyCap: 99, popupCooldownMin: 1 },
      mail: [{ id: 'm1', title: 'Gift', until: '2099-01-01T00:00:00Z', grants: [{ type: 'crystals', amount: 10 }, { type: 'heroUnlock', heroId: 'korrath' }, { type: 'prestigePoints', amount: 9e9 }] }] });
    expect(cfg.offers!.valueTargets).toEqual([12, 1, 5]);
    expect(cfg.offers!.popupDailyCap).toBe(6);
    expect(cfg.offers!.popupCooldownMin).toBe(10);
    expect(cfg.mail![0].grants).toEqual([{ type: 'crystals', amount: 10 }]);
  });
  it('can only tighten pop-up limits and applies value targets', () => {
    const s = newGame(T0);
    applyLiveOps(s, validate({ version: 1, offers: { valueTargets: [8, 6, 5, 4.5, 4], popupDailyCap: 3, popupCooldownMin: 60 } }));
    expect(s.compliance.popupDailyCap).toBe(3);
    expect(s.compliance.popupGlobalCooldownMin).toBe(60);
    expect(valueTargets()[0]).toBe(8);
    applyLiveOps(s, validate({ version: 1 }));
    expect(valueTargets()[0]).toBe(7);
  });
  it('mail is claimable once, MOTD respects its end date', () => {
    const s = newGame(T0);
    applyLiveOps(s, validate({ version: 1, motd: { text: 'Hi', until: '2099-01-01T00:00:00Z' }, mail: [{ id: 'g', title: 'Gift', until: '2099-01-01T00:00:00Z', grants: [{ type: 'crystals', amount: 100 }] }] }));
    expect(activeMotd(s)).toBe('Hi');
    const crystals = s.crystals;
    expect(pendingMail(s)).toHaveLength(1);
    expect(claimMail(s, 'g')).toBe(true);
    expect(s.crystals).toBe(crystals + 100);
    expect(claimMail(s, 'g')).toBe(false);
  });
  it('event point multipliers apply to scoring', () => {
    const s = newGame(T0);
    for (let h = 0; h < 24 * 14 && !eventWindows(s).find((w) => w.def.id === 'trench_kill' && w.active); h++) s.now += HOUR;
    const w = eventWindows(s).find((x) => x.def.id === 'trench_kill' && x.active)!;
    award(s, 'kill', 10); const base = s.events.points[w.key];
    applyLiveOps(s, validate({ version: 1, events: { trench_kill: { pointsMult: 2 } } }));
    award(s, 'kill', 10);
    expect(s.events.points[w.key] - base).toBeCloseTo(base * 2);
    applyLiveOps(s, validate({ version: 1 }));
  });
});
