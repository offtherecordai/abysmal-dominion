import { BUILDINGS, type BuildingId } from '../data/buildings';
import { PLOTS, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * The Dominion city view: one painted panorama of the dome (dome_panorama.webp). Its middle is the original chamber
 * painting (dome_interior.jpg, 2816×1536, drawn over the panorama at full sharpness); round it the same scene carries
 * on: the glass ceiling above, the drydock pens below, the habitat wing to the west and the works yard to the east.
 * The painting already contains the structures, so the scene draws no building pictures over them. Each plot is an
 * invisible hotspot framed on its painted structure with a level plate at its base. The one plot with no structure
 * of its own is a glowing floor pad; once built it shows the building's painted isometric sprite.
 */
export const ART = { w: 2816, h: 1536 } as const;
/** The whole panorama, in the chamber painting's pixels: the painting itself sits at (0, 0)-(ART.w, ART.h) inside it. */
export const PANO = { x0: -1232, y0: -1840, w: 5272, h: 5000 } as const;
/** The glass vessel of the painted Magma Core, in image pixels: where the turning plasma is drawn. */
export const CORE_GLASS = [1318, 352, 1492, 612] as const;

/**
 * Painted structure for each plot: [x0, y0, x1, y1] in the chamber painting's pixels (the wings lie outside 0..ART),
 * then where its level plate sits across the box (default the middle). The base spreads over the whole floor plan:
 * the Magma Core and the conduit in the middle, the drydock pens along the south wing, works and research in the
 * east wing, habitat and support in the west wing.
 */
const ART_BOX: Record<string, [number, number, number, number, number?]> = {
  // The chamber
  p_magmacore: [1200, 170, 1640, 900], // the central core and its violet beam
  p_temple: [1460, 880, 1900, 1490], // the vortex gate
  p_beacon: [1030, 600, 1135, 810], // the glowing pillar beside the core
  p_vault: [800, 170, 1015, 500], // the sealed capsule tower behind the walkway
  p_exchanger: [470, 800, 850, 1090], // the chimney block
  p_mirror: [2290, 850, 2640, 1250], // the east works block
  o1: [1590, 590, 1850, 860],
  o2: [1940, 410, 2560, 760],
  o3: [470, 590, 800, 810],
  // South wing: the drydock
  p_barracks: [770, 1990, 1300, 2760], // the crane pen with a hull on the slip
  p_subdock: [1560, 1820, 2220, 2700], // the flooded berth with two boats alongside
  o9: [400, 1980, 770, 2640], // the dry pen under the west crane
  // East wing: works and research
  p_archive: [3510, 890, 3840, 1240], // the lit hangar
  o5: [3040, 980, 3500, 1310], // the gantry yard
  o7: [2900, 330, 3270, 840], // the stack works and its crane
  o10: [3250, 1380, 3930, 1600], // the east basin
  // West wing: habitat and support
  p_dome: [-370, 470, 70, 940], // the stacked medical capsules
  p_hall: [-630, 230, -320, 800], // the control tower
  o6: [-840, 780, -460, 1050], // the upper biodome
  o8: [-1050, 1020, -680, 1275], // the outer biodome
};
/** Pads for open plots the painting has no structure for, in the painting's pixels: the dome floor beside the chimney block. */
const PAD_AT: Record<string, [number, number]> = {
  o4: [1010, 945],
};

/** Inline style that crops the painting to a plot's structure, for the building sheet's thumbnail. */
export function artThumb(plotId: string): string | null {
  const box = ART_BOX[plotId]; if (!box) return null;
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, side = Math.max(w, h);
  // A structure inside the chamber is cut from the sharp chamber painting; one out on a wing, from the panorama.
  const inner = x0 >= 0 && y0 >= 0 && x1 <= ART.w && y1 <= ART.h;
  const img = inner ? 'dome_interior.jpg' : 'dome_panorama.webp', ox = inner ? 0 : PANO.x0, oy = inner ? 0 : PANO.y0, iw = inner ? ART.w : PANO.w, ih = inner ? ART.h : PANO.h;
  const cx = (x0 + x1) / 2 - ox, cy = (y0 + y1) / 2 - oy;
  const left = Math.min(Math.max(cx - side / 2, 0), iw - side), top = Math.min(Math.max(cy - side / 2, 0), ih - side);
  return `background-image:url('${sprite(img)}');background-size:${((iw / side) * 100).toFixed(1)}% ${((ih / side) * 100).toFixed(1)}%;background-position:${((left / (iw - side)) * 100).toFixed(1)}% ${((top / (ih - side)) * 100).toFixed(1)}%`;
}

/** Painted isometric sprite for each building (public/sprites/buildings). */
const BUILDING_ART: Partial<Record<BuildingId, string>> = {
  hall: 'sonar_spire', archive: 'research_lab', dome: 'trench_medbay', barracks: 'submarine_drydock', smeltery: 'alloy_smeltery',
  subdock: 'fleet_berth', vault: 'supply_vault', kelpfarm: 'kelp_farm', ventrig: 'gas_extractor', quarry: 'ore_crusher',
  exchanger: 'thermal_exchanger', relicbeacon: 'sonar_relay', temple: 'temple_arch', mirror: 'thermal_mirror',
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
  /** Markup laid over the painting and under everything else: the sea life outside the glass (domeswim.ts). */
  life?: string;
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
      // Nameplate: one or two words and a level pill, high contrast over any part of the painting.
      : b ? `<span class="lv np${busy ? ' busy' : up ? ' up' : st.level ? '' : ' build'}"><b>${esc(BUILDINGS[b].short)}</b><i>${st.level ? `Lv ${st.level}` : 'Build'}${busy ? ' ⏱' : up ? ' ▲' : ''}</i></span>` : '';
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
    ${o.life ?? ''}${plasma}
    ${html}
    ${o.preview ? `<div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>` : ''}
  </div>`;
}

/**
 * The ground the city view pans over: the whole panorama, with the scene (the chamber painting and every hotspot)
 * laid over its middle. `mini` is the small still used by the tier preview.
 */
export function cityGround(scene: string, mini = false): string {
  const f = (v: number) => v.toFixed(5);
  return `<div class="city-ground${mini ? ' mini' : ''}" style="--px:${f(-PANO.x0 / PANO.w)};--py:${f(-PANO.y0 / PANO.h)};--pw:${f(ART.w / PANO.w)};--ph:${f(ART.h / PANO.h)};--pr:${f(PANO.w / PANO.h)};background-image:url('${sprite('dome_panorama.webp')}')">${scene}</div>`;
}
