import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { marchSlots } from '../src/core/actions';
import { purchasesRemaining } from '../src/monetization/store';
import { SKU_BY_ID } from '../src/monetization/catalog';
import { STATE_LAUNCH } from '../src/core/stateage';

const game = (owner: boolean) => { const s = newGame(STATE_LAUNCH + 2 * 3600_000, 7); advance(s, s.now); s.isDeveloperOwner = owner; return s; };
const run = (s: ReturnType<typeof game>, t: string, ...a: unknown[]) => runCommand(s, { t, a } as never);

describe('Enforcer: Free Shop Packs', () => {
  it('a normal player can neither switch it on nor claim a pack', () => {
    const s = game(false);
    expect(run(s, 'enforcer', 'freepacks').ok).toBe(false);
    s.enforcer = { overdrive: false, freePacks: true }; // even a hand-edited save
    const before = s.marchPacks ?? 0;
    expect(run(s, 'enforcerclaim', 'march_pack_1').ok).toBe(false);
    expect(s.marchPacks ?? 0).toBe(before);
  });

  it('the owner claims a real-money pack for $0: all its items, no payment recorded', () => {
    const s = game(true);
    expect(run(s, 'enforcerclaim', 'march_pack_2').ok).toBe(false); // OFF by default
    expect(run(s, 'enforcer', 'freepacks').ok).toBe(true);
    expect(s.enforcer?.freePacks).toBe(true);
    const crystals = s.crystals, packs = s.batteryPacks, spend = s.totalSpendUsd;
    expect(run(s, 'enforcerclaim', 'march_pack_2').ok).toBe(true);
    expect(s.marchPacks).toBe(1);
    expect(s.crystals).toBe(crystals + 300);
    expect(s.batteryPacks).toBe(packs + 4);
    expect(s.totalSpendUsd).toBe(spend);
    expect(s.purchases.length).toBe(0);
    expect(purchasesRemaining(s, SKU_BY_ID.march_pack_2)).toBe(0);
    expect(run(s, 'enforcerclaim', 'march_pack_2').ok).toBe(false); // one-time pack: already owned
  });

  it('Overdrive and Free Shop Packs switch independently', () => {
    const s = game(true);
    run(s, 'enforcer', 'freepacks'); run(s, 'enforcer', 'overdrive');
    expect(s.enforcer).toEqual({ overdrive: true, freePacks: true });
    run(s, 'enforcer', 'freepacks');
    expect(s.enforcer).toEqual({ overdrive: true, freePacks: false });
  });

  it('Unlock all March Packs: +3 queues, and the Shop shows all three as owned', () => {
    const s = game(true), base = marchSlots(s);
    expect(run(s, 'enforcer', 'marchpacks').ok).toBe(true);
    expect(s.marchPacks).toBe(3);
    expect(marchSlots(s)).toBe(Math.min(8, base + 3));
    for (const id of ['march_pack_1', 'march_pack_2', 'march_pack_3']) expect(purchasesRemaining(s, SKU_BY_ID[id])).toBe(0);
    expect(run(game(false), 'enforcer', 'marchpacks').ok).toBe(false);
  });
});
