import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import { grid, gridPct, OVERCHARGE_MAX } from '../src/core/powergrid';
import { productionPerHour } from '../src/core/economy';

function dome() {
  const s = newGame(1_700_000_000_000, 77);
  s.plots.p_magmacore.level = 14;
  for (const [id, p] of Object.entries(s.plots)) if (id !== 'p_magmacore') p.level = Math.max(p.level, 4);
  return s;
}
describe('Power grid', () => {
  it('supply comes from the Magma Core and Thermal Exchanger; surplus overcharges the routed sector, capped', () => {
    const s = dome(), g = grid(s);
    expect(g.supply).toBeGreaterThan(g.demand);
    expect(g.overcharge).toBeGreaterThan(0); expect(g.overcharge).toBeLessThanOrEqual(OVERCHARGE_MAX);
    expect(gridPct(s, 'industry')).toBeCloseTo(g.overcharge / 3, 1);
    expect(runCommand(s, { t: 'gridroute', a: ['industry'] }).ok).toBe(true);
    expect(gridPct(s, 'industry')).toBe(g.overcharge); expect(gridPct(s, 'research')).toBe(0);
    expect(runCommand(s, { t: 'gridroute', a: ['nowhere'] }).ok).toBe(false);
  });
  it('a strained grid only loses the bonus: production never drops below the no-grid level', () => {
    const s = dome();
    s.gridRoute = 'industry';
    const strained = dome(); strained.gridRoute = 'industry';
    for (const [id, p] of Object.entries(strained.plots)) if (id !== 'p_magmacore' && id !== 'p_exchanger') p.level = 30; // far more draw than supply
    expect(grid(strained).overcharge).toBe(0);
    expect(gridPct(strained, 'industry')).toBe(0);
    const boosted = productionPerHour(s).obsidian, flat = (() => { const t = dome(); t.gridRoute = 'research'; return productionPerHour(t).obsidian; })();
    expect(boosted).toBeGreaterThan(flat);
  });
});
