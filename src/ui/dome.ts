import { BUILDINGS, type BuildingId } from '../data/buildings';
import { DOME_TIERS, PLOTS, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * The Dominion city view: the painted dome interior (dome_interior.jpg, 1200×2150) already contains the
 * detailed buildings, so the scene draws no building pictures over them. Each fixed plot is an invisible
 * hotspot framed on its painted structure with a level plate at its base. Open plots past the first tier,
 * which the painting has no structure for, are glowing floor pads; once built they show the building's own
 * painted isometric sprite (public/sprites/buildings), blended into the floor with a soft radial mask.
 */
export const ART = { w: 1200, h: 2150 } as const;

/** Painted structure for each plot: [x0, y0, x1, y1] in image pixels, then where its level plate sits across the box (default the middle). */
const ART_BOX: Record<string, [number, number, number, number, number?]> = {
  p_obelisk: [395, 640, 865, 1330], // the central magma reactor
  p_barracks: [20, 690, 340, 985],
  o3: [285, 560, 510, 835, 0.3], // the kelp beds
  o1: [850, 1300, 1100, 1525],
  p_furnace: [140, 885, 330, 1170],
  o2: [850, 830, 1060, 1150],
  p_dome: [420, 1530, 770, 1800],
  p_archive: [0, 1180, 270, 1525],
  p_beacon: [1050, 780, 1200, 1050],
  p_vault: [1040, 1120, 1200, 1345],
  p_temple: [710, 585, 1000, 835, 0.74],
  p_subdock: [220, 1780, 560, 2010],
  p_hall: [880, 1825, 1035, 1950, 0.2], // plate nudged west, clear of pad o10
  p_mirror: [1010, 1945, 1200, 2085],
};
/**
 * Floor pads for the open plots the painting has no structure for: one per clear floor tile between the walkways and
 * thick main pipes and painted structures, spaced so each sprite has room around it. Ordered by unlock tier.
 */
const PAD_AT: Record<string, [number, number]> = {
  o4: [350, 1440], // T1 · floor tile west of the central walkway cross, clear of the archive
  o5: [720, 1470], o6: [100, 1865], // T2 · tile east of the cross · south-west floor, below the main diagonal pipe
  o7: [1095, 1650], o8: [655, 2055], // T3 · east floor past the pipe bend · south floor between the pump and the hatch
  o9: [205, 2045], // T4 · south-west corner
  o10: [1140, 1870], // T5 · south-east floor beside the generator
};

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
  hall: 'sonar_spire', archive: 'research_lab', dome: 'trench_medbay', barracks: 'torpedo_foundry', foundry: 'torpedo_foundry',
  subdock: 'submarine_drydock', vault: 'supply_vault', kelpfarm: 'kelp_farm', ventrig: 'gas_extractor', quarry: 'ore_crusher',
  furnace: 'magma_furnace',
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
    const act = o.preview || locked ? 'disabled' : `data-act="selplot" data-v="${pl.id}"`;
    const busy = o.queueTargets?.has(pl.id), up = o.upgradable?.has(pl.id);
    const name = b ? BUILDINGS[b].name : 'Open plot';
    // Future-tier structures stay dimmed with no pill, so the floor only carries pills the player can act on.
    const plate = locked
      ? (isNew ? '<span class="lv new">NEW</span>' : '')
      : o.preview ? (isNew ? '<span class="lv new">NEW</span>' : '')
      : b ? `<span class="lv${busy ? ' busy' : up ? ' up' : st.level ? '' : ' build'}">${st.level ? `Lv ${st.level}` : 'Build'}${busy ? ' ⚙' : up ? ' ▲' : ''}</span>` : '';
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

  return `<div class="stage art tier-${o.tier.tier}${o.preview ? ' preview' : ''}">
    <img class="layer dome-bg" src="${sprite('dome_interior.jpg')}" alt="Dome interior" draggable="false" />
    ${html}
    ${o.preview ? `<div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>` : ''}
  </div>`;
}

export const ALL_TIERS = DOME_TIERS;
