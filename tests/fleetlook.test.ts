import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { LOOK_BY_ID, MAX_DECOS, lookOf } from '../src/core/fleetlook';

describe('Fleet cosmetics', () => {
  it('buying spends Crystals once, puts the piece on, and toggling swaps it', () => {
    const s = newGame(Date.now()); s.crystals = 5000;
    expect(runCommand(s, { t: 'lookbuy', a: ['ember'] }).ok).toBe(true);
    expect(s.crystals).toBe(5000 - LOOK_BY_ID.ember.cost);
    expect(lookOf(s).skin).toBe('ember');
    expect(runCommand(s, { t: 'lookbuy', a: ['ember'] }).ok).toBe(false); // owned already
    expect(runCommand(s, { t: 'lookuse', a: ['ember'] }).ok).toBe(true);
    expect(lookOf(s).skin).toBeUndefined();
    expect(runCommand(s, { t: 'lookuse', a: ['glacier'] }).ok).toBe(false); // not owned
  });
  it('refuses without the Crystals and caps decorations at six', () => {
    const s = newGame(Date.now()); s.crystals = 10;
    expect(runCommand(s, { t: 'lookbuy', a: ['sovereign'] })).toMatchObject({ ok: false });
    s.crystals = 99999;
    for (const id of ['lantern_post', 'coral_garden', 'anchor_monument', 'kelp_arch', 'pearl_fountain', 'brass_statue']) expect(runCommand(s, { t: 'lookbuy', a: [id] }).ok).toBe(true);
    expect(lookOf(s).decos).toHaveLength(MAX_DECOS);
    expect(runCommand(s, { t: 'lookuse', a: ['kelp_arch'] }).ok).toBe(true);
    expect(lookOf(s).decos).toHaveLength(MAX_DECOS - 1);
    expect(runCommand(s, { t: 'lookbuy', a: ['nonsense'] }).ok).toBe(false);
  });
});
