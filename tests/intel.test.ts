import { describe, expect, it } from 'vitest';
import { newGame, HOUR } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { INTEL_REFRESH_MS, intelAlerts, intelXpNeed, nextIntelRefresh, type IntelContact } from '../src/core/intel';
import { deserialize, serialize } from '../src/core/save';

const T0 = Date.UTC(2026, 11, 4, 1, 0, 0);
const fresh = () => { const s = newGame(T0); advance(s, T0); s.troops = { ironclad: 2000, rifleman: 2000, sapper: 2000, rally: 0 }; s.plots.p_barracks.level = 30; return s; };
const find = (s: ReturnType<typeof newGame>, kind: IntelContact['kind']) => s.intel.contacts.find((c) => c.kind === kind && c.status === 'new');
const squad = { ironclad: 400, rifleman: 400, sapper: 400, rally: 0 };

describe('Sonar Radar Intel', () => {
  it('logs a batch of 5 contacts on open-trench cells, with a 6-hour refresh', () => {
    const s = fresh();
    expect(s.intel.contacts).toHaveLength(5);
    for (const c of s.intel.contacts) expect(s.world.cells.find((t) => t.id === c.tileId)?.kind).toBe('trench');
    expect(new Set(s.intel.contacts.map((c) => c.tileId)).size).toBe(5);
    expect(nextIntelRefresh(s)).toBe(Date.UTC(2026, 11, 4, 6, 0, 0));
    expect(intelAlerts(s)).toBe(5);
    runCommand(s, { t: 'intelseen' });
    expect(intelAlerts(s)).toBe(0);
    const before = s.intel.contacts.map((c) => c.id).join();
    advance(s, T0 + INTEL_REFRESH_MS);
    expect(s.intel.contacts.map((c) => c.id).join()).not.toBe(before);
  });

  it('rescue and salvage need no battle and no Searchlight Charge; the reward waits to be claimed', () => {
    let s = fresh(), c: IntelContact | undefined;
    for (let i = 0; i < 40 && !(c = find(s, 'rescue') ?? find(s, 'salvage')); i++) { s.intel.beacons = 1; runCommand(s, { t: 'intelrefresh' }); }
    expect(c).toBeTruthy();
    const charge = s.charge, stamina = s.stamina, crystals = s.crystals;
    expect(runCommand(s, { t: 'inteldispatch', a: [c!.id, { ironclad: 5, rifleman: 0, sapper: 0, rally: 0 }, ''] }).ok).toBe(true);
    expect(s.charge).toBe(charge); expect(s.stamina).toBe(stamina);
    expect(c!.status).toBe('active');
    expect(runCommand(s, { t: 'inteldispatch', a: [c!.id, { ironclad: 5, rifleman: 0, sapper: 0, rally: 0 }, ''] }).ok).toBe(false);
    advance(s, s.now + HOUR / 2);
    expect(c!.status).toBe('ready');
    expect(s.marches).toHaveLength(0);
    expect(runCommand(s, { t: 'intelclaim', a: [c!.id] }).ok).toBe(true);
    expect(c!.status).toBe('done');
    expect(s.intel.done).toBe(1);
    if (c!.kind === 'salvage') expect(s.crystals).toBeGreaterThan(crystals);
    expect(runCommand(s, { t: 'intelclaim', a: [c!.id] }).ok).toBe(false);
  });

  it('a Leviathan hunt fights; a strong squad wins and the Radar Array levels up from claims', () => {
    const s = fresh();
    s.intel.xp = intelXpNeed(1) - 1;
    let c: IntelContact | undefined;
    for (let i = 0; i < 40 && !(c = find(s, 'hunt')); i++) { s.intel.beacons = 1; runCommand(s, { t: 'intelrefresh' }); }
    expect(c).toBeTruthy();
    expect(runCommand(s, { t: 'inteldispatch', a: [c!.id, squad, ''] }).ok).toBe(true);
    advance(s, s.now + HOUR);
    expect(c!.status).toBe('ready');
    const beacons = s.intel.beacons;
    runCommand(s, { t: 'intelclaim', a: [c!.id] });
    expect(s.intel.level).toBe(2);
    expect(s.intel.beacons).toBe(beacons + 1);
  });

  it('force refresh uses a Sonar Beacon first, then Crystals, and keeps contacts in progress', () => {
    const s = fresh();
    const c = s.intel.contacts[0];
    runCommand(s, { t: 'inteldispatch', a: [c.id, squad, ''] });
    expect(s.intel.beacons).toBe(1);
    expect(runCommand(s, { t: 'intelrefresh' }).ok).toBe(true);
    expect(s.intel.beacons).toBe(0);
    expect(s.intel.contacts).toContain(c);
    s.crystals = 99;
    expect(runCommand(s, { t: 'intelrefresh' }).ok).toBe(false);
    s.crystals = 100;
    expect(runCommand(s, { t: 'intelrefresh' }).ok).toBe(true);
    expect(s.crystals).toBe(0);
  });

  it('old saves get a Radar Array', () => {
    const old = JSON.parse(serialize(newGame(T0)));
    delete old.intel;
    const back = deserialize(JSON.stringify(old))!;
    expect(back.intel.level).toBe(1);
  });
});
