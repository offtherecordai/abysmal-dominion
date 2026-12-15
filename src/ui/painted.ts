import { BUILDINGS, type BuildingId } from '../data/buildings';
import { PLOTS } from '../data/dome';
import type { GameState } from '../core/state';
import { esc, sprite } from './html';
import { ACCENT, buildingArt, roleIcon } from './dome';
import type { View3DOpts } from './dome3d';
import { DomeLife, crewMix, type LifePlot } from './paintedlife';
import { PaintedFX, liteDevice, type FxPlot } from './paintedfx';
import { palaceArt } from './palacefx';

/**
 * The painted Dominion (Abysmal Dominion 2.0): one painting of the empty dome as the floor, and every building drawn
 * as its own painted picture standing on its plot, in the art style of the 2.0 reference.
 *
 *   public/sprites/dome/painted/floor.webp        the empty dome (glass, ocean, deck, district pads, lamps, planting);
 *                                                 floor@2x.webp is the same painting at twice the size, for sharp screens
 *   public/sprites/buildings/painted/<id>.webp    a building's painting, keyed from assets/painted/<id>.png
 *   public/sprites/buildings/painted/<id>-s2.webp, -s3.webp   its upgrade stages, where painted (see STAGE_ART)
 *
 * A building without a painting yet keeps its older sprite (public/sprites/buildings/dome/), so every plot always
 * shows something. Each plot is a button with the usual data-act="selplot" (or "lockedplot"), so the game's own
 * click handling runs unchanged. The scene lives in one element that is kept across the app's re-renders (moved into
 * each new `.city`), so panning, zooming and pictures already loaded survive every render.
 *
 * Controls: one finger or the mouse pans, two fingers or the wheel zoom about the point under them.
 */

/** The floor painting's size in pixels: every position below is in these pixels. */
export const FLOOR = { w: 1199, h: 1312 } as const;

/**
 * Each plot on the painting: [x, y, width]. (x, y) is the middle of the building's pad on the deck; width is the
 * picture's width. Grouped by district: Command top left, Central Core top right, Naval bottom right, Resource bottom
 * left, the Magma Core on the round plaza in the middle. Checked by tests/painted-layout.test.ts.
 */
export const SLOTS: Record<string, [number, number, number]> = {
  p_magmacore: [600, 560, 330],
  // Command, Research & Intel
  p_archive: [205, 395, 165], p_hall: [390, 385, 170], p_beacon: [130, 520, 150], p_subdock: [300, 505, 165], p_temple: [470, 300, 140],
  // Central Core & Crew
  p_messhall: [810, 385, 170], p_exchanger: [995, 395, 165], p_quarters: [1070, 520, 150], p_sickbay: [900, 505, 165], p_mirror: [730, 300, 140],
  // Naval & Military Wing
  p_spearbay: [800, 690, 160], p_hullbay: [985, 680, 165], p_diverbay: [1110, 780, 140], p_barracks: [860, 840, 190],
  p_goliathbay: [1050, 900, 165], p_dome: [720, 960, 165], p_bulkhead: [910, 1030, 160],
  // Resource & Vault Wing
  o1: [400, 690, 150], o2: [225, 680, 150], o3: [100, 790, 130], p_vault: [330, 820, 160], o4: [170, 900, 150], o5: [480, 880, 150],
  o6: [300, 965, 150], o7: [130, 1010, 140], o8: [470, 1040, 150], o9: [600, 770, 140], o10: [600, 1110, 140],
};

/** Buildings with a 2.0 painting (all 23, from art packs 01 and 02). One without would keep its older sprite. */
export const PAINTED: ReadonlySet<BuildingId> = new Set<BuildingId>([
  'magmacore', 'exchanger', 'mirror', 'messhall', 'quarters', 'sickbay',
  'kelpfarm', 'quarry', 'ventrig', 'smeltery', 'vault',
  'barracks', 'hullbay', 'spearbay', 'diverbay', 'goliathbay', 'dome', 'bulkhead',
  'subdock', 'hall', 'archive', 'relicbeacon', 'temple',
]);

/**
 * How a picture sits on its slot. `pad` is how far down the picture (0 top – 1 bottom) the middle of its pad is;
 * `fill` is the share of the picture's width the building takes up (the older sprites have empty margins).
 */
const FIT = { painted: { pad: 0.74, fill: 1 }, older: { pad: 0.76, fill: 0.92 } };

/**
 * Upgrade stages with a painting so far, and where each picture's pad middle is (0 top – 1 bottom, measured when the
 * art was keyed: tooling key_all.py). A building shows stage 2 from level 10 and stage 3 from level 20; a stage not painted yet falls back
 * to the stage below it. Art pack 02 (complete) has both stages for all 23 buildings. The values line the front edge of
 * each stage's base up with the level 1 picture's, so a building stays put when it upgrades.
 */
export const STAGE_ART: Partial<Record<BuildingId, Partial<Record<2 | 3, number>>>> = {
  archive: { 2: 0.748, 3: 0.789 },
  barracks: { 2: 0.714, 3: 0.743 },
  bulkhead: { 2: 0.748, 3: 0.773 },
  diverbay: { 2: 0.736, 3: 0.757 },
  dome: { 2: 0.804, 3: 0.823 },
  exchanger: { 2: 0.773, 3: 0.803 },
  goliathbay: { 2: 0.777, 3: 0.789 },
  hall: { 2: 0.75, 3: 0.789 },
  hullbay: { 2: 0.718, 3: 0.739 },
  kelpfarm: { 2: 0.734, 3: 0.77 },
  magmacore: { 2: 0.826, 3: 0.853 },
  messhall: { 2: 0.781, 3: 0.801 },
  mirror: { 2: 0.779, 3: 0.797 },
  quarry: { 2: 0.74, 3: 0.787 },
  quarters: { 2: 0.765, 3: 0.788 },
  relicbeacon: { 2: 0.774, 3: 0.782 },
  sickbay: { 2: 0.733, 3: 0.777 },
  smeltery: { 2: 0.726, 3: 0.749 },
  spearbay: { 2: 0.767, 3: 0.769 },
  subdock: { 2: 0.749, 3: 0.785 },
  temple: { 2: 0.786, 3: 0.825 },
  vault: { 2: 0.717, 3: 0.739 },
  ventrig: { 2: 0.716, 3: 0.774 },
};
export const STAGE_LEVELS = { 2: 10, 3: 20 } as const;
/** The upgrade stage (1–3) a level shows. */
export const stageOf = (level: number): 1 | 2 | 3 => level >= STAGE_LEVELS[3] ? 3 : level >= STAGE_LEVELS[2] ? 2 : 1;
/** The painted stage a building shows at a level: the highest painted stage at or below its stage. */
export function paintedStage(b: BuildingId, level: number): 1 | 2 | 3 {
  const st = stageOf(level), art = STAGE_ART[b];
  if (st === 3 && art?.[3]) return 3;
  if (st >= 2 && art?.[2]) return 2;
  return 1;
}

export const paintedUrl = (b: BuildingId, stage: 1 | 2 | 3 = 1) => sprite(`buildings/painted/${b}${stage > 1 ? `-s${stage}` : ''}.webp`);
/** The best picture of a building at a level: its 2.0 painting (at its upgrade stage), else its older sprite. */
export const buildingPicture = (b: BuildingId, level = 1): string | null => PAINTED.has(b) ? paintedUrl(b, paintedStage(b, level)) : buildingArt(b);

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

/**
 * Lock badges that would touch a neighbour's picture, moved within their own pad: [left, top] of the badge in the plot
 * box (the default is the pad's front edge, 50% / 84%). The Mirror Array's pad sits next to the Mess Hall, whose roof
 * reaches over the right of that front edge; its badge sits at the same depth as the other back-row lock (Tier 3,
 * on the Temple pad) but toward the plaza, inside its own pad.
 */
const LOCK_PLATE: Record<string, [number, number]> = { p_mirror: [0.33, 0.84] };

/** Markup of one plot: its picture (or empty/locked pad) and its nameplate. `mini` drops the plates (the tier preview). */
function plotHtml(s: GameState, o: View3DOpts, plotId: string, mini: boolean): { y: number; html: string } | null {
  const slot = SLOTS[plotId], pl = PLOTS.find((p) => p.id === plotId);
  if (!slot || !pl) return null;
  const [x, y, w] = slot;
  const st = s.plots[plotId] ?? { building: null, level: 0 };
  const locked = pl.tier > o.tier.tier;
  const b = (st.building ?? pl.fixed ?? null) as BuildingId | null;
  const level = st.level ?? 0;
  const busy = !!o.queueTargets?.has(plotId), up = !!o.upgradable?.has(plotId);
  const sel = o.selectedPlot === plotId, tut = o.tutTarget === `build-${plotId}`;
  const ac = b ? ACCENT[b] : '#7dd3fc';
  const name = b ? BUILDINGS[b].name : 'Open plot';
  let body: string;
  const url = b && !locked ? buildingPicture(b, level) : null;
  if (url) {
    const fit = PAINTED.has(b!) ? FIT.painted : FIT.older;
    const stage = PAINTED.has(b!) ? paintedStage(b!, level) : 1;
    const pad = stage > 1 ? STAGE_ART[b!]![stage as 2 | 3]! : fit.pad;
    const iw = w / fit.fill;
    const state = level <= 0 ? (busy ? ' building' : ' blueprint') : '';
    const place = `width:${pct(iw, w)};left:${pct((w - iw) / 2, w)};--pad:${pad}`;
    body = b === 'magmacore' && !mini
      ? palaceArt(stage, url, state, place)
      : `<img class="pd-art${state}" src="${url}" alt="" draggable="false" decoding="async" style="${place}">`;

  } else body = `<span class="pd-pad${locked ? ' locked' : ''}" aria-hidden="true"></span>`;
  let plate = '';
  if (!mini) {
    if (locked) {
      const at = LOCK_PLATE[plotId];
      plate = `<span class="dnp lock"${at ? ` style="left:${at[0] * 100}%;top:${at[1] * 100}%"` : ''}><i>🔒</i><b>T${pl.tier}</b></span>`;
    }
    else if (b) plate = `<span class="dnp${busy ? ' busy' : up ? ' up' : level ? '' : ' build'}">${roleIcon(b, 'dnp-ic')}<b>${esc(BUILDINGS[b].short)}</b><em>${level ? `Lv ${level}` : 'Build'}</em>${busy ? '<u aria-label="upgrading">⏱</u>' : up ? '<u aria-label="can upgrade">▲</u>' : ''}${o.alerts?.has(plotId) ? '<i class="dnp-bang" aria-label="Something to do">!</i>' : ''}</span>`;
    else plate = `<span class="dnp open">${roleIcon('open', 'dnp-ic')}<b>Build</b></span>`;
  }
  const act = mini ? 'disabled' : locked ? `data-act="lockedplot" data-v="${pl.tier}"` : `data-act="selplot" data-v="${plotId}"`;
  const cls = `pd-plot${sel ? ' sel' : ''}${tut ? ' pd-tut' : ''}${busy ? ' busy' : ''}${locked ? ' locked' : ''}${plotId === 'p_magmacore' ? ' core' : ''}`;
  // the button is a square box of the slot's width, its bottom 26% below the pad's middle. It sets no z-index of its
  // own: its picture sorts with the other buildings and the crew by depth (--zy), its nameplate above them all.
  const style = `left:${pct(x - w / 2, FLOOR.w)};top:${pct(y - w * 0.74, FLOOR.h)};width:${pct(w, FLOOR.w)};height:${pct(w, FLOOR.h)};--zy:${Math.round(y)};--ac:${ac}`;
  const label = `${name}${level ? `, level ${level}` : ''}${locked ? `, unlocks at Dome Tier ${pl.tier}` : ''}`;
  return { y, html: `<button class="${cls}" style="${style}" ${act} title="${esc(name)}${locked ? ` · unlocks at Dome Tier ${pl.tier}` : ''}" aria-label="${esc(label)}">${body}${plate}</button>` };
}

/** Bubbles bobbing over buildings (a Harvest Cache, finished work, an idle building): each a button above its plot. */
export function bubblesHtml(o: View3DOpts): string {
  return (o.bubbles ?? []).map((b, i) => {
    const slot = SLOTS[b.plot]; if (!slot) return '';
    const [x, y, w] = slot;
    return `<button class="pd-bub k-${b.kind}${b.full ? ' full' : ''}" data-act="${b.act}" data-v="${esc(b.v)}" style="left:${pct(x, FLOOR.w)};top:${pct(y - w * 0.92, FLOOR.h)};--zy:${Math.round(y) + 2000};--d:${(i * 0.37) % 1.6}s" aria-label="${esc(b.label)}" title="${esc(b.label)}"><span class="pb-ico">${b.icon}</span>${b.full ? '<i class="pb-full">FULL</i>' : ''}</button>`;
  }).join('');
}
/** The whole scene's markup: floor, light, plots back to front. */
export function paintedSceneHtml(s: GameState, o: View3DOpts, mini = false): string {
  const plots = PLOTS.map((p) => plotHtml(s, o, p.id, mini)).filter((p): p is { y: number; html: string } => !!p).sort((a, b) => a.y - b.y);
  const core = SLOTS.p_magmacore;
  const floor = sprite('dome/painted/floor.webp');
  // the full view gets the 2x painting on sharp screens; the small tier preview never needs it
  const set = mini ? '' : ` srcset="${floor} 1199w, ${sprite('dome/painted/floor@2x.webp')} 2398w" sizes="1199px"`;
  // Outside the dome: the painted surroundings, once delivered (SURROUND). Never a stretched, mirrored or blurred copy.
  const pc = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
  const around = mini || !SURROUND.margin ? '' : SURROUND.strips.map(([k, x, y, w, h]) =>
    `<img class="pd-surround" src="${sprite(`dome/painted/surround_${k}.webp`)}" alt="" draggable="false" decoding="async" style="left:${pc(x, FLOOR.w)};top:${pc(y, FLOOR.h)};width:${pc(w, FLOOR.w)};height:${pc(h, FLOOR.h)}">`).join('');
  // the light rays and the vignette cover the surroundings too, so no line marks where the old painting ends
  const m = mini ? 0 : SURROUND.margin;
  const box = (top: number, h: number) => m ? ` style="left:${pc(-m, FLOOR.w)};width:${pc(FLOOR.w + 2 * m, FLOOR.w)};top:${pc(top, FLOOR.h)};height:${pc(h, FLOOR.h)}"` : '';
  return `${around}<img class="pd-floor" src="${floor}"${set} alt="" draggable="false" decoding="async">
    <i class="pd-rays" aria-hidden="true"${box(-m, FLOOR.h * 0.34 + m)}></i>
    <i class="pd-core-glow" aria-hidden="true" style="left:${pct(core[0], FLOOR.w)};top:${pct(core[1] - core[2] * 0.42, FLOOR.h)}"></i>
    ${plots.map((p) => p.html).join('')}
    <i class="pd-vignette" aria-hidden="true"${m ? box(-m, FLOOR.h + 2 * m).replace('style="', 'style="inset:auto;') : ''}></i>`;
}

/** A still of the dome for the tier preview: the same scene, small and without nameplates. */
export function paintedMini(s: GameState, o: View3DOpts): string {
  return `<div class="pd-mini" style="aspect-ratio:${FLOOR.w}/${FLOOR.h}">${paintedSceneHtml(s, o, true)}</div>`;
}

/** Every plot that is open at this tier, for the crew's walks: where it is and whether a building stands on it. */
function lifePlots(s: GameState, o: View3DOpts): LifePlot[] {
  const out: LifePlot[] = [];
  for (const pl of PLOTS) {
    const slot = SLOTS[pl.id]; if (!slot) continue;
    const st = s.plots[pl.id] ?? { building: null, level: 0 };
    const b = (st.building ?? pl.fixed ?? null) as BuildingId | null;
    const built = !!b && (st.level ?? 0) > 0 && pl.tier <= o.tier.tier;
    // which painting stands there, so the walkers keep clear of its real base
    const art = built && PAINTED.has(b!) ? (paintedStage(b!, st.level ?? 0) > 1 ? `${b}-s${paintedStage(b!, st.level ?? 0)}` : b!) : undefined;
    out.push({ id: pl.id, x: slot[0], y: slot[1], w: slot[2], b, built, art });
  }
  return out;
}

/** Every standing painted building at this tier, for the effects layer: which picture, and where it is drawn. */
function fxPlots(s: GameState, o: View3DOpts): FxPlot[] {
  const out: FxPlot[] = [];
  for (const pl of PLOTS) {
    const slot = SLOTS[pl.id]; if (!slot || pl.tier > o.tier.tier) continue;
    const st = s.plots[pl.id] ?? { building: null, level: 0 };
    const b = (st.building ?? pl.fixed ?? null) as BuildingId | null;
    const level = st.level ?? 0;
    if (!b || level <= 0 || !PAINTED.has(b)) continue;
    const stage = paintedStage(b, level);
    out.push({ key: stage > 1 ? `${b}-s${stage}` : b, x: slot[0], y: slot[1], w: slot[2] / FIT.painted.fill, pad: stage > 1 ? STAGE_ART[b]![stage as 2 | 3]! : FIT.painted.pad });
  }
  return out;
}

// ------------------------------------------------------------------ the live view

/** The camera is kept for this visit only (session storage): every time the game is opened, the Dominion starts at
 *  the default view, close in on the Magma Core. */
const CAM_KEY = 'ad.city.painted2';
/** Default view: zoom as a multiple of the fitted zoom, centred on the Magma Core. */
const START = { k: 1.75, cx: 600, cy: 470 };
/**
 * Walls with a little give, and never an empty edge: the view rests EDGE screen px inside the painting's edges, and a
 * drag can stretch it only into that hidden strip, so the bounce shows the painting's own edge and never the empty
 * background. Where the painting just fills the screen (fully zoomed out) there is no strip, so no stretch.
 */
const EDGE = 26, STRETCH_GIVE = 0.5;
/**
 * The painted surroundings outside the dome (the art team's extension of the floor painting, assets/art/
 * dome_surround_source.png): `margin` painting pixels on every side. They were aligned to floor.webp by matching the two
 * paintings (517 matching points), colour-matched to its edge, and are kept as four strips around it (top, bottom,
 * left, right) so the part hidden under the floor is never loaded. The floor's outer 56 px fade into the strips, which
 * carry the same painting blending into the new art there: no line, no seam. Strips: [side, x, y, w, h] in painting px; the sides run 3 px under the top and bottom strips so no hairline
 * can open between them at any zoom.
 */
const SURROUND = { margin: 258, strips: [['left', -258, 53, 314, 1206], ['right', 1143, 53, 314, 1206], ['top', -258, -258, 1715, 314], ['bottom', -258, 1256, 1715, 314]] as [string, number, number, number, number][] } as const;
/** With the surroundings in place: how far (screen px) the camera may pan past the painting so the outer buildings can be
 *  brought clear of the button column, the top bar and the quest bar, chat and tab bar. Never past the surroundings. */
const OVERSCROLL = { side: 96, top: 60, bottom: 230 } as const;

class PaintedDominion {
  readonly host: HTMLDivElement;
  private stage: HTMLDivElement;
  /** The rebuilt part of the stage (floor, plots, light); the crew and fish layers sit beside it and persist. */
  private scene: HTMLDivElement;
  private life = new DomeLife();
  private fx = new PaintedFX();
  private html = '';
  /** Zoom (stage px per painting px) and the painting point at the middle of the view. */
  private z = 0; private cx = START.cx; private cy = START.cy;
  /** Where the finger would have put the view centre with no walls; the shown centre is this, stretched at the walls. */
  private raw: [number, number] | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: { x: number; y: number; moved: boolean; pinch: number; mid: [number, number] } | null = null;
  private anim: { from: [number, number, number]; to: [number, number, number]; t: number } | null = null;
  private bubbles: HTMLDivElement;
  private bubHtml = '';
  dragged = false;

  constructor() {
    this.host = document.createElement('div');
    this.host.className = 'pd-host';
    // Low-powered phones (few cores or little memory) get the lighter set of effects (.pd-host.lite in styles.css)
    if (liteDevice()) this.host.classList.add('lite');
    this.stage = document.createElement('div');
    this.stage.className = 'pd-stage';
    this.stage.style.width = `${FLOOR.w}px`; this.stage.style.height = `${FLOOR.h}px`;
    this.scene = document.createElement('div');
    this.scene.className = 'pd-scene';
    this.bubbles = document.createElement('div');
    this.bubbles.className = 'pd-scene pd-bubbles';
    // the sea goes first so the light rays fall over it; the crew sort among the buildings by depth
    this.stage.append(this.life.seaLayer, this.scene, this.life.crewLayer, this.fx.el, this.bubbles);
    this.host.appendChild(this.stage);
    try { const v = JSON.parse(sessionStorage.getItem(CAM_KEY) ?? 'null'); if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) [this.cx, this.cy, this.z] = v; } catch { /* no storage */ }
    this.bind();
    new ResizeObserver(() => this.apply()).observe(this.host);
  }

  update(s: GameState, o: View3DOpts) {
    const html = paintedSceneHtml(s, o);
    if (html !== this.html) { this.html = html; this.scene.innerHTML = html; }
    // Bubbles have a layer of their own: popping one never redraws the buildings under it.
    const bub = bubblesHtml(o);
    if (bub !== this.bubHtml) { this.bubHtml = bub; this.bubbles.innerHTML = bub; }
    this.life.update(lifePlots(s, o), crewMix(s));
    this.fx.update(fxPlots(s, o));
  }

  attach(city: HTMLElement) {
    if (this.host.parentElement !== city) city.prepend(this.host);
    this.apply();
    this.life.attach(this.host);
    this.fx.attach(this.host);
  }

  // ---------------------------------------------------------------- camera

  /** Smallest zoom: the painting just covers the view. */
  /** Point the camera (painting coordinates; zoom as a multiple of the fitted zoom). For capture tooling. */
  look(cx: number, cy: number, k: number) { this.anim = null; this.z = this.minZ() * k; this.cx = cx; this.cy = cy; this.apply(); }
  private minZ() { const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1; return Math.max(w / FLOOR.w, h / FLOOR.h); }
  private maxZ() { return Math.max(this.minZ() * 3.2, 1.4); }
  private clamp() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    if (!this.z) this.z = this.minZ() * START.k;
    this.z = Math.min(this.maxZ(), Math.max(this.minZ(), this.z));
    if (this.raw) return;   // a drag is stretching the view at a wall; it settles back when the finger lifts
    const [x, y] = this.bounded(this.cx, this.cy);
    this.cx = x; this.cy = y;
  }
  /** The hidden strip along each axis, in painting px: EDGE screen px, or less where the painting has little to spare. */
  private inset(): [number, number] {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    const spareX = FLOOR.w - w / this.z, spareY = FLOOR.h - h / this.z;
    return [Math.max(0, Math.min(EDGE / this.z, spareX / 4)), Math.max(0, Math.min(EDGE / this.z, spareY / 4))];
  }
  /**
   * The nearest resting view centre, worked out from the view's size and the zoom every time. The view never shows past
   * the painted world: the painting itself (minus its rough outer strip) and, once delivered, the surroundings around it,
   * which let the outer buildings come clear of the side buttons and the bottom bars (OVERSCROLL, capped by its margin).
   */
  private bounded(cx: number, cy: number): [number, number] {
    const w = this.host.clientWidth, h = this.host.clientHeight, z = this.z;
    const hw = w / 2 / z, hh = h / 2 / z, [ix, iy] = this.inset(), m = SURROUND.margin;
    const o = { l: Math.min(m, OVERSCROLL.side / z), r: Math.min(m, (OVERSCROLL.side + 40) / z), t: Math.min(m, OVERSCROLL.top / z), b: Math.min(m, OVERSCROLL.bottom / z) };
    return [Math.min(FLOOR.w - hw - ix + o.r, Math.max(hw + ix - o.l, cx)), Math.min(FLOOR.h - hh - iy + o.b, Math.max(hh + iy - o.t, cy))];
  }
  /** Past a wall the view follows the finger less and less, and never further than the hidden strip. */
  private stretched(raw: [number, number]): [number, number] {
    const b = this.bounded(raw[0], raw[1]), [ix, iy] = this.inset();
    const give = (d: number, max: number) => max <= 0 ? 0 : Math.sign(d) * max * (1 - 1 / (1 + (Math.abs(d) * STRETCH_GIVE) / max));
    return [b[0] + give(raw[0] - b[0], ix), b[1] + give(raw[1] - b[1], iy)];
  }
  /** After a stretched drag, ease the view back inside the walls. */
  private settle() {
    this.raw = null;
    const to = this.bounded(this.cx, this.cy);
    if (Math.abs(to[0] - this.cx) < 0.5 && Math.abs(to[1] - this.cy) < 0.5) { this.apply(); this.save(); return; }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { [this.cx, this.cy] = to; this.apply(); this.save(); return; }
    this.anim = { from: [this.cx, this.cy, this.z], to: [to[0], to[1], this.z], t: performance.now() };
    const step = (now: number) => {
      const a = this.anim; if (!a) return;
      const k = Math.min(1, (now - a.t) / 280), e = 1 - (1 - k) ** 3;
      this.cx = a.from[0] + (a.to[0] - a.from[0]) * e; this.cy = a.from[1] + (a.to[1] - a.from[1]) * e;
      this.apply();
      if (k < 1) requestAnimationFrame(step); else { this.anim = null; this.save(); }
    };
    requestAnimationFrame(step);
  }
  private apply() {
    this.clamp();
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    const tx = w / 2 - this.cx * this.z, ty = h / 2 - this.cy * this.z;
    this.stage.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${this.z.toFixed(4)})`;
    this.stage.style.setProperty('--z', this.z.toFixed(4));
    // far out, nameplates drop their names (icon and level stay)
    this.host.classList.toggle('far', this.z < this.minZ() * 1.05);
  }
  private save() { try { sessionStorage.setItem(CAM_KEY, JSON.stringify([+this.cx.toFixed(1), +this.cy.toFixed(1), +this.z.toFixed(4)])); } catch { /* no storage */ } }

  /** Painting point under a view point. */
  private toFloor(px: number, py: number): [number, number] {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    return [this.cx + (px - w / 2) / this.z, this.cy + (py - h / 2) / this.z];
  }
  private zoomAt(z: number, px: number, py: number) {
    const before = this.toFloor(px, py);
    this.z = z; this.clamp();
    const after = this.toFloor(px, py);
    this.cx += before[0] - after[0]; this.cy += before[1] - after[1];
    this.apply();
  }

  /** Bring a plot into view (above a sheet `cover` px tall over the bottom), zooming in a little if far out. */
  focusPlot(id: string, smooth: boolean, cover = 0) {
    const slot = SLOTS[id]; if (!slot) return;
    this.clamp();
    const z = Math.max(this.z, this.minZ() * 1.35);
    const y = slot[1] - slot[2] * 0.3 + (cover / 2) / z;
    const to: [number, number, number] = [slot[0], y, z];
    if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) { [this.cx, this.cy, this.z] = to; this.apply(); this.save(); return; }
    this.anim = { from: [this.cx, this.cy, this.z], to, t: performance.now() };
    const step = (now: number) => {
      const a = this.anim; if (!a) return;
      const k = Math.min(1, (now - a.t) / 450), e = 1 - (1 - k) ** 3;
      this.cx = a.from[0] + (a.to[0] - a.from[0]) * e; this.cy = a.from[1] + (a.to[1] - a.from[1]) * e; this.z = a.from[2] + (a.to[2] - a.from[2]) * e;
      this.apply();
      if (k < 1) requestAnimationFrame(step); else { this.anim = null; this.save(); }
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- input

  private bind() {
    const el = this.host;
    const local = (e: PointerEvent | WheelEvent | MouseEvent) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as [number, number]; };
    el.addEventListener('pointerdown', (e) => {
      // a mouse drag pans; it must not start a text selection or drag the picture
      if (e.pointerType === 'mouse') e.preventDefault();
      const [x, y] = local(e);
      // The first finger of a new touch (or any mouse press) starts afresh. A finger whose lift was never seen (it
      // lifted on a button the view had just redrawn, or under a panel that opened) would otherwise still count, and
      // the next one-finger drag would be read as a pinch and zoom instead of pan.
      if (e.isPrimary) { this.pointers.clear(); this.gesture = null; this.raw = null; }
      this.pointers.set(e.pointerId, { x, y });
      this.anim = null;
      if (this.pointers.size === 1) { this.gesture = { x, y, moved: false, pinch: 0, mid: [x, y] }; this.dragged = false; }
      else if (this.pointers.size === 2 && this.gesture) {
        const [a, b] = [...this.pointers.values()];
        this.gesture.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.gesture.mid = [(a.x + b.x) / 2, (a.y + b.y) / 2]; this.gesture.moved = true;
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId); if (!p || !this.gesture) return;
      const [x, y] = local(e);
      if (this.pointers.size === 1) {
        if (!this.gesture.moved && Math.hypot(x - this.gesture.x, y - this.gesture.y) < 7) return;
        if (!this.gesture.moved) { try { el.setPointerCapture(e.pointerId); } catch { /* not capturable */ } }
        this.gesture.moved = true; this.dragged = true; el.classList.add('dragging');
        const raw = this.raw ?? [this.cx, this.cy];
        raw[0] -= (x - p.x) / this.z; raw[1] -= (y - p.y) / this.z;
        this.raw = raw; [this.cx, this.cy] = this.stretched(raw);
        this.apply();
      } else if (this.pointers.size === 2) {
        this.raw = null;
        const g = this.gesture, before = g.mid;
        p.x = x; p.y = y;
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mid: [number, number] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
        if (g.pinch > 0 && d > 0) this.zoomAt(this.z * (d / g.pinch), mid[0], mid[1]);
        this.cx -= (mid[0] - before[0]) / this.z; this.cy -= (mid[1] - before[1]) / this.z; this.apply();
        g.pinch = d; g.mid = mid; this.dragged = true; el.classList.add('dragging');
        return;
      }
      p.x = x; p.y = y;
    });
    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) {
        el.classList.remove('dragging');
        if (this.raw) this.settle();
        else if (this.gesture?.moved) this.save();
        this.gesture = null;
        if (this.dragged) setTimeout(() => { this.dragged = false; }, 60);
      } else if (this.pointers.size === 1 && this.gesture) { const [q] = [...this.pointers.values()]; this.gesture.pinch = 0; this.gesture.mid = [q.x, q.y]; this.raw = null; }
    };
    // Lifts are heard on the whole window: a finger can lift over a panel, or on a plot button that was replaced
    // while it was down, and neither of those reaches the view.
    for (const type of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(type, (e) => { if (this.pointers.has(e.pointerId)) end(e); }, true);
    }
    el.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      const [x, y] = local(e);
      this.anim = null;
      this.zoomAt(this.z * Math.exp(-e.deltaY * 0.0015), x, y);
      this.save();
    }, { passive: false });
    // a click that ends a drag must not reach a plot
    el.addEventListener('click', (e) => { if (this.dragged) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
}

let inst: PaintedDominion | null = null;

/** Mount (or re-attach) the painted Dominion into `.city` and bring it up to date. */
export function mountPainted(city: HTMLElement, s: GameState, o: View3DOpts): boolean {
  if (!inst) inst = new PaintedDominion();
  inst.update(s, o);
  inst.attach(city);
  return true;
}
export function focusPainted(plotId: string, smooth: boolean, cover = 0) { inst?.focusPlot(plotId, smooth, cover); }
/** True just after the player dragged the city (so the tap that ended it is ignored). */
export const paintedDragged = () => !!inst?.dragged;
/** For capture tooling (trailers, QA): move the painted camera. */
export const paintedLook = (cx: number, cy: number, k: number) => inst?.look(cx, cy, k);
