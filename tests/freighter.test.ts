import { describe, expect, it } from 'vitest';
import { DAY, HOUR, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import * as X from '../src/core/sublevel';
import * as Fr from '../src/core/ops/freighterEscort';
import { COLLECTION, KEY, handleLoad, setupLeaderboards } from '../server/src/game';
import { publishFreighter, handleFreighterRaid, handleFreighterTargets, setupFreighterBoard } from '../server/src/freighter';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = Date.UTC(2026, 11, 6, 9);
const logger = { info() {}, debug() {}, warn() {}, error() {} } as unknown as nkruntime.Logger;
function hero(s: GameState, id: string, level = 1, stars = 1) { s.heroes[id] = { id, stars, step: (stars - 1) * 5, level, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} }; }
function strong(s: GameState, level = 60) {
  for (const id of ['gideon', 'soren', 'mara', 'silas', 'caspian']) hero(s, id, level, 5);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 5000;
  X.setFormation(s, X.autoFormation(s));
}
function game(level = 60): GameState { const s = newGame(T0); strong(s, level); return s; }
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
const amountOf = (gs: { type: string; amount?: number }[], type: string) => gs.filter((g) => g.type === type).reduce((n, g) => n + (g.amount ?? 0), 0);

describe('Sunken Freighter Escort: dispatching', () => {
  it('two dispatch permits a day, reset at 00:00 UTC', () => {
    const s = game();
    expect(run(s, 'ofrlaunch').ok).toBe(true);
    expect(run(s, 'ofrlaunch').ok).toBe(true);
    expect(run(s, 'ofrlaunch').reason).toMatch(/permits/i);
    advance(s, T0 + DAY);
    expect(Fr.dispatchesLeft(s)).toBe(2);
  });

  it('a freighter needs an escort, takes four hours and delivers its cargo plus a Transit Voucher', () => {
    const s = newGame(T0);
    for (const id of Object.keys(s.heroes)) delete s.heroes[id];
    expect(run(s, 'ofrlaunch').reason).toMatch(/Escort Squad/);
    strong(s);
    const before = s.combatManuals;
    expect(run(s, 'ofrlaunch').ok).toBe(true);
    const x = Fr.atSea(s)[0];
    expect(x.arriveAt - x.departAt).toBe(Fr.TRANSIT_MS);
    // Keep the sector raiders away so the whole cargo arrives.
    x.ambushDone = true;
    advance(s, T0 + 3 * HOUR);
    expect(Fr.atSea(s)).toHaveLength(1);
    advance(s, T0 + 4 * HOUR + 1000);
    expect(Fr.atSea(s)).toHaveLength(0);
    expect(s.combatManuals - before).toBe(amountOf(x.cargo as never, 'combatManuals'));
    expect(s.materials.transitVouchers).toBe(1);
    expect(Fr.freighter(s).log[0].kind).toBe('delivered');
  });

  it('manifest upgrades never lower the tier, cost a voucher or Crystals, and a Hadal Vault comes within ten rolls', () => {
    const s = game();
    s.crystals = 10_000;
    expect(run(s, 'ofrupgrade', 'voucher').reason).toMatch(/Voucher/);
    let last = 0, rolls = 0;
    while (Fr.freighter(s).manifest < 2) {
      const before = s.crystals;
      expect(run(s, 'ofrupgrade', 'crystals').ok).toBe(true);
      expect(before - s.crystals).toBe(Fr.UPGRADE_CRYSTALS);
      expect(Fr.freighter(s).manifest).toBeGreaterThanOrEqual(last);
      last = Fr.freighter(s).manifest; rolls++;
    }
    expect(rolls).toBeLessThanOrEqual(Fr.VAULT_PITY);
    expect(run(s, 'ofrupgrade', 'crystals').reason).toMatch(/Hadal Vault/);
    expect(run(s, 'ofrlaunch').ok).toBe(true);
    const x = Fr.atSea(s)[0];
    expect(x.tier).toBe(2);
    expect(x.cargo.some((g) => g.type === 'bioSignatures' && g.heroId !== 'universal')).toBe(true);
    expect(x.cargo.some((g) => g.type === 'material' && g.id === 'schematics')).toBe(true);
    expect(Fr.freighter(s).manifest).toBe(0); // the next freighter starts over
  });

  it('the escort submarine buffs the escort: Sentinel hull, Striker attack', () => {
    const s = game(), escort = Fr.escortSquad(s);
    const plain = Fr.escortUnits(s, { escort, sub: 'sentinel' })[0];
    const strike = Fr.escortUnits(s, { escort, sub: 'striker' })[0];
    expect(plain.maxHp).toBeGreaterThan(strike.maxHp);
    expect(strike.atk).toBeGreaterThan(plain.atk);
    expect(run(s, 'ofrsub', 'scout').ok).toBe(false);
    expect(run(s, 'ofrsub', 'striker').ok).toBe(true);
  });

  it('escort heroes stay free for the Sub-Level Push', () => {
    const s = game();
    run(s, 'ofrescort', X.formation(s));
    expect(run(s, 'ofrlaunch').ok).toBe(true);
    expect(run(s, 'xfight', 1, 'quick').ok).toBe(true);
  });

  it('a backup guard boards only Reinforced and Hadal Vault freighters, and raiders face the stronger guard', () => {
    const s = game();
    run(s, 'ofrlaunch');
    const blue = Fr.atSea(s)[0];
    expect(Fr.simulatedBackup(s, blue.id, [{ name: 'Ally', power: 1 }]).ok).toBe(false);
    Fr.freighter(s).manifest = 1;
    run(s, 'ofrlaunch');
    const purple = Fr.atSea(s).find((x) => x.tier === 1)!;
    expect(Fr.simulatedBackup(s, purple.id, []).ok).toBe(false);
    expect(Fr.simulatedBackup(s, purple.id, [{ name: 'Ally', power: 1 }]).ok).toBe(true);
    expect(purple.backup?.name).toBe('Ally');
    expect(Fr.simulatedBackup(s, purple.id, [{ name: 'Ally', power: 1 }]).ok).toBe(false);
    const d = Fr.defendingUnits(s, purple);
    const escortPower = Fr.escortUnits(s, purple).reduce((n, u) => n + u.maxHp, 0);
    expect(d.units.reduce((n, u) => n + u.maxHp, 0)).toBeGreaterThanOrEqual(escortPower * 0.85);
  });
});

describe('Sunken Freighter Escort: ambush raids', () => {
  it('four simulated rivals, the same on every machine, changed by Refresh Radar (10 s cooldown)', () => {
    const s = game();
    const a = Fr.botRivals(s), b = Fr.botRivals(structuredClone(s));
    expect(a).toHaveLength(4);
    expect(a.map((r) => r.id)).toEqual(b.map((r) => r.id));
    expect(run(s, 'ofrradar').ok).toBe(true);
    expect(run(s, 'ofrradar').ok).toBe(false);
    expect(Fr.botRivals(s)[0].id).not.toBe(a[0].id);
  });

  it('a won ambush takes 20% of the cargo; three permits a day; one ambush per freighter', () => {
    const s = game(90);
    const targets = Fr.botRivals(s);
    const easy = targets[0];
    const before = s.combatManuals, crystals = s.crystals;
    const r = run(s, 'ofrraid', 0);
    expect(r.ok).toBe(true);
    if (r.won) {
      const took = Fr.shareOf(easy.cargo, Fr.STEAL_SHARE);
      expect(s.combatManuals - before).toBe(amountOf(took as never, 'combatManuals'));
      expect(s.crystals - crystals).toBe(amountOf(took as never, 'crystals'));
    }
    expect(run(s, 'ofrraid', 0).reason).toMatch(/already ambushed/);
    run(s, 'ofrraid', 1); run(s, 'ofrraid', 2);
    expect(Fr.raidsLeft(s)).toBe(0);
    expect(run(s, 'ofrraid', 3).reason).toMatch(/Permits/);
  });

  it('a freighter is robbed twice at most, so its owner always keeps 60%', () => {
    const cargo = Fr.cargoFor(1, 10, 1);
    const twice = Fr.deliveredCargo({ cargo, raids: [1, 2].map(() => ({ at: 0, by: 'x', name: 'x', tag: '', won: true, took: [], real: false })) });
    const amount = (gs: typeof cargo) => gs.reduce((n, g) => n + ('amount' in g ? g.amount : 0), 0);
    expect(amount(twice)).toBeGreaterThanOrEqual(Math.floor(amount(cargo) * 0.6) - cargo.length);
    const s = game();
    const capped = { ...Fr.botRivals(s)[0], raids: Fr.RAID_CAP };
    expect(Fr.ambush(s, capped, []).ok).toBe(false);
  });

  it('a sector raider band can strike in transit; a raid you lose can be answered with one Revenge Raid', () => {
    // Find a voyage that meets raiders and loses: a weak escort on a few seeds.
    let found: GameState | null = null;
    for (let seed = 1; seed < 60 && !found; seed++) {
      const s = game(1);
      Fr.freighter(s).seed = seed;
      run(s, 'ofrlaunch');
      advance(s, T0 + 5 * HOUR);
      if (Fr.freighter(s).log.some((e) => e.kind === 'raided')) found = s;
    }
    expect(found).not.toBeNull();
    const s = found!;
    const entry = Fr.freighter(s).log.find((e) => e.kind === 'raided')!;
    expect(entry.revenge).toBe(true);
    expect(entry.grants.length).toBeGreaterThan(0);
    strong(s, 90);
    const permits = Fr.raidsLeft(s);
    const r = run(s, 'ofrrevenge', entry.id);
    expect(r.ok).toBe(true);
    expect(Fr.raidsLeft(s)).toBe(permits); // revenge uses no permit
    expect(Fr.freighter(s).log.find((e) => e.id === entry.id)!.revenge).toBe(false);
    expect(run(s, 'ofrrevenge', entry.id).ok).toBe(false);
  });

  it('freighters, permits and the telemetry log survive a save', () => {
    const s = game();
    run(s, 'ofrlaunch'); run(s, 'ofrraid', 0);
    const back = deserialize(serialize(s))!;
    expect(Fr.atSea(back)).toHaveLength(1);
    expect(Fr.dispatchesLeft(back)).toBe(1);
    expect(Fr.raidsLeft(back)).toBe(2);
    expect(Fr.freighter(back).log.length).toBe(Fr.freighter(s).log.length);
  });
});

describe('Sunken Freighter Escort on the game server', () => {
  const A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b2';
  const edit = (nk: FakeNakama, id: string, fn: (s: GameState) => void) => {
    const k = `${id}/${COLLECTION}/${KEY}`, o = nk.storage.get(k)!;
    const s = deserialize(JSON.stringify(o.value))!; fn(s);
    nk.storage.set(k, { value: JSON.parse(serialize(s)), version: o.version + 'x' });
    publishFreighter(nk, id, s, logger);
  };
  const setup = () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger); setupFreighterBoard(nk, logger);
    const t = T0; const now = () => t;
    for (const id of [A, B]) handleLoad(ctxFor(id), nk, now);
    edit(nk, A, (s) => strong(s, 90));
    edit(nk, B, (s) => { strong(s, 1); s.now = t; Fr.freighter(s).manifest = 1; runCommand(s, { t: 'ofrlaunch' }); Fr.atSea(s)[0].ambushDone = true; });
    return { nk, now };
  };

  it('lists a real freighter on the radar and an ambush robs it, with a line in the owner\'s log', () => {
    const { nk, now } = setup();
    const rivals = handleFreighterTargets(ctxFor(A), nk, now).rivals;
    expect(rivals).toHaveLength(1);
    expect(rivals[0].owner).toBe(B);
    const fid = rivals[0].id.split(':')[2];
    const out = handleFreighterRaid(ctxFor(A), nk, JSON.stringify({ target: B, fid }), now, logger);
    expect(out.result.ok).toBe(true);
    const b = handleLoad(ctxFor(B), nk, now).state;
    const x = Fr.freighter(b).fleet[0];
    expect(x.raids).toHaveLength(1);
    expect(Fr.freighter(b).log[0].who).toBe(A);
    if (out.result.won) expect(Fr.freighter(b).log[0].revenge).toBe(true);
    // Robbed today: not offered again.
    expect(handleFreighterTargets(ctxFor(A), nk, now).rivals).toHaveLength(0);
  });

  it('Covenant teammates never see or raid each other', () => {
    const { nk, now } = setup();
    for (const id of [A, B]) edit(nk, id, (s) => { s.pact = { id: 'pact-1', name: 'Tide', tag: 'TD' }; });
    expect(handleFreighterTargets(ctxFor(A), nk, now).rivals).toHaveLength(0);
    const fid = Fr.freighter(handleLoad(ctxFor(B), nk, now).state).fleet[0].id;
    expect(handleFreighterRaid(ctxFor(A), nk, JSON.stringify({ target: B, fid }), now, logger).result.reason).toMatch(/Covenant/);
  });
});
