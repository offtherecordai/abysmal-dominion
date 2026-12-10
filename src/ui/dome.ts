import { BUILDINGS, type BuildingId, type District } from '../data/buildings';
import { PLOTS, domePalette, type DomeTierDef } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';

/**
 * The Dominion city view: a wide underwater deck split into four districts, every building standing on it as its own
 * structure.
 *
 *   Command, Research & Intel along the north edge; the Central Core & Crew in the middle west, round the Magma Core;
 *   the Resource & Vault Wing over the whole east side; the Naval & Military Wing along the south, beside the open-water
 *   basin of the Drydock.
 *
 * The ground (one inline SVG) is the dome floor: deck plating, a raised platform for each district, walkways, water
 * channels and faint district names, inside the dome's glass rim, with open water above it for the sea life
 * (domeswim.ts). Each plot is a button standing on that ground: a footprint glow in the building's accent colour,
 * the building itself (a painted isometric sprite, or one of the vector buildings drawn by tools/dome-buildings.py),
 * a few animated details, and a nameplate under it (role icon, short name, level badge).
 *
 * Every size is in ground units (GROUND), shown at 0.5 px × the city zoom (--cz, main.ts). Nameplates scale with the
 * zoom too, so the spacing that keeps them apart (DECK_AT, checked by tests/domeview.test.ts) holds at every zoom.
 */
export const GROUND = { w: 5920, h: 4190 } as const;
/** Where the deck starts inside the ground: open water above it, a thin margin round the other sides. */
const DECK_X = 160, DECK_Y = 420;

/** The chamber painting and the old panorama: still the source of the building sheet's crops (artThumb). */
export const ART = { w: 2816, h: 1536 } as const;
export const PANO = { x0: -1232, y0: -1840, w: 5272, h: 5000 } as const;
/** Painted structure for each plot in the chamber painting / panorama: the crop artThumb cuts for a sheet thumbnail. */
const ART_BOX: Record<string, [number, number, number, number]> = {
  p_magmacore: [1200, 170, 1640, 900], p_temple: [1460, 880, 1900, 1490], p_beacon: [1030, 600, 1135, 810], p_vault: [800, 170, 1015, 500],
  p_exchanger: [470, 800, 850, 1090], p_mirror: [2290, 850, 2640, 1250], p_barracks: [770, 1990, 1300, 2760], p_subdock: [1560, 1820, 2220, 2700],
  p_archive: [3510, 890, 3840, 1240], p_dome: [-370, 470, 70, 940], p_hall: [-630, 230, -320, 800],
};

/** Inline style that crops the painting to a plot's structure, for a thumbnail (the intro card, the profile). */
export function artThumb(plotId: string): string | null {
  const box = ART_BOX[plotId]; if (!box) return null;
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, side = Math.max(w, h);
  const inner = x0 >= 0 && y0 >= 0 && x1 <= ART.w && y1 <= ART.h;
  const img = inner ? 'dome_interior.jpg' : 'dome_panorama.webp', ox = inner ? 0 : PANO.x0, oy = inner ? 0 : PANO.y0, iw = inner ? ART.w : PANO.w, ih = inner ? ART.h : PANO.h;
  const cx = (x0 + x1) / 2 - ox, cy = (y0 + y1) / 2 - oy;
  const left = Math.min(Math.max(cx - side / 2, 0), iw - side), top = Math.min(Math.max(cy - side / 2, 0), ih - side);
  return `background-image:url('${sprite(img)}');background-size:${((iw / side) * 100).toFixed(1)}% ${((ih / side) * 100).toFixed(1)}%;background-position:${((left / (iw - side)) * 100).toFixed(1)}% ${((top / (ih - side)) * 100).toFixed(1)}%`;
}

/**
 * Each plot on the deck: [x, y, size] in deck units. (x, y) is the middle of the building's footprint; `size` is the
 * width of its picture. Seven columns 760 apart and five rows, the Magma Core and the Drydock straddling two columns.
 */
const C = [460, 1220, 1980, 2740, 3500, 4260, 5020], R = [520, 1260, 1940, 2600, 3320];
const DECK: Record<string, [number, number, number]> = {
  // Command, Research & Intel (north)
  p_temple: [C[0], R[0], 380], p_archive: [C[1], R[0], 420], p_hall: [C[2], R[0], 420], p_subdock: [C[3], R[0], 440], p_beacon: [C[4], R[0], 400],
  // Central Core & Crew
  p_mirror: [C[0], R[1], 420], p_exchanger: [C[1], R[1], 420], p_magmacore: [2360, 1300, 640],
  p_quarters: [C[0], R[2], 400], p_messhall: [C[1], R[2], 400], p_sickbay: [C[2], R[2], 400],
  // Resource & Vault Wing (east)
  o7: [C[5], R[0], 400], o10: [C[6], R[0], 400],
  o1: [C[4], R[1], 400], o3: [C[5], R[1], 400], o5: [C[6], R[1], 400],
  o2: [C[4], R[2], 400], p_vault: [C[5], R[2], 420], o6: [C[6], R[2], 400],
  o4: [C[4], R[3], 400], o8: [C[5], R[3], 400], o9: [C[6], R[3], 400],
  // Naval & Military (south)
  p_hullbay: [C[0], R[3], 420], p_spearbay: [C[1], R[3], 420], p_goliathbay: [C[2], R[3], 460], p_dome: [C[3], R[3], 420],
  p_bulkhead: [C[0], R[4], 440], p_barracks: [2360, R[4], 560],
};
/** Each plot's place in ground units: [x, y, size]. */
export const DECK_AT: Record<string, [number, number, number]> = Object.fromEntries(Object.entries(DECK).map(([id, [x, y, s]]) => [id, [x + DECK_X, y + DECK_Y, s]]));

/** The four districts: their name on the deck, their colour, and the platforms they stand on (deck units). */
export const DISTRICTS: Record<District, { name: string; color: string; boxes: [number, number, number, number][]; label: [number, number] }> = {
  command: { name: 'COMMAND · RESEARCH · INTEL', color: '#c084fc', boxes: [[110, 70, 3830, 780]], label: [150, 52] },
  core: { name: 'CENTRAL CORE & CREW', color: '#22d3ee', boxes: [[110, 860, 3060, 2200]], label: [160, 930] },
  resource: { name: 'RESOURCE & VAULT WING', color: '#fbbf24', boxes: [[3930, 70, 5490, 780], [3160, 860, 5490, 2930]], label: [3970, 52] },
  naval: { name: 'NAVAL & MILITARY WING', color: '#38bdf8', boxes: [[110, 2280, 3060, 3610]], label: [160, 2350] },
};
/** The district of a plot: its building's, or the Resource Wing for an open plot. */
export const plotDistrict = (plotId: string): District => {
  const b = PLOTS.find((p) => p.id === plotId)?.fixed;
  return b ? BUILDINGS[b].district : 'resource';
};

/** Picture of each building: a painted sprite (.webp) or a vector building (.svg, tools/dome-buildings.py). */
const BUILDING_ART: Record<BuildingId, string> = {
  magmacore: 'magma_core.svg', exchanger: 'thermal_exchanger.png', mirror: 'thermal_mirror.png', messhall: 'mess_hall.svg', quarters: 'crew_quarters.svg', sickbay: 'sickbay.svg',
  kelpfarm: 'kelp_farm.png', quarry: 'ore_crusher.png', ventrig: 'gas_extractor.png', smeltery: 'alloy_smeltery.png', vault: 'supply_vault.png',
  barracks: 'fleet_berth.png', hullbay: 'hullguard_bay.svg', spearbay: 'spearhead_bay.svg', goliathbay: 'submarine_drydock.png', dome: 'trench_medbay.png', bulkhead: 'perimeter_bulkhead.svg',
  subdock: 'sonar_spire.png', hall: 'covenant_hall.svg', archive: 'research_lab.png', relicbeacon: 'sonar_relay.png', temple: 'temple_arch.png',
};
/** URL of a building's picture. */
export function buildingArt(b: BuildingId | string | null | undefined): string | null {
  const key = b ? BUILDING_ART[b as BuildingId] : undefined;
  return key ? sprite(`buildings/${key}`) : null;
}
/** Small picture of a building. */
export function buildingIcon(b: BuildingId, cls: string): string {
  const art = buildingArt(b);
  return art ? `<img class="${cls}" src="${art}" alt="" draggable="false">` : '';
}

/** Each building's accent: its footprint glow, rim light, nameplate icon and selection ring. */
export const ACCENT: Record<BuildingId, string> = {
  magmacore: '#22d3ee', exchanger: '#fb923c', mirror: '#facc15', messhall: '#fbbf24', quarters: '#5eead4', sickbay: '#fb7185',
  kelpfarm: '#2dd4bf', quarry: '#f59e0b', ventrig: '#a78bfa', smeltery: '#f97316', vault: '#eab308',
  barracks: '#38bdf8', hullbay: '#60a5fa', spearbay: '#a3e635', goliathbay: '#94a3b8', dome: '#f472b6', bulkhead: '#f87171',
  subdock: '#818cf8', hall: '#c084fc', archive: '#67e8f9', relicbeacon: '#5eead4', temple: '#e879f9',
};
/** Role icons (24×24, stroked) for the nameplates and the building sheet. */
export const ROLE_ICON: Record<BuildingId | 'open', string> = {
  magmacore: '<path d="M12 2l8 4.5v9L12 20l-8-4.5v-9z"/><path d="M12 7c1.6 2.4 3 3.6 3 6a3 3 0 0 1-6 0c0-1.4.8-2.4 1.4-3 .2 1 .8 1.4 1.6 1.4 0-1.8-.6-3 0-4.4z"/>',
  exchanger: '<path d="M12 2v20M8 6h8M7 10h10M8 14h8M9 18h6"/>',
  mirror: '<path d="M4 18a8 8 0 0 1 16 0zM12 10V3M5 6l2 2M19 6l-2 2"/>',
  messhall: '<path d="M7 3v18M5 3v5a2 2 0 0 0 4 0V3M16 3c-2 1-2.5 6 0 8v10"/>',
  quarters: '<path d="M3 19v-7h18v7M3 16h18M6 12V8h5v4"/>',
  sickbay: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>',
  kelpfarm: '<path d="M12 21c0-6-4-8-4-13 3 1 4 4 4 7M12 21c0-5 4-7 4-11-3 1-4 3-4 5"/>',
  quarry: '<path d="M12 3l7 6-7 12-7-12zM5 9h14M9 9l3 12 3-12"/>',
  ventrig: '<path d="M8 21h8M12 3c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z"/>',
  smeltery: '<path d="M4 15h16l-2 5H6zM8 15V9h8v6M10 9V5M14 9V6"/>',
  vault: '<path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2"/>',
  barracks: '<path d="M3 14c0-3 4-5 9-5s9 2 9 5-4 4-9 4-9-1-9-4zM10 9V6h3v3"/><path d="M2 20c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0"/>',
  hullbay: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  spearbay: '<path d="M4 20L18 6M13 4h7v7M7 13l4 4"/>',
  goliathbay: '<path d="M7 21v-5l-2-3V8l3-3h8l3 3v5l-2 3v5M9 9h6M9 13h6"/>',
  dome: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10zM12 9v6M9 12h6"/>',
  bulkhead: '<path d="M3 6h18v12H3zM3 12h18M9 6v6M15 12v6"/>',
  subdock: '<path d="M9 21l1-10h4l1 10M8 11h8M12 11V4l5 2.5L12 9"/>',
  hall: '<path d="M4 20h16M6 20v-7M10 20v-7M14 20v-7M18 20v-7M3 13h18M5 13a7 7 0 0 1 14 0"/>',
  archive: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
  relicbeacon: '<path d="M5 19A10 10 0 0 1 19 5M8 16a6 6 0 0 1 8-8M12 12l5-5M12 12v9M8 21h8"/>',
  temple: '<path d="M4 21V9l8-5 8 5v12M9 21v-6a3 3 0 0 1 6 0v6"/>',
  open: '<path d="M12 5v14M5 12h14"/>',
};
export const roleIcon = (b: BuildingId | 'open', cls = 'r-ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ROLE_ICON[b]}</svg>`;

/**
 * Animated details laid over a painted building, in percent of its picture: [kind, x, y, size, colour, delay s].
 * bub: rising bubbles · ping: expanding rings · glow: pulsing light · spin: a turning ring · ember: rising sparks ·
 * vap: drifting vapour · beam: a sweeping searchlight · blink: a signal light. Vector buildings animate themselves.
 */
type Fx = [kind: 'bub' | 'ping' | 'glow' | 'spin' | 'ember' | 'vap' | 'beam' | 'blink', x: number, y: number, size: number, color: string, delay?: number];
const FX: Partial<Record<BuildingId, Fx[]>> = {
  kelpfarm: [['glow', 50, 42, 46, '#2dd4bf'], ['bub', 42, 30, 4, '#ccfbf1'], ['bub', 55, 28, 3, '#ccfbf1', -1.1], ['bub', 62, 34, 3.5, '#ccfbf1', -2.2]],
  quarry: [['spin', 74, 30, 16, '#f59e0b'], ['vap', 40, 18, 12, '#d6b88a'], ['glow', 60, 52, 30, '#f59e0b']],
  ventrig: [['vap', 50, 6, 16, '#a78bfa'], ['vap', 56, 10, 13, '#5eead4', -1.6], ['glow', 52, 40, 36, '#a78bfa']],
  exchanger: [['glow', 50, 42, 40, '#a78bfa'], ['ping', 50, 46, 30, '#fb923c', -0.8], ['vap', 60, 8, 10, '#e9d5ff']],
  mirror: [['glow', 50, 40, 42, '#facc15'], ['blink', 50, 20, 4, '#fef9c3']],
  smeltery: [['glow', 48, 48, 34, '#f97316'], ['ember', 46, 40, 3, '#fdba74'], ['ember', 52, 42, 2.5, '#fed7aa', -1.3], ['vap', 30, 10, 12, '#cbd5e1']],
  vault: [['spin', 50, 52, 30, '#eab308'], ['blink', 50, 26, 3.5, '#fde68a']],
  barracks: [['beam', 30, 22, 30, '#7dd3fc'], ['blink', 72, 26, 3.5, '#f87171', -1], ['ping', 50, 70, 30, '#38bdf8']],
  goliathbay: [['glow', 50, 52, 40, '#94a3b8'], ['blink', 36, 48, 3, '#fde047'], ['blink', 64, 40, 3, '#fde047', -1.5]],
  dome: [['glow', 50, 46, 36, '#f472b6'], ['ping', 50, 36, 24, '#f9a8d4']],
  subdock: [['beam', 50, 9, 34, '#a5b4fc'], ['glow', 50, 12, 18, '#818cf8']],
  archive: [['glow', 40, 40, 30, '#67e8f9'], ['glow', 60, 38, 22, '#a78bfa', -1.2]],
  relicbeacon: [['ping', 50, 30, 46, '#5eead4'], ['ping', 50, 30, 46, '#5eead4', -1.5]],
  temple: [['spin', 47, 60, 22, '#e879f9'], ['glow', 47, 60, 28, '#e879f9']],
};
const fxHtml = (b: BuildingId) => (FX[b] ?? []).map(([k, x, y, sz, c, d]) =>
  `<i class="fx fx-${k}" style="left:${x}%;top:${y}%;--sz:${sz}%;--c:${c}${d ? `;animation-delay:${d}s` : ''}"></i>`).join('');

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

export interface SceneOpts {
  tier: DomeTierDef;
  skin: string;
  selectedPlot?: string | null;
  preview?: boolean;
  tutTarget?: string;
  queueTargets?: Set<string>;
  upgradable?: Set<string>;
  markNew?: boolean;
  /** Markup laid over the ground and under the buildings: the sea life in the open water (domeswim.ts). */
  life?: string;
}

/** The dome floor: water, the glass rim, plating, district platforms, walkways, water channels and district names. */
function groundSvg(o: SceneOpts): string {
  const pal = domePalette(o.tier, o.skin);
  const g = (x: number) => x + DECK_X, h = (y: number) => y + DECK_Y;
  const plats = (Object.entries(DISTRICTS) as [District, (typeof DISTRICTS)[District]][]).map(([, d]) => d.boxes.map(([x0, y0, x1, y1]) =>
    `<rect x="${g(x0)}" y="${h(y0)}" width="${x1 - x0}" height="${y1 - y0}" rx="70" fill="${d.color}" fill-opacity=".05" stroke="${d.color}" stroke-opacity=".38" stroke-width="7"/>`
    + `<rect x="${g(x0) + 22}" y="${h(y0) + 22}" width="${x1 - x0 - 44}" height="${y1 - y0 - 44}" rx="54" fill="none" stroke="${d.color}" stroke-opacity=".16" stroke-width="3" stroke-dasharray="26 22"/>`).join('')).join('');
  const labels = Object.values(DISTRICTS).map((d) => `<text x="${g(d.label[0])}" y="${h(d.label[1])}" fill="${d.color}">${d.name}</text>`).join('');
  // Walkways: the avenues between districts, and a spoke from the core to each crew building.
  const core = DECK.p_magmacore;
  const spokes = ['p_exchanger', 'p_mirror', 'p_quarters', 'p_messhall', 'p_sickbay'].map((id) => `M${g(core[0])} ${h(core[1])} L${g(DECK[id][0])} ${h(DECK[id][1])}`).join(' ');
  const walks = `M${g(80)} ${h(820)} H${g(5520)} M${g(80)} ${h(2240)} H${g(3110)} M${g(3110)} ${h(820)} V${h(3620)} M${g(2360)} ${h(2240)} V${h(3320)} M${g(3110)} ${h(1600)} H${g(5520)} ${spokes}`;
  // Water: a channel down the middle of the deck, a moat round the core plaza and the Drydock's open basin.
  const chan = `M${g(3110)} ${h(900)} V${h(2900)}`;
  const basin = `<rect x="${g(3170)}" y="${h(2990)}" width="${5490 - 3170}" height="${3610 - 2990}" rx="80" fill="url(#gw)" stroke="#38bdf8" stroke-opacity=".45" stroke-width="6"/>`;
  const moat = `<ellipse cx="${g(core[0])}" cy="${h(core[1] - 40)}" rx="430" ry="250" fill="none" stroke="url(#gw)" stroke-width="46"/>`;
  return `<svg class="deck-svg" viewBox="0 0 ${GROUND.w} ${GROUND.h}" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="gsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#031a33"/><stop offset=".3" stop-color="#04142a"/><stop offset="1" stop-color="#020a17"/></linearGradient>
      <radialGradient id="gfloor" cx=".42" cy=".42" r=".75"><stop offset="0" stop-color="${pal.floor}" stop-opacity=".95"/><stop offset="1" stop-color="#07111f"/></radialGradient>
      <linearGradient id="gw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0e7490"/><stop offset=".5" stop-color="#0891b2" stop-opacity=".85"/><stop offset="1" stop-color="#155e75"/></linearGradient>
      <pattern id="gplate" width="120" height="120" patternUnits="userSpaceOnUse"><path d="M0 0H120V120" fill="none" stroke="#9fc4e8" stroke-opacity=".07" stroke-width="3"/><circle cx="8" cy="8" r="3" fill="#9fc4e8" fill-opacity=".1"/></pattern>
    </defs>
    <rect width="${GROUND.w}" height="${GROUND.h}" fill="url(#gsea)"/>
    <rect class="deck-rim-glow" x="40" y="300" width="${GROUND.w - 80}" height="${GROUND.h - 340}" rx="260" fill="none" stroke="${pal.light}" stroke-opacity=".25" stroke-width="70"/>
    <rect x="40" y="300" width="${GROUND.w - 80}" height="${GROUND.h - 340}" rx="260" fill="url(#gfloor)"/>
    <rect x="40" y="300" width="${GROUND.w - 80}" height="${GROUND.h - 340}" rx="260" fill="url(#gplate)"/>
    ${plats}
    <path d="${walks}" fill="none" stroke="#0b1626" stroke-opacity=".85" stroke-width="70" stroke-linecap="round"/>
    <path d="${walks}" fill="none" stroke="#5f8bb8" stroke-opacity=".22" stroke-width="54" stroke-linecap="round"/>
    <path class="deck-lights" d="${walks}" fill="none" stroke="${pal.light}" stroke-opacity=".55" stroke-width="5" stroke-dasharray="14 46" stroke-linecap="round"/>
    <path d="${chan}" fill="none" stroke="url(#gw)" stroke-width="80" stroke-linecap="round"/>
    <path class="deck-shimmer" d="${chan}" fill="none" stroke="#a5f3fc" stroke-opacity=".5" stroke-width="6" stroke-dasharray="40 90"/>
    ${moat}<ellipse class="deck-shimmer" cx="${g(core[0])}" cy="${h(core[1] - 40)}" rx="430" ry="250" fill="none" stroke="#a5f3fc" stroke-opacity=".45" stroke-width="5" stroke-dasharray="40 90"/>
    ${basin}<path class="deck-shimmer" d="M${g(3260)} ${h(3150)} H${g(5400)} M${g(3260)} ${h(3300)} H${g(5400)} M${g(3260)} ${h(3450)} H${g(5400)}" stroke="#a5f3fc" stroke-opacity=".35" stroke-width="5" stroke-dasharray="60 120"/>
    <g class="deck-labels">${labels}</g>
    <rect x="40" y="300" width="${GROUND.w - 80}" height="${GROUND.h - 340}" rx="260" fill="none" stroke="${pal.frame}" stroke-width="26"/>
    <rect x="40" y="300" width="${GROUND.w - 80}" height="${GROUND.h - 340}" rx="260" fill="none" stroke="${pal.frameHi}" stroke-opacity=".7" stroke-width="5"/>
  </svg>`;
}

export function domeScene(s: GameState, o: SceneOpts): string {
  const mods = PLOTS.map((pl) => {
    const at = DECK_AT[pl.id];
    if (!at) return null;
    const [x, y, size] = at;
    const st = s.plots[pl.id] ?? { building: null, level: 0 };
    const locked = pl.tier > o.tier.tier;
    const isNew = !!o.preview && o.markNew !== false && pl.tier === o.tier.tier && o.tier.tier > 1;
    const b = st.building ?? pl.fixed ?? null;
    const sel = o.selectedPlot === pl.id ? ' sel' : '';
    const tut = o.tutTarget === `build-${pl.id}` ? ' tut-target' : '';
    const act = o.preview ? 'disabled' : locked ? `data-act="lockedplot" data-v="${pl.tier}"` : `data-act="selplot" data-v="${pl.id}"`;
    const busy = o.queueTargets?.has(pl.id), up = o.upgradable?.has(pl.id);
    const name = b ? BUILDINGS[b].name : 'Open plot';
    const accent = b ? ACCENT[b] : '#7dd3fc';
    const state = locked && !isNew ? ' locked' : b && !st.level && !isNew ? ' ghost' : !b ? ' open' : ' built';
    // Nameplate: role icon, the short name, and the level badge (or what the plot is waiting for).
    let plate = '';
    if (isNew) plate = '<span class="dnp new"><b>NEW</b></span>';
    else if (o.preview) plate = '';
    else if (locked) plate = `<span class="dnp lock" aria-hidden="true"><i>🔒</i><b>T${pl.tier}</b></span>`;
    else if (b) plate = `<span class="dnp${busy ? ' busy' : up ? ' up' : st.level ? '' : ' build'}">${roleIcon(b, 'dnp-ic')}<b>${esc(BUILDINGS[b].short)}</b><em>${st.level ? `Lv ${st.level}` : 'Build'}</em>${busy ? '<u aria-label="upgrading">⏱</u>' : up ? '<u aria-label="can upgrade">▲</u>' : ''}</span>`;
    else plate = `<span class="dnp open">${roleIcon('open', 'dnp-ic')}<b>Build</b></span>`;
    const art = b ? buildingArt(b) : null;
    const body = art && !(locked && !pl.fixed)
      ? `<span class="m-art"><img src="${art}" alt="" draggable="false" loading="lazy" decoding="async"></span>${b && st.level && !locked ? fxHtml(b) : ''}`
      : `<span class="m-pad" aria-hidden="true"></span>${locked ? '' : '<span class="m-plus" aria-hidden="true">+</span>'}`;
    const dist = b ? BUILDINGS[b].district : 'resource';
    const style = `left:${pct(x - size / 2, GROUND.w)};top:${pct(y - size * 0.85, GROUND.h)};width:${pct(size, GROUND.w)};height:${pct(size * 1.15, GROUND.h)};--ac:${accent}`;
    return { y, html: `<button class="mod d-${dist} b-${b ?? 'open'}${state}${sel}${tut}" style="${style}" ${act} title="${esc(name)}${locked ? ` · unlocks at Dome Tier ${pl.tier}` : ''}" aria-label="${esc(name)}${st.level ? `, level ${st.level}` : ''}"><span class="m-foot" aria-hidden="true"></span>${body}${plate}</button>` };
  }).filter((m): m is { y: number; html: string } => !!m);
  // Back to front, so nearer buildings stand in front of farther ones.
  const html = mods.sort((a, b) => a.y - b.y).map((m) => m.html).join('');
  return `<div class="deck tier-${o.tier.tier}${o.preview ? ' preview' : ''}">
    ${groundSvg(o)}
    ${o.life ?? ''}
    ${html}
    ${o.preview ? `<div class="tier-badge">Tier ${o.tier.tier} · ${esc(o.tier.name)}</div>` : ''}
  </div>`;
}

/** The ground the city view pans over: the deck, sized from the city zoom. `mini` is the small still in the tier preview. */
export function cityGround(scene: string, mini = false): string {
  return `<div class="deck-ground${mini ? ' mini' : ''}" style="--gw:${GROUND.w};--gh:${GROUND.h}">${scene}</div>`;
}
