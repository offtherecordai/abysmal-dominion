import { describe, expect, it } from 'vitest';
import { PLOTS } from '../src/data/dome';
import { FLOOR, PAINTED, SLOTS } from '../src/ui/painted';
import { BUILDINGS } from '../src/data/buildings';
import { DECK_EDGE } from '../src/ui/domeart';

describe('painted Dominion layout', () => {
  it('gives every plot a slot on the floor painting', () => {
    for (const p of PLOTS) expect(SLOTS[p.id], p.id).toBeTruthy();
    expect(Object.keys(SLOTS).length).toBe(PLOTS.length);
  });

  it('keeps every pad on the deck, inside the painting', () => {
    for (const [id, [x, y, w]] of Object.entries(SLOTS)) {
      expect(x - w / 2, `${id} left`).toBeGreaterThanOrEqual(0);
      expect(x + w / 2, `${id} right`).toBeLessThanOrEqual(FLOOR.w);
      // the pad's middle lies on the marble floor (inside its traced edge)
      let inside = false;
      for (let i = 0, j = DECK_EDGE.length - 1; i < DECK_EDGE.length; j = i++) {
        const [xi, yi] = DECK_EDGE[i], [xj, yj] = DECK_EDGE[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      expect(inside || id === 'p_magmacore', `${id} on the floor`).toBe(true);
    }
  });

  it('keeps pads apart: two pads never sit closer than about half their combined width', () => {
    const e = Object.entries(SLOTS);
    for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) {
      const [a, [ax, ay, aw]] = e[i], [b, [bx, by, bw]] = e[j];
      // pads are seen at a slant: depth counts about double
      const d = Math.hypot(ax - bx, (ay - by) * 2);
      expect(d, `${a} / ${b}`).toBeGreaterThan((aw + bw) / 2 * 0.95);
    }
  });

  it('has a painting for every building, and each painting is in the repository', async () => {
    const { existsSync } = await import('node:fs');
    for (const b of Object.keys(BUILDINGS)) {
      expect(PAINTED.has(b as never), b).toBe(true);
      expect(existsSync(`public/sprites/buildings/painted/${b}.webp`), `${b}.webp`).toBe(true);
      expect(existsSync(`assets/painted/${b}.png`), `${b}.png`).toBe(true);
    }
  });
});
