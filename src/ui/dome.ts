import { BUILDINGS } from '../data/buildings';
import { DOME_TIERS, PLOTS, domePalette, type DomePalette, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * 2.5D dome scene. World coordinates (x across, z depth) are projected onto a 1000×625 stage.
 * The dome radius grows per tier while the camera pulls back only partially, so each tier is visibly larger
 * on screen and buildings shrink a little. Background SVG → building sprites → front glass overlay.
 */
export const STAGE = { w: 1000, h: 625, floorY: 455 } as const;
export const scaleFor = (tier: DomeTierDef) => 1.25 * Math.pow(220 / tier.radius, 0.55);
export function project(tier: DomeTierDef, x: number, z: number) {
  const s = scaleFor(tier);
  return { x: STAGE.w / 2 + x * s, y: STAGE.floorY + z * s * 0.5, s };
}

function rng(seed: number) { let t = seed; return () => { t = (t * 1103515245 + 12345) & 0x7fffffff; return t / 0x7fffffff; }; }

function background(p: DomePalette, tier: number) {
  const r = rng(7 + tier);
  const snow = Array.from({ length: 50 }, () => `<circle cx="${(r() * 1000).toFixed(0)}" cy="${(r() * 625).toFixed(0)}" r="${(0.6 + r() * 1.4).toFixed(1)}" fill="#cdf6ff" opacity="${(0.15 + r() * 0.4).toFixed(2)}"/>`).join('');
  return `<defs>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#03111a"/><stop offset=".55" stop-color="#0a2a38"/><stop offset="1" stop-color="#1c2a2a"/></linearGradient>
    <radialGradient id="inLight" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="${p.light}" stop-opacity="${0.25 + tier * 0.07}"/><stop offset="1" stop-color="${p.light}" stop-opacity="0"/></radialGradient>
    <linearGradient id="floorG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.floor}"/><stop offset="1" stop-color="#140f0a"/></linearGradient>
    <linearGradient id="frameG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.frameHi}"/><stop offset=".5" stop-color="${p.frame}"/><stop offset="1" stop-color="#1a140c"/></linearGradient>
    <radialGradient id="glassG" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="#ffffff" stop-opacity="${p.glassOpacity + 0.12}"/><stop offset=".5" stop-color="${p.glass}" stop-opacity="${p.glassOpacity}"/><stop offset="1" stop-color="${p.glass}" stop-opacity="${p.glassOpacity * 1.6}"/></radialGradient>
  </defs>
  <rect width="1000" height="625" fill="url(#water)"/>
  <path d="M0,330 L80,250 L150,300 L230,220 L300,290 L0,400 Z M1000,330 L930,240 L860,300 L790,230 L720,295 L1000,410 Z" fill="#06161e" opacity=".9"/>
  ${[180, 420, 690].map((x, i) => `<path d="M${x},0 L${x + 60},0 L${x + 160 + i * 20},625 L${x + 40},625 Z" fill="#9ffcff" opacity=".035"/>`).join('')}
  <ellipse cx="500" cy="590" rx="620" ry="90" fill="#2a2418"/>
  ${snow}`;
}

function arc(cx: number, base: number, rx: number, hy: number) { return `M${cx - rx},${base} A${rx},${hy} 0 0 1 ${cx + rx},${base}`; }

/** Back half: interior glass, floor and tier architecture behind the buildings. */
function domeBack(t: DomeTierDef, p: DomePalette) {
  const s = scaleFor(t), rx = t.radius * s, hy = rx * 0.92, ry = rx * 0.33, cx = 500, fy = STAGE.floorY;
  const top = fy - hy;
  const out: string[] = [];
  out.push(`<path d="${arc(cx, fy, rx, hy)} Z" fill="url(#glassG)"/>`);
  out.push(`<ellipse cx="${cx}" cy="${fy}" rx="${rx}" ry="${ry}" fill="url(#floorG)" stroke="${p.frame}" stroke-width="3"/>`);
  out.push(`<ellipse cx="${cx}" cy="${fy - 10}" rx="${rx * 0.9}" ry="${hy * 0.75}" fill="url(#inLight)"/>`);
  // Meridian ribs (seen through the glass on the back wall)
  const ribs = [5, 9, 11, 14, 18][t.tier - 1];
  for (let i = 1; i < ribs; i++) {
    const f = i / ribs, x = cx - rx + 2 * rx * f, w = Math.abs(x - cx);
    out.push(`<path d="M${x},${fy} Q${cx + (x - cx) * 0.55},${top - 4 + (w / rx) * 20} ${cx},${top}" stroke="${p.frame}" stroke-width="${t.tier === 1 ? 5 : 3}" fill="none" opacity=".55"/>`);
  }
  if (t.tier === 1) {
    const r = rng(3);
    for (let i = 0; i < 9; i++) {
      const a = r() * Math.PI, rr = 0.35 + r() * 0.5;
      const x = cx + Math.cos(a) * rx * rr, y = fy - Math.sin(a) * hy * rr;
      out.push(`<rect x="${x - 16}" y="${y - 12}" width="${26 + r() * 16}" height="${18 + r() * 10}" fill="${r() > 0.5 ? '#c8b48a' : '#5b6a6a'}" opacity=".22" stroke="${p.frameHi}" stroke-opacity=".35" transform="rotate(${(r() * 30 - 15).toFixed(0)} ${x} ${y})"/>`);
    }
    out.push(`<circle cx="${cx}" cy="${top + 30}" r="10" fill="${p.light}" opacity=".7"/>`);
  }
  if (t.tier >= 2) {
    for (const k of [0.35, 0.62]) out.push(`<ellipse cx="${cx}" cy="${fy - hy * k}" rx="${rx * Math.sqrt(1 - k * k)}" ry="${ry * 0.5}" fill="none" stroke="${p.frame}" stroke-width="3" opacity=".5"/>`);
    const lanterns = t.tier === 2 ? 10 : 16;
    for (let i = 0; i < lanterns; i++) {
      const a = Math.PI * (0.06 + 0.88 * (i / (lanterns - 1)));
      out.push(`<circle cx="${cx - Math.cos(a) * rx * 0.94}" cy="${fy - hy * 0.35 - Math.sin(a) * ry * 0.45}" r="5" fill="${p.light}"/><circle cx="${cx - Math.cos(a) * rx * 0.94}" cy="${fy - hy * 0.35 - Math.sin(a) * ry * 0.45}" r="14" fill="${p.light}" opacity=".18"/>`);
    }
  }
  if (t.tier >= 3) {
    // Elevated stone walkway ring + enclosed ruin columns
    out.push(`<ellipse cx="${cx}" cy="${fy}" rx="${rx * 0.8}" ry="${ry * 0.8}" fill="none" stroke="#c9ad7a" stroke-width="${10 * s}" opacity=".75"/>`);
    out.push(`<ellipse cx="${cx}" cy="${fy}" rx="${rx * 0.8}" ry="${ry * 0.8}" fill="none" stroke="#6b5532" stroke-width="2" stroke-dasharray="6 10"/>`);
    for (const fx of [-0.62, -0.42, 0.42, 0.62]) out.push(`<rect x="${cx + fx * rx - 9}" y="${fy - ry * 0.6 - 90 * s}" width="18" height="${90 * s}" fill="#d8bf8e" stroke="#5b4526" stroke-width="2"/><rect x="${cx + fx * rx - 13}" y="${fy - ry * 0.6 - 96 * s}" width="26" height="8" fill="#e8d3a6"/>`);
    out.push(`<ellipse cx="${cx + rx * 0.82}" cy="${fy + ry * 0.15}" rx="${rx * 0.12}" ry="${ry * 0.18}" fill="#0c3446" stroke="#c9ad7a" stroke-width="4"/>`);
  }
  if (t.tier >= 4) {
    // Concentric inner dome + geodesic lattice + mirror arrays
    const irx = rx * 0.58, ihy = hy * 0.62;
    out.push(`<path d="${arc(cx, fy - ry * 0.2, irx, ihy)}" fill="${p.glass}" fill-opacity=".08" stroke="${p.frameHi}" stroke-width="3" opacity=".8"/>`);
    for (let i = 0; i < 7; i++) {
      const y = fy - hy * (0.15 + i * 0.12);
      out.push(`<path d="M${cx - rx * 0.9},${y} L${cx},${y - 40} L${cx + rx * 0.9},${y}" stroke="${p.frameHi}" stroke-width="1.2" fill="none" opacity=".35"/>`);
    }
    for (const fx of [-0.7, 0.7]) out.push(`<g transform="translate(${cx + fx * rx},${fy - hy * 0.55})"><ellipse rx="26" ry="10" fill="${p.accent}" opacity=".9"/><ellipse rx="40" ry="18" fill="${p.light}" opacity=".25"/><line y1="0" y2="40" stroke="${p.frame}" stroke-width="4"/></g>`);
  }
  if (t.tier >= 5) {
    // Palace perimeter wall with arches
    for (let i = 0; i < 12; i++) {
      const a = Math.PI * (i / 11), x = cx - Math.cos(a) * rx * 0.97, y = fy - Math.sin(a) * ry * 0.95;
      out.push(`<path d="M${x - 14},${y} L${x - 14},${y - 34} Q${x},${y - 50} ${x + 14},${y - 34} L${x + 14},${y} Z" fill="#e2c594" stroke="#6b5532" stroke-width="2" opacity=".85"/>`);
    }
  }
  return out.join('');
}

/** Front: outer frame, base ring, sheen — drawn over buildings with pointer-events disabled. */
function domeFront(t: DomeTierDef, p: DomePalette) {
  const s = scaleFor(t), rx = t.radius * s, hy = rx * 0.92, ry = rx * 0.33, cx = 500, fy = STAGE.floorY, top = fy - hy;
  const out: string[] = [];
  out.push(`<path d="${arc(cx, fy, rx, hy)}" fill="none" stroke="url(#frameG)" stroke-width="${[10, 9, 9, 10, 12][t.tier - 1]}"/>`);
  out.push(`<path d="M${cx - rx},${fy} A${rx},${ry} 0 0 0 ${cx + rx},${fy}" fill="none" stroke="url(#frameG)" stroke-width="8"/>`);
  out.push(`<path d="M${cx - rx * 0.7},${fy - hy * 0.55} A${rx * 0.75},${hy * 0.8} 0 0 1 ${cx - rx * 0.1},${top + 12}" stroke="#fff" stroke-width="5" fill="none" opacity=".22" stroke-linecap="round"/>`);
  if (t.tier === 1) for (let i = 0; i <= 14; i++) { const a = Math.PI * (i / 14); out.push(`<circle cx="${cx - Math.cos(a) * rx}" cy="${fy + Math.sin(a) * ry}" r="3.5" fill="${p.frameHi}"/>`); }
  if (t.tier >= 2) for (const side of [-1, 1]) {
    const x = cx + side * rx;
    out.push(`<g transform="translate(${x},${fy - 20})"><rect x="-26" y="-34" width="52" height="54" rx="10" fill="url(#frameG)" stroke="#1a140c" stroke-width="3"/><circle r="14" cy="-8" fill="${p.glass}" fill-opacity=".6" stroke="${p.frameHi}" stroke-width="3"/></g>`);
  }
  if (t.tier >= 5) {
    for (const [dx, h] of [[0, 90], [-0.32, 55], [0.32, 55]] as const) {
      const x = cx + dx * rx, y = dx === 0 ? top : fy - hy * 0.92;
      out.push(`<path d="M${x - 12},${y + 6} L${x},${y - h} L${x + 12},${y + 6} Z" fill="url(#frameG)" stroke="#3a2a10" stroke-width="2"/><circle cx="${x}" cy="${y - h}" r="6" fill="${p.light}"/>`);
    }
  }
  if (t.tier === 4) out.push(`<circle cx="${cx}" cy="${top - 6}" r="14" fill="url(#frameG)"/><circle cx="${cx}" cy="${top - 6}" r="30" fill="${p.light}" opacity=".25"/>`);
  return out.join('');
}

export interface SceneOpts { tier: DomeTierDef; skin: string; selectedPlot?: string | null; preview?: boolean; tutTarget?: string; queueTargets?: Set<string>; upgradable?: Set<string>; markNew?: boolean }

export function domeScene(s: GameState, o: SceneOpts): string {
  const p = domePalette(o.tier, o.skin);
  const plots = PLOTS.filter((pl) => pl.tier <= o.tier.tier).sort((a, b) => a.z - b.z);
  const items = plots.map((pl) => {
    const pos = project(o.tier, pl.x, pl.z);
    const st = s.plots[pl.id];
    const isNew = !!o.preview && o.markNew !== false && pl.tier === o.tier.tier && o.tier.tier > 1;
    const b = st.building ?? pl.fixed;
    const w = (b === 'obelisk' ? 118 : 86) * pos.s / 10; // % of stage width
    const style = `left:${(pos.x / 10).toFixed(2)}%;top:${(pos.y / 6.25).toFixed(2)}%;width:${w.toFixed(2)}%;z-index:${Math.round(100 + pl.z)}`;
    const sel = o.selectedPlot === pl.id ? ' sel' : '';
    const tut = o.tutTarget === `build-${pl.id}` ? ' tut-target' : '';
    if (!b || (o.preview && isNew && !st.level)) {
      return `<button class="plot empty${isNew ? ' new' : ''}${sel}${tut}" style="${style}" ${o.preview ? 'disabled' : `data-act="selplot" data-v="${pl.id}"`} title="${isNew ? 'New plot' : 'Open plot'}">
        ${b && isNew ? `<img src="${sprite(BUILDINGS[b].sprite)}" alt="" class="ghost">` : '<span class="pad">＋</span>'}${isNew ? '<span class="lv new">NEW</span>' : ''}</button>`;
    }
    const busy = o.queueTargets?.has(pl.id), up = o.upgradable?.has(pl.id);
    return `<button class="bld${st.level ? '' : ' ghost'}${sel}${tut}" style="${style}" ${o.preview ? 'disabled' : `data-act="selplot" data-v="${pl.id}"`} title="${esc(BUILDINGS[b].name)}">
      <img src="${sprite(BUILDINGS[b].sprite)}" alt="${esc(BUILDINGS[b].name)}">
      ${o.preview ? '' : `<span class="lv${busy ? ' busy' : up ? ' up' : ''}">${st.level ? `Lv ${st.level}` : 'Build'}${busy ? ' ⚙' : up ? ' ▲' : ''}</span>`}</button>`;
  }).join('');
  // Gradient ids are document-global: namespace them per scene so a preview never borrows the base's palette.
  const k = `${o.preview ? 'pv' : 'bs'}${o.tier.tier}${o.skin.replace(/\W/g, '')}`;
  const ns = (svg: string) => svg.replace(/url\(#/g, `url(#${k}`).replace(/id="/g, `id="${k}`);
  return `<div class="stage tier-${o.tier.tier}">
    <svg class="layer" viewBox="0 0 1000 625" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${ns(background(p, o.tier.tier) + domeBack(o.tier, p))}</svg>
    ${items}
    <svg class="layer front" viewBox="0 0 1000 625" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${ns(background(p, o.tier.tier).split('</defs>')[0] + '</defs>' + domeFront(o.tier, p))}</svg>
    <div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>
  </div>`;
}

export const ALL_TIERS = DOME_TIERS;
