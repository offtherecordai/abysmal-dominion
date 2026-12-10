import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { BUILDINGS, BUILDING_IDS } from '../src/data/buildings';
import { PLOTS, DOME_TIERS } from '../src/data/dome';
import { newGame } from '../src/core/state';
import { ACCENT, DECK_AT, DISTRICTS, GROUND, ROLE_ICON, artThumb, buildingArt, cityGround, domeScene, plotDistrict } from '../src/ui/dome';

/** One nameplate em, in ground units: the plate's font is 19px × --cz and a ground unit is 0.5px × --cz (styles.css). */
const EM = 38;
/** The longest nameplate an open plot can carry. */
const LONGEST_OPEN = BUILDING_IDS.filter((b) => BUILDINGS[b].openPlot).map((b) => BUILDINGS[b].short).sort((a, b) => b.length - a.length)[0];
/** The nameplate's box: icon, name, level badge and padding (styles.css .dnp), under the building. */
function plate(id: string) {
  const [x, y, s] = DECK_AT[id];
  const pl = PLOTS.find((p) => p.id === id)!;
  const name = pl.fixed ? BUILDINGS[pl.fixed].short : LONGEST_OPEN; // an open plot may take any open-plot building
  const w = (1.3 + 0.3 + name.length * 0.6 + 0.3 + 3.2 + 0.9) * EM, top = y + s * 0.3;
  return [x - w / 2, top, x + w / 2, top + 1.8 * EM] as const;
}
/** The building's picture box: its square picture and the footprint under it. */
function body(id: string) {
  const [x, y, s] = DECK_AT[id];
  return [x - s / 2, y - s * 0.85, x + s / 2, y + s * 0.3] as const;
}
const meets = (a: readonly number[], b: readonly number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

describe('Dominion deck', () => {
  it('places every plot on the deck', () => {
    expect(Object.keys(DECK_AT).sort()).toEqual(PLOTS.map((p) => p.id).sort());
    for (const id of Object.keys(DECK_AT)) {
      const [x0, y0, x1] = body(id), [px0, , px1, py1] = plate(id);
      expect(x0, id).toBeGreaterThan(0); expect(y0, id).toBeGreaterThan(0);
      expect(Math.max(x1, px1), id).toBeLessThan(GROUND.w); expect(py1, id).toBeLessThan(GROUND.h);
      expect(px0, id).toBeGreaterThan(0);
    }
  });

  it('keeps every nameplate clear of every other nameplate and building, at any zoom', () => {
    const ids = Object.keys(DECK_AT);
    for (const a of ids) for (const b of ids) {
      if (a === b) continue;
      expect(meets(plate(a), plate(b)), `plate ${a} / plate ${b}`).toBe(false);
      expect(meets(plate(a), body(b)), `plate ${a} / building ${b}`).toBe(false);
      if (a < b) expect(meets(body(a), body(b)), `building ${a} / building ${b}`).toBe(false);
    }
  });

  it('groups the buildings into four districts', () => {
    expect(Object.keys(DISTRICTS).sort()).toEqual(['command', 'core', 'naval', 'resource']);
    const where = (b: string) => BUILDINGS[b as keyof typeof BUILDINGS].district;
    expect(['magmacore', 'exchanger', 'messhall', 'quarters', 'sickbay'].map(where)).toEqual(Array(5).fill('core'));
    expect(['kelpfarm', 'quarry', 'ventrig', 'smeltery', 'vault'].map(where)).toEqual(Array(5).fill('resource'));
    expect(['barracks', 'hullbay', 'spearbay', 'diverbay', 'goliathbay', 'dome', 'bulkhead'].map(where)).toEqual(Array(7).fill('naval'));
    expect(['subdock', 'hall', 'archive', 'relicbeacon'].map(where)).toEqual(Array(4).fill('command'));
    expect(plotDistrict('o3')).toBe('resource');
    // Each fixed plot stands on its own district's platform.
    for (const p of PLOTS.filter((q) => q.fixed)) {
      const [x, y] = DECK_AT[p.id], boxes = DISTRICTS[BUILDINGS[p.fixed!].district].boxes;
      expect(boxes.some(([x0, y0, x1, y1]) => x - 160 >= x0 && x - 160 <= x1 && y - 420 >= y0 && y - 420 <= y1), p.id).toBe(true);
    }
  });

  it('gives every building its own picture, accent and role icon', () => {
    const arts = BUILDING_IDS.map((b) => buildingArt(b)!);
    expect(new Set(arts).size).toBe(BUILDING_IDS.length);
    for (const b of BUILDING_IDS) {
      const file = `public/${buildingArt(b)!.replace(/^.*?sprites\//, 'sprites/')}`;
      expect(existsSync(file), file).toBe(true);
      expect(ACCENT[b], b).toMatch(/^#[0-9a-f]{6}$/);
      expect(ROLE_ICON[b], b).toContain('<');
    }
    expect(new Set(BUILDING_IDS.map((b) => ROLE_ICON[b])).size).toBe(BUILDING_IDS.length);
  });

  it('draws each plot as a building with a nameplate: role icon, short name and level badge', () => {
    const s = newGame(1);
    s.plots.p_magmacore.level = 22;
    s.plots.p_messhall.level = 2;
    const top = DOME_TIERS[DOME_TIERS.length - 1];
    const html = domeScene(s, { tier: top, skin: s.skins.equipped, selectedPlot: 'p_messhall' });
    expect([...html.matchAll(/<button class="mod /g)].length).toBe(PLOTS.length);
    expect(html).toMatch(/class="mod d-core b-messhall built sel"[^>]*data-act="selplot" data-v="p_messhall"/);
    expect(html).toMatch(/<span class="dnp"><svg class="dnp-ic"[^>]*>.*?<\/svg><b>Mess Hall<\/b><em>Lv 2<\/em><\/span>/);
    expect(html).toContain('<b>Magma Core</b><em>Lv 22</em>');
    expect(html).toContain('buildings/dome/magmacore.webp');
    expect(html).toContain('<b>Diver Bay</b>');
    expect(html).toContain('<b>Abyssal Lab</b>');
    expect(html).toContain('class="deck-svg"');
    for (const d of Object.values(DISTRICTS)) expect(html).toContain(d.name.replace('&', '&'));
  });

  it('dims structures of a later tier under a lock plate, and marks new plots in the tier preview', () => {
    const s = newGame(1);
    const html = domeScene(s, { tier: DOME_TIERS[0], skin: s.skins.equipped });
    expect(html).toMatch(/class="mod d-command b-temple locked"[^>]*data-act="lockedplot" data-v="3"/);
    expect(html).toContain('<span class="dnp lock" aria-hidden="true"><i>🔒</i><b>T3</b></span>');
    const pv = domeScene(s, { tier: DOME_TIERS[1], skin: s.skins.equipped, preview: true });
    expect(pv).toContain('<span class="dnp new"><b>NEW</b></span>');
    expect(pv).not.toContain('data-act=');
    expect(cityGround(pv, true)).toContain('class="deck-ground mini"');
  });

  it('still crops the chamber painting for the intro card and the profile', () => {
    expect(artThumb('p_magmacore')).toContain('dome_interior');
    expect(artThumb('p_barracks')).toContain('dome_panorama');
    expect(artThumb('p_messhall')).toBeNull();
  });
});
