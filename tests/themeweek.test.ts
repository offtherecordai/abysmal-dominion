import { describe, expect, it } from 'vitest';
import { THEMES, boostGrants, themeEndsAt, themeOf } from '../src/core/themeweek';
import type { Grant } from '../src/monetization/catalog';

const DAY = 86_400_000;
describe('Themed weeks', () => {
  it('rotates through all six games, one per UTC week, changing on Monday 00:00', () => {
    const mon = Date.UTC(2026, 11, 14); // a Monday
    const seen = new Set<string>();
    for (let w = 0; w < 6; w++) seen.add(themeOf(mon + w * 7 * DAY + 3600_000).game);
    expect(seen.size).toBe(THEMES.length);
    expect(themeOf(mon - 1).id).not.toBe(themeOf(mon).id);
    expect(themeOf(mon + 6 * DAY + 23 * 3600_000).id).toBe(themeOf(mon).id);
    expect(themeEndsAt(mon + DAY)).toBe(mon + 7 * DAY);
  });
  it('boosts resources and manuals of rewarded runs of the featured game only, never Crystals or keys', () => {
    const now = Date.UTC(2026, 11, 15), game = themeOf(now).game, other = THEMES.find((t) => t.game !== game)!.game;
    const shared: Grant = { type: 'resources', bag: { rations: 1000 } };
    const g: Grant[] = [shared, { type: 'skillManuals', amount: 4 }, { type: 'crystals', amount: 60 }, { type: 'goldKeys', amount: 1 }];
    expect(boostGrants(now, game, g, true)).toBe(true);
    expect(g[0]).toEqual({ type: 'resources', bag: { rations: 1500 } });
    expect(g[1]).toEqual({ type: 'skillManuals', amount: 6 });
    expect(g[2]).toEqual({ type: 'crystals', amount: 60 });
    expect(g[3]).toEqual({ type: 'goldKeys', amount: 1 });
    expect(shared).toEqual({ type: 'resources', bag: { rations: 1000 } }); // constants untouched
    const h: Grant[] = [{ type: 'resources', bag: { rations: 1000 } }];
    expect(boostGrants(now, other, h, true)).toBe(false);
    expect(boostGrants(now, game, h, false)).toBe(false);
    expect(h[0]).toEqual({ type: 'resources', bag: { rations: 1000 } });
  });
});
