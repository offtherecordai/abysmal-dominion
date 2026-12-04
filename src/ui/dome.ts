import { BUILDINGS } from '../data/buildings';
import { DOME_TIERS, PLOTS, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * The Dominion city view: the painted dome interior (dome_interior.jpg, 1200×2150) already contains the
 * detailed buildings, so the scene draws no building pictures over them. Each fixed plot is an invisible
 * hotspot framed on its painted structure with a level plate at its base. Open plots past the first tier,
 * which the painting has no structure for, are glowing floor pads that project a hologram of what is built there.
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
  p_hall: [880, 1825, 1035, 1950],
  p_mirror: [1010, 1945, 1200, 2085],
};
/** Floor spots for the open plots the painting has no structure for. */
const PAD_AT: Record<string, [number, number]> = {
  o4: [700, 1445], o5: [330, 1455], o6: [120, 1660], o7: [1000, 1700], o8: [130, 1880], o9: [820, 2050], o10: [450, 2085],
  o11: [60, 1060], o12: [1130, 1480], o13: [640, 2050], o14: [280, 2095], o15: [1110, 1880], o16: [980, 1240], o17: [560, 1455],
};

/** Inline style that crops the painting to a plot's structure, for the building sheet's thumbnail. */
export function artThumb(plotId: string): string | null {
  const box = ART_BOX[plotId]; if (!box) return null;
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, side = Math.max(w, h);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const left = Math.min(Math.max(cx - side / 2, 0), ART.w - side), top = Math.min(Math.max(cy - side / 2, 0), ART.h - side);
  return `background-image:url('${sprite('dome_interior.jpg')}');background-size:${((ART.w / side) * 100).toFixed(1)}% ${((ART.h / side) * 100).toFixed(1)}%;background-position:${((left / (ART.w - side)) * 100).toFixed(1)}% ${((top / (ART.h - side)) * 100).toFixed(1)}%`;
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
    const plate = locked
      ? (isNew ? '<span class="lv new">NEW</span>' : `<span class="lv lock">🔒 T${pl.tier}</span>`)
      : o.preview ? (isNew ? '<span class="lv new">NEW</span>' : '')
      : b ? `<span class="lv${busy ? ' busy' : up ? ' up' : st.level ? '' : ' build'}">${st.level ? `Lv ${st.level}` : 'Build'}${busy ? ' ⚙' : up ? ' ▲' : ''}</span>` : '';
    const box = ART_BOX[pl.id];
    if (box) {
      const [x0, y0, x1, y1, lx = 0.5] = box;
      const state = locked && !isNew ? ' locked' : !st.level && !isNew ? ' ghost' : '';
      return `<button class="bpin art${state}${sel}${tut}" style="left:${pct(x0, ART.w)};top:${pct(y0, ART.h)};width:${pct(x1 - x0, ART.w)};height:${pct(y1 - y0, ART.h)}" ${act} title="${esc(name)}${locked ? ` · unlocks at Dome Tier ${pl.tier}` : ''}" aria-label="${esc(name)}">${plate.replace('class="lv', `style="left:${(lx * 100).toFixed(0)}%" class="lv`)}</button>`;
    }
    const at = PAD_AT[pl.id];
    if (!at || (locked && !isNew)) return '';
    const holo = b && (st.level || isNew) ? `<img class="holo" src="${sprite(BUILDINGS[b].sprite)}" alt="" draggable="false">` : '<span class="pad-plus" aria-hidden="true">＋</span>';
    return `<button class="bpin pad${b ? ' built' : ''}${sel}${tut}" style="left:${pct(at[0], ART.w)};top:${pct(at[1], ART.h)}" ${act} title="${esc(name)}" aria-label="${esc(name)}"><span class="pad-ring" aria-hidden="true"></span>${holo}${plate}</button>`;
  }).join('');

  return `<div class="stage art tier-${o.tier.tier}${o.preview ? ' preview' : ''}">
    <img class="layer dome-bg" src="${sprite('dome_interior.jpg')}" alt="Dome interior" draggable="false" />
    ${items}
    ${o.preview ? `<div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>` : ''}
  </div>`;
}

export const ALL_TIERS = DOME_TIERS;
