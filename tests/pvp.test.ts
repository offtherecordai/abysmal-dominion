import { describe, expect, it } from 'vitest';
import { newGame, HOUR, DAY, MIN } from '../src/core/state';
import { advance } from '../src/core/tick';
import * as V from '../src/core/pvp';
import { addWounded, hospitalCap, vaultProtected } from '../src/core/economy';
import { homeTile } from '../src/core/world';
import { StoreService } from '../src/monetization/store';

const T0 = 1_700_000_000_000;
const army = (s: ReturnType<typeof newGame>, n: number) => { s.troops = { ironclad: n, rifleman: n, sapper: n, rally: 0 }; };

describe('newcomer peace & shields', () => {
  it('new players start protected for 3 days and are never raided in that time', () => {
    const s = newGame(T0);
    expect(V.inPeace(s)).toBe(true);
    advance(s, T0 + V.PEACE_DAYS * DAY - HOUR);
    expect(s.pvp.history.filter((h) => h.dir === 'in')).toHaveLength(0);
    expect(s.pvp.incoming).toBeNull();
  });
  it('attacking another commander ends peace and drops shields', () => {
    const s = newGame(T0); army(s, 50);
    const t = V.pvpTargets(s).find((x) => !x.shielded)!;
    expect(V.launchRaid(s, t.id, { ironclad: 30, rifleman: 30, sapper: 30, rally: 0 }, null).ok).toBe(true);
    expect(V.protectedNow(s)).toBe(false);
  });
  it('gem shields block incoming raids', async () => {
    const s = newGame(T0); s.gems = 5000;
    expect((await new StoreService().purchase(s, 'shield_24h')).ok).toBe(true);
    s.pvp.peaceUntil = s.now;
    expect(V.shielded(s)).toBe(true);
    s.pvp.nextIncomingAt = s.now + 10 * MIN;
    advance(s, s.now + 20 * HOUR);
    expect(s.pvp.history.filter((h) => h.dir === 'in')).toHaveLength(0);
  });
});

describe('raiding', () => {
  it('scouting costs rations and reveals the garrison for an hour', () => {
    const s = newGame(T0);
    const t = V.pvpTargets(s)[0];
    const r = s.resources.rations;
    expect(V.scout(s, t.id).ok).toBe(true);
    expect(s.resources.rations).toBeLessThan(r);
    expect(V.isScouted(s, t.id)).toBe(true);
    s.now += 2 * HOUR;
    expect(V.isScouted(s, t.id)).toBe(false);
  });
  it('a strong raid wins, carries loot home, and the target refills over time', () => {
    const s = newGame(T0); army(s, 400); s.plots.p_barracks.level = 10;
    const t = V.pvpTargets(s).find((x) => !x.shielded)!;
    const before = s.resources.obsidian;
    expect(V.launchRaid(s, t.id, { ironclad: 170, rifleman: 170, sapper: 170, rally: 0 }, null).ok).toBe(true);
    advance(s, s.marches[0].returnAt);
    expect(s.pvp.history[0]).toMatchObject({ dir: 'out', won: true });
    expect(s.resources.obsidian).toBeGreaterThan(before);
    expect(s.stats.raidsWon).toBe(1);
    const after = V.targetById(s, t.id)!;
    expect(after.loot.obsidian!).toBeLessThan(t.loot.obsidian!);
  });
  it('shielded targets cannot be raided', () => {
    let s = newGame(T0), found = false;
    for (let h = 0; h < 200 && !found; h += 8) { s.now = T0 + h * HOUR; const t = V.pvpTargets(s).find((x) => x.shielded); if (t) { army(s, 50); expect(V.launchRaid(s, t.id, { ironclad: 10, rifleman: 0, sapper: 0, rally: 0 }, null).ok).toBe(false); found = true; } }
    expect(found).toBe(true);
    s = newGame(T0);
  });
});

describe('being raided', () => {
  it('warns ahead, then a lost defense loses only unprotected resources and grants an emergency shield', () => {
    const s = newGame(T0);
    s.pvp.peaceUntil = s.now; s.troops = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };
    s.resources.obsidian = vaultProtected(s) + 10000;
    s.pvp.nextIncomingAt = s.now + 20 * MIN;
    advance(s, s.now + 6 * MIN);
    expect(s.pvp.incoming).not.toBeNull();
    advance(s, s.pvp.incoming!.arriveAt + 1000);
    const h = s.pvp.history[0];
    expect(h).toMatchObject({ dir: 'in', won: false });
    expect(h.loot.obsidian).toBe(Math.floor(10000 * V.RAID_LOOT_PCT));
    expect(s.resources.obsidian).toBeGreaterThanOrEqual(vaultProtected(s));
    expect(V.shielded(s)).toBe(true);
  });
  it('relocating shakes off an incoming raid', () => {
    const s = newGame(T0); s.gems = 5000;
    s.pvp.peaceUntil = s.now; s.pvp.nextIncomingAt = s.now + 10 * MIN;
    advance(s, s.now + MIN);
    expect(s.pvp.incoming).not.toBeNull();
    const before = homeTile(s.world).id;
    expect(V.relocate(s).ok).toBe(true);
    expect(homeTile(s.world).id).not.toBe(before);
    expect(s.pvp.incoming).toBeNull();
    expect(s.gems).toBe(5000 - V.RELOCATE_RANDOM_GEMS);
  });
});

describe('infirmary', () => {
  it('casualties beyond hospital capacity die', () => {
    const s = newGame(T0);
    const cap = hospitalCap(s);
    expect(addWounded(s, 'ironclad', cap + 50)).toBe(50);
    expect(s.wounded.ironclad).toBe(cap);
  });
});

describe('matchmaking', () => {
  it('always offers targets, even far above the simulated population', () => {
    const s = newGame(T0); s.plots.p_obelisk.level = 30;
    expect(V.pvpTargets(s)).toHaveLength(10);
  });
});
