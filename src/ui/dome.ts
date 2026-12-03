import { BUILDINGS } from '../data/buildings';
import { DOME_TIERS, PLOTS, domePalette, type DomePalette, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * Interior 2.5D dome settlement scene.
 * The camera sits INSIDE the pressurized chamber: panoramic abyssal viewports and overhead
 * structural ribs frame a full-width settlement floor that expands outward with each tier.
 */
export const STAGE = { w: 1000, h: 625, floorY: 435 } as const;

export const scaleFor = (tier: DomeTierDef) => 1.52 * Math.pow(220 / tier.radius, 0.42);

export function project(tier: DomeTierDef, x: number, z: number) {
  const s = scaleFor(tier);
  return { x: STAGE.w / 2 + x * s * 1.18, y: STAGE.floorY + z * s * 0.62, s };
}

function rng(seed: number) {
  let t = seed;
  return () => {
    t = (t * 1103515245 + 12345) & 0x7fffffff;
    return t / 0x7fffffff;
  };
}

/** Deep ocean outside the panoramic viewports + interior chamber atmosphere. */
function background(p: DomePalette, tier: number) {
  const r = rng(11 + tier);
  const motes = Array.from({ length: 42 }, () => {
    const cx = (r() * 1000).toFixed(0);
    const cy = (r() * 580).toFixed(0);
    const rad = (0.8 + r() * 1.8).toFixed(1);
    const warm = r() > 0.45;
    return `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${warm ? p.light : '#9ffcff'}" opacity="${(0.14 + r() * 0.35).toFixed(2)}"/>`;
  }).join('');

  return `<defs>
    <linearGradient id="abyss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#020b12"/>
      <stop offset=".48" stop-color="#07212e"/>
      <stop offset="1" stop-color="#0d171c"/>
    </linearGradient>
    <radialGradient id="coreGlow" cx=".5" cy=".58" r=".65">
      <stop offset="0" stop-color="${p.light}" stop-opacity="${0.34 + tier * 0.06}"/>
      <stop offset=".55" stop-color="${p.light}" stop-opacity="0.1"/>
      <stop offset="1" stop-color="${p.light}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="deckG" cx=".5" cy=".35" r=".75">
      <stop offset="0" stop-color="${p.floor}"/>
      <stop offset=".7" stop-color="#1b1510"/>
      <stop offset="1" stop-color="#0e0b08"/>
    </radialGradient>
    <linearGradient id="ribG" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.frameHi}"/>
      <stop offset=".45" stop-color="${p.frame}"/>
      <stop offset="1" stop-color="#15100a"/>
    </linearGradient>
    <linearGradient id="viewportGlass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#7be8ff" stop-opacity="${p.glassOpacity + 0.08}"/>
      <stop offset="1" stop-color="${p.glass}" stop-opacity="${p.glassOpacity * 0.4}"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="625" fill="url(#abyss)"/>
  <!-- Distant trench silhouettes visible outside the dome glass -->
  <path d="M0,250 L95,165 L185,220 L290,130 L410,210 L520,145 L645,215 L770,135 L895,205 L1000,150 L1000,360 L0,360 Z" fill="#04131b" opacity=".95"/>
  ${[140, 390, 670, 860].map((x, i) => `<path d="M${x},0 L${x + 55},0 L${x + 150 + i * 18},360 L${x + 30},360 Z" fill="#9ffcff" opacity=".04"/>`).join('')}
  <rect width="1000" height="360" fill="url(#viewportGlass)"/>
  ${motes}`;
}

/** Interior dome architecture: vaulted ribs, bulkhead wall, full-bleed settlement deck, walkways & tier upgrades. */
function domeInteriorBack(t: DomeTierDef, p: DomePalette) {
  const s = scaleFor(t);
  const cx = 500;
  const fy = STAGE.floorY;
  const deckRx = 560 + t.tier * 45;
  const deckRy = 185 + t.tier * 12;
  const out: string[] = [];

  // Vaulted ceiling ribs arching overhead inside the dome
  const ribCount = [5, 7, 9, 11, 13][t.tier - 1];
  for (let i = 0; i < ribCount; i++) {
    const f = i / (ribCount - 1) - 0.5;
    const baseX = cx + f * 1060;
    const topX = cx + f * 420;
    out.push(`<path d="M${baseX},315 Q${(baseX + topX) / 2},110 ${topX},-10" stroke="url(#ribG)" stroke-width="${t.tier === 1 ? 14 : 11}" fill="none" opacity=".78"/>`);
    out.push(`<path d="M${baseX + 3},315 Q${(baseX + topX) / 2 + 3},110 ${topX + 3},-10" stroke="${p.frameHi}" stroke-width="2" fill="none" opacity=".32"/>`);
  }

  // Horizontal tension rings across the upper vault
  for (const ry of [68, 152, 236]) {
    out.push(`<path d="M-20,${ry + 28} Q500,${ry - 24} 1020,${ry + 28}" stroke="url(#ribG)" stroke-width="8" fill="none" opacity=".72"/>`);
  }

  // Perimeter bulkhead retaining wall separating the interior floor from the deep sea
  out.push(`<path d="M-30,325 Q500,265 1030,325 L1030,625 L-30,625 Z" fill="#17120d" stroke="url(#ribG)" stroke-width="8"/>`);
  out.push(`<path d="M-30,334 Q500,274 1030,334" stroke="${p.frameHi}" stroke-width="2.5" fill="none" opacity=".45"/>`);

  // Full-bleed interior city deck
  out.push(`<ellipse cx="${cx}" cy="${fy + 35}" rx="${deckRx}" ry="${deckRy}" fill="url(#deckG)" stroke="${p.frame}" stroke-width="4"/>`);
  out.push(`<ellipse cx="${cx}" cy="${fy - 15}" rx="${deckRx * 0.85}" ry="${deckRy * 0.9}" fill="url(#coreGlow)"/>`);

  // Radial walkways & central reactor plaza connecting buildings to the Obelisk
  out.push(`<ellipse cx="${cx}" cy="${fy - 6}" rx="${155 * s}" ry="${54 * s}" fill="#261e16" stroke="${p.frameHi}" stroke-width="2.5" opacity=".85"/>`);
  out.push(`<ellipse cx="${cx}" cy="${fy - 6}" rx="${285 * s}" ry="${98 * s}" fill="none" stroke="${p.frame}" stroke-width="${12 * s}" opacity=".55"/>`);
  for (const ang of [-2.5, -0.65, 0.55, 2.55]) {
    const x2 = cx + Math.cos(ang) * 340 * s;
    const y2 = fy + Math.sin(ang) * 115 * s;
    out.push(`<line x1="${cx}" y1="${fy - 8}" x2="${x2}" y2="${y2}" stroke="${p.frame}" stroke-width="${10 * s}" opacity=".6"/>`);
  }

  // Interior perimeter work lights along the bulkhead wall
  const lamps = 6 + t.tier * 2;
  for (let i = 0; i < lamps; i++) {
    const f = (i + 0.5) / lamps;
    const lx = 40 + f * 920;
    const ly = 304 - Math.sin(f * Math.PI) * 26;
    out.push(`<circle cx="${lx}" cy="${ly}" r="5" fill="${p.light}"/>`);
    out.push(`<circle cx="${lx}" cy="${ly + 14}" r="24" fill="${p.light}" opacity=".16"/>`);
  }

  if (t.tier === 1) {
    // Salvage Bathysphere welded hull patches & riveted plates along the bulkhead
    const r = rng(19);
    for (let i = 0; i < 8; i++) {
      const px = 70 + i * 120 + (r() * 20 - 10);
      const py = 295 + (r() * 18 - 9);
      out.push(`<rect x="${px}" y="${py}" width="44" height="22" rx="3" fill="#3a332a" stroke="${p.frameHi}" stroke-width="1.5" opacity=".65" transform="rotate(${(r() * 10 - 5).toFixed(1)} ${px} ${py})"/>`);
    }
  }

  if (t.tier >= 3) {
    // Elevated stone colonnade & grand interior arches
    for (const fx of [-0.36, -0.22, 0.22, 0.36]) {
      const px = cx + fx * 950;
      out.push(`<rect x="${px - 10}" y="220" width="20" height="92" fill="#d8bf8e" stroke="#5b4526" stroke-width="2" opacity=".8"/>`);
      out.push(`<rect x="${px - 15}" y="213" width="30" height="9" fill="#e8d3a6" opacity=".85"/>`);
    }
  }

  if (t.tier >= 4) {
    // Geodesic thermal mirrors suspended beneath the dome ribs
    for (const fx of [-0.32, 0.32]) {
      out.push(`<g transform="translate(${cx + fx * 920},155)">
        <ellipse rx="34" ry="12" fill="${p.accent}" opacity=".85"/>
        <ellipse rx="52" ry="20" fill="${p.light}" opacity=".22"/>
        <line y1="-45" y2="0" stroke="${p.frameHi}" stroke-width="4"/>
      </g>`);
    }
  }

  return out.join('');
}

/** Foreground framing: subtle bottom deck rim & corner pressure stanchions (never blocks buildings). */
function domeInteriorFront(t: DomeTierDef, p: DomePalette) {
  const out: string[] = [];
  out.push(`<path d="M0,0 L95,0 Q35,310 0,625 Z" fill="url(#ribG)" opacity=".75"/>`);
  out.push(`<path d="M1000,0 L905,0 Q965,310 1000,625 Z" fill="url(#ribG)" opacity=".75"/>`);
  out.push(`<path d="M0,598 Q500,568 1000,598 L1000,625 L0,625 Z" fill="#0b0907" opacity=".9"/>`);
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
    const w = (b === 'obelisk' ? 142 : 108) * pos.s / 10;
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

  const k = `${o.preview ? 'pv' : 'bs'}${o.tier.tier}${o.skin.replace(/\W/g, '')}`;
  const ns = (svg: string) => svg.replace(/url\(#/g, `url(#${k}`).replace(/id="/g, `id="${k}`);

  return `<div class="stage tier-${o.tier.tier}">
    <svg class="layer" viewBox="0 0 1000 625" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${ns(background(p, o.tier.tier) + domeInteriorBack(o.tier, p))}</svg>
    ${items}
    <svg class="layer front" viewBox="0 0 1000 625" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${ns(background(p, o.tier.tier).split('</defs>')[0] + '</defs>' + domeInteriorFront(o.tier, p))}</svg>
    <div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>
  </div>`;
}

export const ALL_TIERS = DOME_TIERS;
