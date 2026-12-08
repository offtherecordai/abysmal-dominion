import { describe, expect, it } from 'vitest';
import { PLOTS, DOME_TIERS } from '../src/data/dome';
import { newGame } from '../src/core/state';
import { ART, PANO, artThumb, cityGround, domeScene } from '../src/ui/dome';

describe('Dominion panorama', () => {
  it('holds the chamber painting wholly inside it', () => {
    expect(PANO.x0).toBeLessThan(0); expect(PANO.y0).toBeLessThan(0);
    expect(PANO.x0 + PANO.w).toBeGreaterThan(ART.w); expect(PANO.y0 + PANO.h).toBeGreaterThan(ART.h);
  });
  it('lays the scene over the middle of the panorama', () => {
    const html = cityGround('<i id="scene"></i>');
    expect(html).toContain('dome_panorama');
    expect(html).toContain(`--pw:${(ART.w / PANO.w).toFixed(5)}`);
    expect(html).toContain(`--ph:${(ART.h / PANO.h).toFixed(5)}`);
    expect(html).toContain('<i id="scene"></i>');
  });
  it('gives every plot a place to tap, all of them on the panorama', () => {
    const s = newGame(1);
    const top = DOME_TIERS[DOME_TIERS.length - 1];
    const html = domeScene(s, { tier: top, skin: s.skins.equipped });
    const pins = [...html.matchAll(/class="bpin[^"]*" style="left:(-?[\d.]+)%;top:(-?[\d.]+)%(?:;width:(-?[\d.]+)%;height:(-?[\d.]+)%)?"/g)];
    expect(pins.length).toBe(PLOTS.length);
    for (const m of pins) {
      const x0 = (Number(m[1]) / 100) * ART.w, y0 = (Number(m[2]) / 100) * ART.h;
      const x1 = x0 + (Number(m[3] ?? 0) / 100) * ART.w, y1 = y0 + (Number(m[4] ?? 0) / 100) * ART.h;
      expect(x0).toBeGreaterThanOrEqual(PANO.x0); expect(y0).toBeGreaterThanOrEqual(PANO.y0);
      expect(x1).toBeLessThanOrEqual(PANO.x0 + PANO.w); expect(y1).toBeLessThanOrEqual(PANO.y0 + PANO.h);
    }
  });
  it('cuts a wing structure from the panorama and a chamber structure from the chamber painting', () => {
    expect(artThumb('p_magmacore')).toContain('dome_interior');
    expect(artThumb('p_barracks')).toContain('dome_panorama');
    expect(artThumb('p_hall')).toContain('dome_panorama');
  });
});
