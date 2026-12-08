import { BUILDINGS, type BuildingId } from '../data/buildings';
import { DOME_TIERS, PLOTS, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * The Dominion city view: the painted dome interior (dome_interior.jpg, a 2816×1536 landscape panned sideways) already
 * contains the detailed structures, so the scene draws no building pictures over them. Each fixed plot is an invisible
 * hotspot framed on its painted structure with a level plate at its base. Open plots past the first tier, which the
 * painting has no structure for, are glowing floor pads; once built they show the building's own painted isometric
 * sprite (public/sprites/buildings), blended into the floor with a soft radial mask.
 */
export const ART = { w: 2816, h: 1536 } as const;
/** The glass vessel of the painted Magma Core, in image pixels: where the turning plasma is drawn. */
export const CORE_GLASS = [1318, 352, 1492, 612] as const;

/** Painted structure for each plot: [x0, y0, x1, y1] in image pixels, then where its level plate sits across the box (default the middle). */
const ART_BOX: Record<string, [number, number, number, number, number?]> = {
  p_magmacore: [1200, 170, 1640, 900], // the central core and its violet beam
  p_dome: [0, 280, 440, 930], // the stacked medical capsules, west wall
  p_archive: [450, 190, 725, 650], // the twin capsule towers
  p_vault: [800, 170, 1015, 500], // the sealed capsule tower behind the walkway
  p_barracks: [140, 960, 570, 1290], // the south-west works yard
  p_exchanger: [470, 800, 850, 1090], // the chimney block
  o3: [470, 590, 800, 810],
  p_beacon: [1030, 600, 1135, 810], // the glowing pillar beside the core
  p_subdock: [1040, 980, 1340, 1330], // the stepped command platform
  p_temple: [1460, 880, 1900, 1490], // the vortex gate
  o1: [1590, 590, 1850, 860],
  p_hall: [1600, 200, 1920, 600, 0.45], // the antenna towers behind the core
  o2: [1940, 410, 2560, 760],
  p_mirror: [2290, 850, 2640, 1250],
};
/**
 * Pads for the open plots the painting has no structure for. The first stands on the dome floor; the rest stand out
 * on the open seabed round the dome (the apron the city view pans over: see APRON), well clear of the Magma Core and
 * of one another, so the base spreads outward as it grows. Coordinates are image pixels and may lie outside the
 * painting. Ordered by unlock tier.
 */
const PAD_AT: Record<string, [number, number]> = {
  o4: [1010, 945], // T1 · dome floor between the chimney block and the command platform
  o5: [3060, 1010], o6: [-250, 1090], // T2 · east rim · west rim
  o7: [2470, 1830], o8: [400, 1850], // T3 · south-east rim · south-west rim
  o9: [1430, 1900], // T4 · south rim, below the vortex gate
  o10: [3180, 470], // T5 · north-east rim
};
/** Open seabed round the painting, as fractions of its width (left, right) and height (top, bottom): room to pan and to build. */
export const APRON = { x: 0.24, top: 0.22, bottom: 0.4 } as const;
/** Seabed dressing on the apron: [sprite, x, y, width] in image pixels. Scenery only: nothing here can be tapped. */
const RIM_DECOR: [string, number, number, number][] = [
  ['map/ore_vein', -420, 420, 300], ['map/kelp_grove', -480, 1560, 340], ['map/gas_vent', 3250, 1500, 300],
  ['map/kelp_grove', 2950, -150, 300], ['map/ore_vein', 1960, 1900, 280], ['map/gas_vent', 780, 1960, 260], ['map_ruin', -120, -170, 300],
];

/** Inline style that crops the painting to a plot's structure, for the building sheet's thumbnail. */
export function artThumb(plotId: string): string | null {
  const box = ART_BOX[plotId]; if (!box) return null;
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, side = Math.max(w, h);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const left = Math.min(Math.max(cx - side / 2, 0), ART.w - side), top = Math.min(Math.max(cy - side / 2, 0), ART.h - side);
  return `background-image:url('${sprite('dome_interior.jpg')}');background-size:${((ART.w / side) * 100).toFixed(1)}% ${((ART.h / side) * 100).toFixed(1)}%;background-position:${((left / (ART.w - side)) * 100).toFixed(1)}% ${((top / (ART.h - side)) * 100).toFixed(1)}%`;
}

/** Painted isometric sprite for each building (public/sprites/buildings). */
const BUILDING_ART: Partial<Record<BuildingId, string>> = {
  hall: 'sonar_spire', archive: 'research_lab', dome: 'trench_medbay', barracks: 'submarine_drydock', smeltery: 'torpedo_works',
  subdock: 'torpedo_works', vault: 'supply_vault', kelpfarm: 'kelp_farm', ventrig: 'gas_extractor', quarry: 'ore_crusher',
  exchanger: 'thermal_exchanger',
};
/** URL of a building's painted sprite, or null for buildings that exist only in the chamber painting. */
export function buildingArt(b: BuildingId | string | null | undefined): string | null {
  const key = b ? BUILDING_ART[b as BuildingId] : undefined;
  return key ? sprite(`buildings/${key}.png`) : null;
}

/** Small picture of a building: its painted sprite, else the crop of its structure in the chamber painting. */
export function buildingIcon(b: BuildingId, cls: string): string {
  const art = buildingArt(b);
  if (art) return `<img class="${cls}" src="${art}" alt="" draggable="false">`;
  const plot = PLOTS.find((p) => p.fixed === b), thumb = plot && artThumb(plot.id);
  return thumb ? `<span class="${cls} crop" style="${thumb}" aria-hidden="true"></span>` : '';
}

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;

export interface SceneOpts {
  tier: DomeTierDef;
  skin: string;
  selectedPlot?: string | null;
  preview?: boolean;
  tutTarget?: string;
  queueTargets?: Set<string>;
  upgradable?: Set<string>;
  markNew?: boolean;
}

export function domeScene(s: GameState, o: SceneOpts): string {
  const ring = '<span class="sel-ring" aria-hidden="true"></span>';
  const items = PLOTS.map((pl) => {
    const st = s.plots[pl.id];
    const locked = pl.tier > o.tier.tier;
    const isNew = !!o.preview && o.markNew !== false && pl.tier === o.tier.tier && o.tier.tier > 1;
    const b = st.building ?? pl.fixed;
    const sel = o.selectedPlot === pl.id ? ' sel' : '';
    const tut = o.tutTarget === `build-${pl.id}` ? ' tut-target' : '';
    const act = o.preview ? 'disabled' : locked ? `data-act="lockedplot" data-v="${pl.tier}"` : `data-act="selplot" data-v="${pl.id}"`;
    const busy = o.queueTargets?.has(pl.id), up = o.upgradable?.has(pl.id);
    const name = b ? BUILDINGS[b].name : 'Open plot';
    // Future-tier structures stay dimmed under a small padlock; tapping one says which Dome Tier opens it.
    const plate = locked
      ? (isNew ? '<span class="lv new">NEW</span>' : o.preview ? '' : `<span class="lv lock" aria-hidden="true">🔒 T${pl.tier}</span>`)
      : o.preview ? (isNew ? '<span class="lv new">NEW</span>' : '')
      : b ? `<span class="lv${busy ? ' busy' : up ? ' up' : st.level ? '' : ' build'}">${st.level ? `Lv ${st.level}` : 'Build'}${busy ? ' 🔨' : up ? ' ▲' : ''}</span>` : '';
    const box = ART_BOX[pl.id];
    if (box) {
      const [x0, y0, x1, y1, lx = 0.5] = box;
      const state = locked && !isNew ? ' locked' : !st.level && !isNew ? ' ghost' : '';
      return `<button class="bpin art${state}${sel}${tut}" style="left:${pct(x0, ART.w)};top:${pct(y0, ART.h)};width:${pct(x1 - x0, ART.w)};height:${pct(y1 - y0, ART.h)}" ${act} title="${esc(name)}${locked ? ` · unlocks at Dome Tier ${pl.tier}` : ''}" aria-label="${esc(name)}">${ring}${plate.replace('class="lv', `style="left:${(lx * 100).toFixed(0)}%" class="lv`)}</button>`;
    }
    const at = PAD_AT[pl.id];
    if (!at || (locked && !isNew)) return '';
    const art = buildingArt(b);
    // Built: the painted sprite stands on the plot; still under construction: the same sprite, dimmed.
    const body = b && art ? `<span class="bsprite${st.level || isNew ? '' : ' wip'}"><img src="${art}" alt="" draggable="false" loading="lazy" decoding="async"></span>` : '<span class="pad-plus" aria-hidden="true">+</span>';
    return { y: at[1], html: `<button class="bpin pad${b ? ' built' : ''}${sel}${tut}" style="left:${pct(at[0], ART.w)};top:${pct(at[1], ART.h)}" ${act} title="${esc(name)}" aria-label="${esc(name)}"><span class="pad-ring" aria-hidden="true"></span>${ring}${body}${plate}</button>` };
  });
  // Painted hotspots first, then pads from back to front so nearer sprites overlap farther ones.
  const html = items.filter((i): i is string => typeof i === 'string').join('')
    + items.filter((i): i is { y: number; html: string } => typeof i === 'object').sort((a, b) => a.y - b.y).map((i) => i.html).join('');

  // The plasma canvas sits over the glass of the painted core (corefx.ts turns it).
  const [gx0, gy0, gx1, gy1] = CORE_GLASS;
  const plasma = `<canvas class="core-plasma" aria-hidden="true" style="left:${pct(gx0, ART.w)};top:${pct(gy0, ART.h)};width:${pct(gx1 - gx0, ART.w)};height:${pct(gy1 - gy0, ART.h)}"></canvas>`;
  return `<div class="stage art tier-${o.tier.tier}${o.preview ? ' preview' : ''}" style="--dome-art:url('${sprite('dome_interior.jpg')}')">
    <img class="layer dome-bg" src="${sprite('dome_interior.jpg')}" alt="Dome interior" draggable="false" />
    ${plasma}
    ${html}
    ${o.preview ? `<div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>` : ''}
  </div>`;
}

/**
 * The city view's ground: the dome painting set in a wide apron of open seabed, so the view can zoom far out and pan
 * past every edge with terrain still under it. The apron's size follows the painting's (styles.css .city-ground).
 */
export function cityGround(scene: string): string {
  const decor = RIM_DECOR.map(([k, x, y, w]) => `<img class="rim-decor" src="${sprite(k)}" alt="" draggable="false" loading="lazy" decoding="async" style="left:${pct(x, ART.w)};top:${pct(y, ART.h)};width:${pct(w, ART.w)}">`).join('');
  return `<div class="city-ground" style="--ax:${APRON.x};--at:${APRON.top};--ab:${APRON.bottom}"><div class="rim" aria-hidden="true"><i class="rim-glass"></i>${decor}</div>${scene}</div>`;
}

export const ALL_TIERS = DOME_TIERS;
