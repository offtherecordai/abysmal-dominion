import { describe, expect, it } from 'vitest';
import { DAY, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { productionPerHour } from '../src/core/economy';
import { classMods } from '../src/core/systems/bonuses';
import * as Vt from '../src/core/systems/pressureVault';
import { VAULT_PADS } from '../src/core/systems/state';
import { COLLECTION, KEY, handleLoad, setupLeaderboards } from '../server/src/game';
import { handleVaultPulse, handleVaultView } from '../server/src/vault';
import { FakeNakama, ctxFor } from './fakeNakama';

const T0 = Date.UTC(2026, 11, 6, 9);
const logger = { info() {}, debug() {}, warn() {}, error() {} } as unknown as nkruntime.Logger;
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function game(): GameState { const s = newGame(T0); advance(s, T0); return s; }

describe('Dome Observation Vault', () => {
  it('starts with one open sector; sectors open with Bore Drills or Abyssal Alloy', () => {
    const s = game(), v = Vt.vault(s);
    expect(v.sectors).toBe(1);
    expect(v.pads).toHaveLength(VAULT_PADS);
    expect(run(s, 'vaultexpand', 'drills').ok).toBe(false);
    s.materials.boreDrills = Vt.SECTOR_DRILLS[2];
    expect(run(s, 'vaultexpand', 'drills').ok).toBe(true);
    expect(s.materials.boreDrills).toBe(0);
    s.resources.orichalcum = Vt.SECTOR_ALLOY[3];
    expect(run(s, 'vaultexpand', 'alloy').ok).toBe(true);
    expect(Vt.vault(s).sectors).toBe(3);
    expect(s.resources.orichalcum).toBe(0);
  });

  it('buys pieces once, mounts them on open pads only, and moves a mounted piece', () => {
    const s = game();
    expect(run(s, 'vaultplace', 0, 'glowkelp').ok).toBe(false); // not owned yet
    s.resources.rations = 10_000;
    expect(run(s, 'vaultbuy', 'glowkelp').ok).toBe(true);
    expect(s.resources.rations).toBe(7_500);
    expect(run(s, 'vaultbuy', 'glowkelp').ok).toBe(false);
    expect(run(s, 'vaultplace', 5, 'glowkelp').ok).toBe(false); // sector 2 is sealed
    expect(run(s, 'vaultplace', 0, 'glowkelp').ok).toBe(true);
    expect(run(s, 'vaultplace', 3, 'glowkelp').ok).toBe(true);
    expect(Vt.vault(s).pads.slice(0, 4)).toEqual([null, null, null, 'glowkelp']);
    expect(run(s, 'vaultplace', 3, '').ok).toBe(true);
    expect(Vt.placed(Vt.vault(s))).toEqual([]);
  });

  it('milestone trophies unlock from what the commander has done', () => {
    const s = game();
    expect(Vt.available(s, 'kraken_cranium')).toBe(false);
    s.stats.rallies = 25;
    expect(Vt.available(s, 'kraken_cranium')).toBe(true);
    expect(run(s, 'vaultplace', 0, 'kraken_cranium').ok).toBe(true);
    expect(run(s, 'vaultbuy', 'kraken_cranium').ok).toBe(false); // trophies are earned, not sold
  });

  it('the Habitation Rating feeds production and Hullguard hull', () => {
    const s = game();
    const before = productionPerHour(s).rations, hp0 = classMods(s).ironclad.hp;
    s.stats.rallies = 25; s.crystals = 1_000; s.resources.rations = 10_000;
    run(s, 'vaultplace', 0, 'kraken_cranium');
    run(s, 'vaultbuy', 'glowkelp'); run(s, 'vaultplace', 1, 'glowkelp');
    expect(Vt.rating(Vt.vault(s))).toBe(150);
    expect(Vt.ratingTier(150)).toBe(1);
    const b = Vt.buffs(s);
    expect(b.production).toBe(1 + 0.5);
    expect(classMods(s).ironclad.hp).toBe(hp0 + 2);
    expect(productionPerHour(s).rations).toBeGreaterThan(before);
  });

  it('five Sonar Pulses a day, one per Vault, both sides gain the gift', () => {
    const s = game(), r0 = s.resources.rations;
    const other = game(), o0 = other.resources.rations;
    for (const id of ['a', 'b', 'c', 'd', 'e']) expect(Vt.sendPulse(s, id).ok).toBe(true);
    expect(Vt.sendPulse(s, 'f').ok).toBe(false);
    expect(Vt.sendPulse(s, 'a').ok).toBe(false);
    expect(s.resources.rations).toBe(r0 + 5 * Vt.PULSE_GIFT.rations!);
    Vt.receivePulse(other, 'Tide');
    expect(other.resources.rations).toBe(o0 + Vt.PULSE_GIFT.rations!);
    expect(Vt.vault(other).got).toBe(1);
    s.now += DAY;
    expect(Vt.pulsesLeft(s)).toBe(Vt.PULSES_PER_DAY);
  });

  it('offline neighbour Vaults are seeded and stable', () => {
    const a = Vt.neighbourVault('rival-1', 30_000), b = Vt.neighbourVault('rival-1', 30_000);
    expect(a).toEqual(b);
    expect(Vt.placed(a).every((id) => !!Vt.ITEM_BY_ID[id])).toBe(true);
    expect(a.pads.slice(a.sectors * 4).every((x) => x === null)).toBe(true);
  });

  it('survives a save round-trip', () => {
    const s = game();
    s.resources.rations = 10_000; run(s, 'vaultbuy', 'glowkelp'); run(s, 'vaultplace', 2, 'glowkelp');
    const back = deserialize(serialize(s))!;
    expect(Vt.vault(back).pads[2]).toBe('glowkelp');
    expect(Vt.vault(back).owned).toEqual(['glowkelp']);
  });
});

describe('Observation Vault on the game server', () => {
  const A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b2';
  const setup = () => {
    const nk = new FakeNakama(); setupLeaderboards(nk, logger);
    const now = () => T0;
    for (const id of [A, B]) handleLoad(ctxFor(id), nk, now);
    const k = `${B}/${COLLECTION}/${KEY}`, o = nk.storage.get(k)!;
    const s = deserialize(JSON.stringify(o.value))!;
    s.resources.rations = 10_000; runCommand(s, { t: 'vaultbuy', a: ['glowkelp'] }); runCommand(s, { t: 'vaultplace', a: [1, 'glowkelp'] });
    nk.storage.set(k, { value: JSON.parse(serialize(s)), version: o.version + 'x' });
    return { nk, now };
  };

  it('shows another commander only their public layout', () => {
    const { nk, now } = setup();
    const v = handleVaultView(ctxFor(A), nk, JSON.stringify({ target: B }), now);
    expect(v.vault.pads[1]).toBe('glowkelp');
    expect(v.vault.owned).toEqual([]);
    expect(v.rating).toBe(30);
    expect(v.pinged).toBe(false);
  });

  it('a Sonar Pulse writes both saves once a day, and the offline command is refused online', () => {
    const { nk, now } = setup();
    const a0 = handleLoad(ctxFor(A), nk, now).state.resources.rations, b0 = handleLoad(ctxFor(B), nk, now).state.resources.rations;
    const r = handleVaultPulse(ctxFor(A), nk, JSON.stringify({ target: B }), now, logger);
    expect(r.result.ok).toBe(true);
    expect(r.state.resources.rations).toBe(a0 + Vt.PULSE_GIFT.rations!);
    const b = handleLoad(ctxFor(B), nk, now).state;
    expect(b.resources.rations).toBe(b0 + Vt.PULSE_GIFT.rations!);
    expect(Vt.vault(b).got).toBe(1);
    expect(handleVaultPulse(ctxFor(A), nk, JSON.stringify({ target: B }), now, logger).result.ok).toBe(false);
    expect(handleVaultView(ctxFor(A), nk, JSON.stringify({ target: B }), now).pinged).toBe(true);
    expect(() => handleVaultPulse(ctxFor(A), nk, JSON.stringify({ target: A }), now, logger)).toThrow();
  });
});
