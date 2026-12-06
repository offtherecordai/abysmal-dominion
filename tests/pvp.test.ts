import { totalPower } from '../src/core/actions';
import { lootScale } from '../src/core/warden';
import { describe, expect, it } from 'vitest';
import { newGame, HOUR, DAY, MIN } from '../src/core/state';
import { advance } from '../src/core/tick';
import * as V from '../src/core/pvp';
import { addWounded, hospitalCap, vaultProtected } from '../src/core/economy';
import { homeTile } from '../src/core/world';
import { tilePos } from '../src/core/mapgeo';
import { runCommand } from '../src/core/commands';
import { StoreService } from '../src/monetization/store';
import { VEIL_BOUNCE, VEIL_CONFIRM, useVeil, veiled } from '../src/core/veil';

const T0 = 1_700_000_000_000;
/** Past the Newcomer Ghost Veil: an ordinary, exposed commander. */
const expose = (s: ReturnType<typeof newGame>) => { s.pvp.veilUntil = s.now; s.pvp.veilKind = null; return s; };
const army = (s: ReturnType<typeof newGame>, n: number) => { s.troops = { ironclad: n, rifleman: n, sapper: n, rally: 0 }; };

describe('Newcomer Ghost Veil', () => {
  it('new players start under a 3-day Ghost Veil and are never raided in that time', () => {
    const s = newGame(T0);
    expect(veiled(s)).toBe(true);
    expect(s.pvp.veilKind).toBe('newcomer');
    expect(s.pvp.veilUntil).toBe(T0 + V.NEWCOMER_VEIL_DAYS * DAY);
    advance(s, T0 + V.NEWCOMER_VEIL_DAYS * DAY - HOUR);
    expect(s.pvp.history.filter((h) => h.dir === 'in')).toHaveLength(0);
    expect(s.pvp.incoming).toBeNull();
  });
  it('attacking another commander asks first, then shatters the veil', () => {
    const s = newGame(T0); army(s, 50);
    const t = V.pvpTargets(s).find((x) => !x.veiled)!;
    const squad = { ironclad: 30, rifleman: 30, sapper: 30, rally: 0 };
    expect(V.launchRaid(s, t.id, squad, null)).toEqual({ ok: false, reason: VEIL_CONFIRM });
    expect(veiled(s)).toBe(true);
    expect(s.troops.ironclad).toBe(50);
    expect(V.launchRaid(s, t.id, squad, null, true).ok).toBe(true);
    expect(veiled(s)).toBe(false);
  });
  it('a Ghost Veil bought with Crystals goes to the inventory and, once raised, blocks incoming raids', async () => {
    const s = expose(newGame(T0)); s.crystals = 5000;
    expect((await new StoreService().purchase(s, 'veil_24h')).ok).toBe(true);
    expect(s.veils['24h']).toBe(1);
    expect(veiled(s)).toBe(false);
    expect(useVeil(s, '24h').ok).toBe(true);
    expect(veiled(s)).toBe(true);
    s.pvp.nextIncomingAt = s.now + 10 * MIN;
    advance(s, s.now + 20 * HOUR);
    expect(s.pvp.history.filter((h) => h.dir === 'in')).toHaveLength(0);
  });
});

describe('raiding', () => {
  it('scouting costs rations and reveals the garrison for an hour', () => {
    const s = expose(newGame(T0));
    const t = V.pvpTargets(s).find((x) => !x.veiled)!;
    const r = s.resources.rations;
    expect(V.scout(s, t.id).ok).toBe(true);
    expect(s.resources.rations).toBeLessThan(r);
    expect(V.isScouted(s, t.id)).toBe(true);
    s.now += 2 * HOUR;
    expect(V.isScouted(s, t.id)).toBe(false);
  });
  it('a strong raid wins, carries loot home, and the target refills over time', () => {
    const s = expose(newGame(T0)); army(s, 400); s.plots.p_barracks.level = 10;
    const t = V.pvpTargets(s).find((x) => !x.veiled)!;
    const before = s.resources.obsidian;
    expect(V.launchRaid(s, t.id, { ironclad: 170, rifleman: 170, sapper: 170, rally: 0 }, null).ok).toBe(true);
    advance(s, s.marches[0].returnAt);
    expect(s.pvp.history[0]).toMatchObject({ dir: 'out', won: true });
    expect(s.resources.obsidian).toBeGreaterThan(before);
    expect(s.stats.raidsWon).toBe(1);
    const after = V.targetById(s, t.id)!;
    expect(after.loot.obsidian!).toBeLessThan(t.loot.obsidian!);
  });
  it('veiled targets can be neither raided nor scouted', () => {
    const s = expose(newGame(T0)); let found = false;
    for (let h = 0; h < 200 && !found; h += 8) {
      s.now = T0 + h * HOUR;
      const t = V.pvpTargets(s).find((x) => x.veiled); if (!t) continue;
      army(s, 50); found = true;
      expect(t.veilUntil).toBeGreaterThan(s.now);
      expect(V.launchRaid(s, t.id, { ironclad: 10, rifleman: 0, sapper: 0, rally: 0 }, null)).toEqual({ ok: false, reason: VEIL_BOUNCE });
      expect(V.scout(s, t.id)).toEqual({ ok: false, reason: VEIL_BOUNCE });
    }
    expect(found).toBe(true);
  });
});

describe('being raided', () => {
  it('warns ahead, then a lost defense loses only unprotected resources and raises an Emergency Ghost Veil', () => {
    const s = expose(newGame(T0));
    s.troops = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };
    s.resources.obsidian = vaultProtected(s) + 10000;
    s.pvp.nextIncomingAt = s.now + 20 * MIN;
    advance(s, s.now + 6 * MIN);
    expect(s.pvp.incoming).not.toBeNull();
    // Anti-bully: the plunder shrinks when the attacker is more than 2.5x the defender's power.
    const k = lootScale(s.pvp.incoming!.power ?? 0, totalPower(s));
    advance(s, s.pvp.incoming!.arriveAt + 1000);
    const h = s.pvp.history[0];
    expect(h).toMatchObject({ dir: 'in', won: false });
    expect(h.loot.obsidian).toBe(Math.floor(10000 * V.RAID_LOOT_PCT * k));
    expect(s.resources.obsidian).toBeGreaterThanOrEqual(vaultProtected(s));
    expect(veiled(s)).toBe(true);
    expect(s.pvp.veilKind).toBe('emergency');
  });
  it('relocating shakes off an incoming raid', () => {
    const s = expose(newGame(T0)); s.crystals = 5000;
    s.pvp.nextIncomingAt = s.now + 10 * MIN;
    advance(s, s.now + MIN);
    expect(s.pvp.incoming).not.toBeNull();
    const before = tilePos(homeTile(s.world)), had = s.teleports.random, crystals = s.crystals;
    expect(runCommand(s, { t: 'relocate', a: [] }).ok).toBe(true);
    const after = tilePos(homeTile(s.world));
    expect(after.x !== before.x || after.y !== before.y).toBe(true);
    expect(s.pvp.incoming).toBeNull();
    // A Random Teleport item is spent, not Crystals.
    expect(s.teleports.random).toBe(had - 1); expect(s.crystals).toBe(crystals);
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
    const s = newGame(T0); s.plots.p_magmacore.level = 30;
    expect(V.pvpTargets(s)).toHaveLength(10);
  });
});
