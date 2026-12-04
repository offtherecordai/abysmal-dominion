import { BUILDINGS } from '../data/buildings';
import { DOME_TIERS, PLOTS, domePalette, type DomePalette, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * Interior 2.5D dome settlement scene.
 * Renders dome_interior.jpg inside the pressurized chamber behind interactive building plots.
 */
export const STAGE = { w: 1000, h: 625, floorY: 435 } as const;

export const scaleFor = (tier: DomeTierDef) => 1.52 * Math.pow(220 / tier.radius, 0.42);

export function project(tier: DomeTierDef, x: number, z: number) {
  const s = scaleFor(tier);
  return { x: STAGE.w / 2 + x * s * 1.18, y: STAGE.floorY + z * s * 0.62, s };
}

function domeInteriorFront(t: DomeTierDef, p: DomePalette) {
  const out: string[] = [];
  out.push(`<path d="M0,0 L95,0 Q35,310 0,625 Z" fill="#17120d" opacity=".65"/>`);
  out.push(`<path d="M1000,0 L905,0 Q965,310 1000,625 Z" fill="#17120d" opacity=".65"/>`);
  out.push(`<path d="M0,598 Q500,568 1000,598 L1000,625 L0,625 Z" fill="#0b0907" opacity=".85"/>`);
  if (t.tier >= 2) {
    for (const x of [36, 964]) {
      out.push(`<circle cx="${x}" cy="260" r="8" fill="${p.light}" opacity=".85"/>`);
      out.push(`<circle cx="${x}" cy="260" r="22" fill="${p.light}" opacity=".2"/>`);
    }
  }
  return out.join('');
}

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
  const p = domePalette(o.tier, o.skin);
  const plots = PLOTS.filter((pl) => pl.tier <= o.tier.tier).sort((a, b) => a.z - b.z);
  const items = plots.map((pl) => {
    const pos = project(o.tier, pl.x, pl.z);
    const st = s.plots[pl.id];
    const isNew = !!o.preview && o.markNew !== false && pl.tier === o.tier.tier && o.tier.tier > 1;
    const b = st.building ?? pl.fixed;
    const bKey = String(b ?? '');
    const isCenterpiece = bKey === 'core' || bKey === 'magma_core' || bKey === 'obelisk';
    const w = (isCenterpiece ? 142 : 108) * pos.s / 10;
    const zBase = Math.round(100 + pl.z);
    const style = `left:${(pos.x / 10).toFixed(2)}%;top:${(pos.y / 6.25).toFixed(2)}%;width:${w.toFixed(2)}%;z-index:${zBase}`;
    const sel = o.selectedPlot === pl.id ? ' sel' : '';
    const tut = o.tutTarget === `build-${pl.id}` ? ' tut-target' : '';
    if (!b || (o.preview && isNew && !st.level)) {
      return `<button class="plot empty${isNew ? ' new' : ''}${sel}${tut}" style="${style}" ${o.preview ? 'disabled' : `data-act="selplot" data-v="${pl.id}"`} title="${isNew ? 'New plot' : 'Open plot'}">
        ${b && isNew ? `<img src="${sprite(BUILDINGS[b].sprite)}" alt="" class="ghost">` : '<span class="pad">＋</span>'}${isNew ? '<span class="lv new" style="z-index:300">NEW</span>' : ''}</button>`;
    }
    const busy = o.queueTargets?.has(pl.id), up = o.upgradable?.has(pl.id);
    return `<button class="bld${st.level ? '' : ' ghost'}${sel}${tut}" style="${style}" ${o.preview ? 'disabled' : `data-act="selplot" data-v="${pl.id}"`} title="${esc(BUILDINGS[b].name)}">
      <img src="${sprite(BUILDINGS[b].sprite)}" alt="${esc(BUILDINGS[b].name)}">
      ${o.preview ? '' : `<span class="lv${busy ? ' busy' : up ? ' up' : ''}" style="z-index:300">${st.level ? `Lv ${st.level}` : 'Build'}${busy ? ' ⚙' : up ? ' ▲' : ''}</span>`}</button>`;
  }).join('');

  return `<div class="stage tier-${o.tier.tier}">
    <img class="layer dome-bg" src="${sprite('dome_interior.jpg')}" alt="Dome interior" />
    ${items}
    <svg class="layer front" viewBox="0 0 1000 625" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${domeInteriorFront(o.tier, p)}</svg>
    <div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>
  </div>`;
}

export const ALL_TIERS = DOME_TIERS;
