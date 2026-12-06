import { describe, expect, it } from 'vitest';
import { newGame, DAY, MIN } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import {
  CELL_CHARGE, CHARGE_BASE_CAP, CHARGE_REGEN_SEC, HEAVY_CHARGE, REFILL_CHARGE, REFILL_COSTS, SCAN_COST, SWEEP_COST, chargeCap, chargeTimers, refillInfo,
} from '../src/core/economy';
import { deserialize, serialize } from '../src/core/save';
import { purchaseSoft } from '../src/monetization/store';
import { SKU_BY_ID } from '../src/monetization/catalog';
import { PREMIUM } from '../src/data/resources';

const T0 = Date.UTC(2026, 11, 4, 10, 0, 0);

describe('Searchlight Charge', () => {
  it('starts full at 120/120 with spare battery items', () => {
    const s = newGame(T0);
    expect(chargeCap(s)).toBe(CHARGE_BASE_CAP);
    expect(s.charge).toBe(120);
    expect(s.batteryCells).toBeGreaterThan(0);
    expect(s.batteryPacks).toBe(1);
  });

  it('the pool holds 120 Charge whatever the Magma Core level', () => {
    const s = newGame(T0);
    s.plots.p_magmacore.level = 6;
    expect(chargeCap(s)).toBe(CHARGE_BASE_CAP);
    expect(CHARGE_BASE_CAP).toBe(120);
  });

  it('Scan costs 10 and SWEEP costs 20, fixed, and both are refused without enough Charge', () => {
    const s = newGame(T0);
    expect(runCommand(s, { t: 'searchlight', a: ['scan'] }).ok).toBe(true);
    expect(s.charge).toBeCloseTo(120 - SCAN_COST, 3);
    expect(runCommand(s, { t: 'searchlight', a: ['sweep'] }).ok).toBe(true);
    expect(s.charge).toBeCloseTo(120 - SCAN_COST - SWEEP_COST, 3);
    s.charge = 15;
    expect(runCommand(s, { t: 'searchlight', a: ['sweep'] })).toMatchObject({ ok: false });
    expect(runCommand(s, { t: 'searchlight', a: ['scan'] }).ok).toBe(true);
    expect(runCommand(s, { t: 'searchlight', a: ['scan'] })).toMatchObject({ ok: false });
    expect(runCommand(s, { t: 'searchlight', a: ['beam'] })).toMatchObject({ ok: false, reason: 'Invalid request' });
    expect(runCommand(s, { t: 'light', a: [5] })).toMatchObject({ ok: false, reason: 'Unknown command' });
  });

  it('regenerates +1 every 5 minutes and stops at the cap', () => {
    const s = newGame(T0);
    s.charge = 100;
    advance(s, s.now + 5 * MIN);
    expect(Math.floor(s.charge + 1e-9)).toBe(101);
    expect(chargeTimers(s, 100.5)).toEqual({ next: CHARGE_REGEN_SEC / 2, full: 19.5 * CHARGE_REGEN_SEC });
    advance(s, s.now + DAY);
    expect(s.charge).toBe(120);
    expect(chargeTimers(s)).toEqual({ next: 0, full: 0 });
  });

  it('battery items add Charge past the cap, and regen pauses until it drops back below', () => {
    const s = newGame(T0);
    const cells = s.batteryCells;
    expect(runCommand(s, { t: 'usebattery', a: ['cell'] }).ok).toBe(true);
    expect(s.charge).toBe(120 + CELL_CHARGE);
    expect(s.batteryCells).toBe(cells - 1);
    expect(runCommand(s, { t: 'usebattery', a: ['pack'] }).ok).toBe(true);
    expect(s.charge).toBe(120 + CELL_CHARGE + HEAVY_CHARGE);
    expect(runCommand(s, { t: 'usebattery', a: ['pack'] })).toMatchObject({ ok: false });
    advance(s, s.now + DAY);
    expect(s.charge).toBe(120 + CELL_CHARGE + HEAVY_CHARGE);
  });

  it('Instant Crystal Refill costs more with each refill and resets at midnight UTC', () => {
    const s = newGame(T0);
    s.crystals = 10_000;
    expect(refillInfo(s)).toEqual({ used: 0, cost: REFILL_COSTS[0] });
    expect(runCommand(s, { t: 'crystalrefill' }).ok).toBe(true);
    expect(s.charge).toBe(120 + REFILL_CHARGE);
    expect(s.crystals).toBe(10_000 - REFILL_COSTS[0]);
    expect(refillInfo(s)).toEqual({ used: 1, cost: REFILL_COSTS[1] });
    for (let i = 1; i < REFILL_COSTS.length; i++) expect(runCommand(s, { t: 'crystalrefill' }).ok).toBe(true);
    expect(refillInfo(s).cost).toBeNull();
    expect(runCommand(s, { t: 'crystalrefill' })).toMatchObject({ ok: false });
    advance(s, Date.UTC(2026, 11, 5, 0, 1, 0));
    expect(refillInfo(s)).toEqual({ used: 0, cost: REFILL_COSTS[0] });
    s.crystals = REFILL_COSTS[0] - 1;
    expect(runCommand(s, { t: 'crystalrefill' })).toMatchObject({ ok: false });
  });

  it('sells Small Cells and Heavy Packs for Crystals, and supply packs for real money', () => {
    const s = newGame(T0);
    const cells = s.batteryCells;
    s.crystals = 30 + 100 + 450;
    expect(purchaseSoft(s, 'battery_cell').ok).toBe(true);
    expect(purchaseSoft(s, 'battery_pack').ok).toBe(true);
    expect(purchaseSoft(s, 'battery_crate').ok).toBe(true);
    expect(s.batteryCells).toBe(cells + 1);
    expect(s.batteryPacks).toBe(1 + 1 + 5);
    expect(s.crystals).toBe(0);
    for (const id of ['battery_cells', 'battery_reactor']) {
      expect(SKU_BY_ID[id].price.kind).toBe('real');
      expect(SKU_BY_ID[id].grants.some((g) => g.type === 'batteryCells')).toBe(true);
    }
  });

  it('carries an old seconds-of-beam battery over as Charge', () => {
    const old = JSON.parse(serialize(newGame(T0)));
    delete old.charge; delete old.batteryCells; delete old.chargeRefills;
    old.battery = 30;
    const back = deserialize(JSON.stringify(old))!;
    expect(back.charge).toBe(60);
    expect('battery' in back).toBe(false);
    expect(back.batteryCells).toBeGreaterThan(0);
    expect(back.chargeRefills).toEqual({ day: 0, count: 0 });
  });

  it('calls the premium currency Crystals', () => {
    expect(PREMIUM.name).toBe('Crystals');
    expect(SKU_BY_ID.crystals_100.name).toContain('Crystals');
  });
});
