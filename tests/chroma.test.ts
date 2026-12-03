import { describe, expect, it } from 'vitest';
// @ts-expect-error — plain ESM tool module without type declarations
import { chromaKey, residualKeyPixels, tintedPixels, alphaBounds, crop, minAlpha } from '../tools/chroma-core.mjs';

const px = (...rgba: number[][]) => new Uint8Array(rgba.flat());

describe('chroma key', () => {
  it('makes pure #FF00FF fully transparent and keeps opaque foreground untouched', () => {
    const d = px([255, 0, 255, 255], [20, 40, 60, 255], [217, 180, 90, 255]);
    chromaKey(d);
    expect([...d.slice(0, 4)]).toEqual([0, 0, 0, 0]);
    expect([...d.slice(4, 8)]).toEqual([20, 40, 60, 255]);
    expect([...d.slice(8, 12)]).toEqual([217, 180, 90, 255]);
  });

  it('unmixes anti-aliased edges: 25% black over magenta → black at partial alpha, no fringe', () => {
    // 0.25*black + 0.75*magenta
    const d = px([191, 0, 191, 255]);
    expect(minAlpha(191, 0, 191)).toBeCloseTo(0.251, 2);
    chromaKey(d);
    expect(d[0]).toBeLessThan(5); expect(d[2]).toBeLessThan(5);
    expect(d[3]).toBeGreaterThan(0); expect(d[3]).toBeLessThan(255);
    expect(residualKeyPixels(d)).toBe(0);
  });

  it('soft >50% shadows lose their magenta cast instead of staying opaque purple', () => {
    // 55% dark shadow (26,22,18) over magenta -> (129,12,125); a pure colour-to-alpha pass would keep this opaque & purple.
    const d = px([129, 12, 125, 255]);
    chromaKey(d);
    expect(d[3]).toBeGreaterThan(120); expect(d[3]).toBeLessThan(160);
    expect(Math.abs(d[0] - 26)).toBeLessThan(10); expect(Math.abs(d[2] - 18)).toBeLessThan(10);
    expect(tintedPixels(d)).toBe(0);
  });

  it('light glass over magenta becomes translucent and loses the magenta cast', () => {
    // 60% (127,211,230) over magenta. Underdetermined: the estimator errs towards more opaque (~80%) for cyan.
    const d = px([178, 127, 240, 255]);
    chromaKey(d);
    expect(d[3]).toBeLessThan(230);
    expect(d[1]).toBeGreaterThanOrEqual(d[0]);
    expect(tintedPixels(d)).toBe(0);
  });

  it('crisp mode yields binary alpha', () => {
    const d = px([191, 0, 191, 255], [100, 0, 100, 255]);
    chromaKey(d, { crisp: true });
    expect([0, 255]).toContain(d[3]);
    expect([0, 255]).toContain(d[7]);
  });

  it('trims to visible bounds', () => {
    const w = 4, h = 3;
    const d = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) d.set([255, 0, 255, 255], i * 4);
    d.set([10, 10, 10, 255], (1 * w + 2) * 4);
    chromaKey(d);
    const b = alphaBounds(d, w, h)!;
    expect(b).toEqual({ x: 2, y: 1, w: 1, h: 1 });
    expect(crop(d, w, h, b, 1)).toMatchObject({ w: 3, h: 3 });
  });
});
