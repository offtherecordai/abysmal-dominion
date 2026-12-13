import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { MARCH_BASE, MARCH_MAX, marchSlots } from '../src/core/actions';
import { applyGrants } from '../src/core/grants';
import { SKU_BY_ID } from '../src/monetization/catalog';
import { purchaseBlock, skuVisible } from '../src/monetization/store';
import { RESEARCH_BY_ID } from '../src/data/research';
import { STATE_LAUNCH } from '../src/core/stateage';

const game = () => { const s = newGame(STATE_LAUNCH + 2 * 3600_000, 7); advance(s, s.now); return s; };

describe('March queues: 3 base, +2 research, +3 March Packs, 8 at most', () => {
  it('every commander starts with 3', () => {
    const s = game();
    expect(MARCH_BASE).toBe(3);
    expect(marchSlots(s)).toBeGreaterThanOrEqual(3);
  });

  it('Fleet Coordination I and II add one each', () => {
    const s = game(), base = marchSlots(s);
    expect(RESEARCH_BY_ID.fleet_coord_1.effects).toEqual([{ kind: 'marchQueue', pct: 1 }]);
    s.research.fleet_coord_1 = 1; expect(marchSlots(s)).toBe(Math.min(MARCH_MAX, base + 1));
    s.research.fleet_coord_2 = 1; expect(marchSlots(s)).toBe(Math.min(MARCH_MAX, base + 2));
  });

  it('three March Packs add one each, and the total never passes 8', () => {
    const s = game();
    s.research.fleet_coord_1 = 1; s.research.fleet_coord_2 = 1;
    const before = marchSlots(s);
    for (const id of ['march_pack_1', 'march_pack_2', 'march_pack_3']) applyGrants(s, SKU_BY_ID[id].grants);
    expect(s.marchPacks).toBe(3);
    expect(marchSlots(s)).toBe(Math.min(MARCH_MAX, before + 3));
    applyGrants(s, [{ type: 'marchQueue', amount: 5 }]);
    expect(s.marchPacks).toBe(3);
    expect(marchSlots(s)).toBeLessThanOrEqual(MARCH_MAX);
  });

  it('a March Pack is not sold once all 8 queues are open', () => {
    const s = game();
    s.research.fleet_coord_1 = 1; s.research.fleet_coord_2 = 1; s.marchPacks = 3;
    expect(marchSlots(s)).toBe(MARCH_MAX);
    const sku = SKU_BY_ID.march_pack_1;
    expect(skuVisible(s, sku)).toBe(false);
    expect(purchaseBlock(s, sku)).not.toBeNull();
  });
});
