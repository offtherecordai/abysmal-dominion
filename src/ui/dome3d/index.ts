import { BUILDINGS, type BuildingId } from '../../data/buildings';
import { gfxMode } from '../../utils/gfx';
import { PLOTS, domePalette, type DomeTierDef } from '../../data/dome';
import type { GameState } from '../../core/state';
import { esc, sprite } from '../html';
import { ACCENT, roleIcon } from '../dome';
import { buildingModel, plotMarker, LOT_TOP } from './buildings';
import { upload, uploadInstanced, type Mesh } from './gl';
import { DECK_R, PLOT_LOT } from './layout';
import { clamp, hex, type V3 } from './math';
import { QUALITY, Renderer, type Env, type Obj, type Quality, type SpriteObj } from './renderer';
import * as W from './world';

/**
 * The Dominion as a real-time 3D scene (WebGL2). One canvas lives for the whole visit in a host element that the app
 * moves into each freshly rendered `.city` (the app re-renders its markup from strings, so the canvas and its GL
 * context must survive outside that markup). Each plot is drawn as its own model on its own lot; a nameplate button
 * per plot (data-act="selplot", the same action the old painted view used) floats over it, and a tap on a model
 * presses that plot's nameplate, so the game's own click handling runs unchanged.
 *
 * Controls: one finger or the mouse pans, two fingers or the wheel zoom about the point under them, a tap selects.
 */

export interface View3DOpts {
  tier: DomeTierDef;
  skin: string;
  selectedPlot?: string | null;
  tutTarget?: string;
  queueTargets?: Set<string>;
  upgradable?: Set<string>;
  /** Plots with something to start or claim (idle research, training or repairs): a red ! on the nameplate. */
  alerts?: Set<string>;
  /** Bubbles bobbing over buildings: a Harvest Cache, finished work, an idle building (ui/loopsui.ts). */
  bubbles?: { plot: string; kind: string; icon: string; act: string; v: string; label: string; full?: boolean }[];
}

interface PlotView { key: string; obj: Obj | null; sprite: SpriteObj | null; plate: HTMLButtonElement; top: number; label: string; scale: number }

/**
 * Painted buildings (public/sprites/buildings/painted/, keyed from assets/painted/ by tools: see README): drawn as
 * pictures standing on their lots in place of the code-built model. `w` is the picture's width as a share of the lot.
 * Buildings without a painting keep their 3D model.
 */
export const PAINTED: Partial<Record<BuildingId, { w: number }>> = {
  magmacore: { w: 0.95 }, exchanger: { w: 1.08 }, dome: { w: 1.08 }, barracks: { w: 1.12 }, quarry: { w: 1.12 }, ventrig: { w: 1.1 },
};
export const paintedUrl = (b: BuildingId) => sprite(`buildings/painted/${b}.webp`);

const PREFS_KEY = 'ad.city3d.cam1';
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function pickQuality(): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const small = Math.min(screen.width, screen.height) < 500, mem = nav.deviceMemory ?? 4, cores = navigator.hardwareConcurrency ?? 4;
  let q = small ? 1 : 2;
  if (mem <= 2 || cores <= 4) q = Math.min(q, 1);
  if (mem <= 1) q = 0;
  try { const v = localStorage.getItem('ad.city3d.q'); if (v != null && /^[012]$/.test(v)) q = Math.min(q, Number(v)); } catch { /* no storage */ }
  if (gfxMode() !== 'high') q = Math.min(q, 1); // Settings → Graphics: Balanced
  return QUALITY[q];
}

const ENV: Env = {
  sunDir: [0.32, 0.86, -0.4], sunCol: [0.64, 0.8, 0.88], sky: [0.08, 0.17, 0.24], gnd: [0.025, 0.04, 0.06],
  fog: [0.015, 0.075, 0.13], fogD: 0.0026, strip: [0.35, 0.92, 1],
  waterTop: [0.12, 0.55, 0.72], waterMid: [0.02, 0.17, 0.3], waterDeep: [0.004, 0.025, 0.06],
  exposure: 1.1, lmStrength: 1.5, glassAlpha: 0.12,
};
// normalise the sun direction
{ const d = ENV.sunDir, l = Math.hypot(...d); ENV.sunDir = [d[0] / l, d[1] / l, d[2] / l]; }

class Dominion3D {
  readonly host: HTMLDivElement;
  readonly canvas: HTMLCanvasElement;
  private plates: HTMLDivElement;
  private r: Renderer;
  private plots = new Map<string, PlotView>();
  private envKey = '';
  private lightKey = '';
  private lamps: [number, number, number][] = [];
  private active = false;
  private raf = 0;
  private t0 = performance.now();
  private tPaused = 0;
  private frames: number[] = [];
  private selected: string | null = null;
  private vel: [number, number] = [0, 0];
  private anim: { tx: number; tz: number; dist: number; t: number; from: [number, number, number] } | null = null;
  /** True for a moment after a drag, so the click that ends it is not taken as a tap on a nameplate. */
  dragged = false;

  constructor() {
    this.host = document.createElement('div');
    this.host.className = 'd3-host';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'd3-canvas';
    this.plates = document.createElement('div');
    this.plates.className = 'd3-plates';
    this.host.append(this.canvas, this.plates);
    this.r = new Renderer(this.canvas, pickQuality(), { ...ENV });
    this.buildStatic();
    this.restoreCam();
    this.bindControls();
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); else if (this.active) this.start(); });
  }

  // ------------------------------------------------------------ scene

  private buildStatic() {
    const r = this.r, gl = r.gl;
    const deck = W.buildDeck();
    this.lamps = deck.lamps;
    const ident = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const obj = (id: string, m: Mesh, shadow: boolean, glass: Mesh | null = null): Obj => ({
      id, mesh: m, glass, model: ident, center: [(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2, (m.min[2] + m.max[2]) / 2],
      radius: Math.hypot(m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]) / 2, hi: [0, 0, 0, 0], shadow, visible: true,
    });
    r.objs.push(obj('seabed', upload(gl, W.buildSeabed()), false));
    r.objs.push(obj('deck', upload(gl, deck.deck), false));
    deck.props.forEach((m, i) => r.objs.push(obj(`props${i}`, upload(gl, m), r.q.level >= 2, i === 0 && deck.glass.count ? upload(gl, deck.glass) : null)));
    const sw = W.swimmers();
    r.swim = [
      uploadInstanced(gl, W.fishMesh('fish'), sw.fish), uploadInstanced(gl, W.fishMesh('shark'), sw.shark),
      uploadInstanced(gl, W.fishMesh('whale'), sw.whale), uploadInstanced(gl, W.fishMesh('manta'), sw.manta), uploadInstanced(gl, W.fishMesh('turtle'), sw.turtle),
    ];
    r.walkers = uploadInstanced(gl, W.citizenMesh(), W.walkerInstances(56));
    r.setParticles(W.particleData());
  }

  /** The dome's frame and glass, in the tier's architecture and the tier's or skin's colours. */
  private setDome(tier: DomeTierDef, skin: string) {
    const pal = domePalette(tier, skin);
    const key = `${tier.tier}|${skin}|${pal.frame}|${pal.glass}|${pal.light}`;
    if (key === this.envKey) return;
    this.envKey = key;
    const r = this.r, gl = r.gl;
    for (const o of r.objs.filter((o) => o.id === 'domeframe')) r.dropObj(o);
    for (const o of r.shells) r.dropObj(o);
    r.objs = r.objs.filter((o) => o.id !== 'domeframe'); r.shells = [];
    const look: W.DomeLook = { frame: hex(pal.frame), frameHi: hex(pal.frameHi), glass: hex(pal.glass), light: hex(pal.light), tier: tier.tier };
    const ident = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const fm = upload(gl, W.buildDomeFrame(look)), gm = upload(gl, W.buildDomeGlass(look));
    r.objs.push({ id: 'domeframe', mesh: fm, model: ident, center: [0, 30, 0], radius: 140, hi: [0, 0, 0, 0], shadow: false, visible: true, cut: true });
    r.shells.push({ id: 'domeglass', mesh: gm, model: ident, center: [0, 40, 0], radius: 140, hi: [0, 0, 0, 0], shadow: false, visible: true, cut: true });
    r.env.strip = hex(pal.light);
    r.env.glassAlpha = 0.06 + pal.glassOpacity * 0.5;
  }

  /** Bring every plot's model and nameplate in line with the game state. */
  private live: { s: GameState; o: View3DOpts } | null = null;

  update(s: GameState, o: View3DOpts, snapshot = false) {
    if (!snapshot) this.live = { s, o };
    this.setDome(o.tier, o.skin);
    const gl = this.r.gl;
    const seen = new Set<string>();
    for (const pl of PLOTS) {
      const lot = PLOT_LOT[pl.id]; if (!lot) continue;
      seen.add(pl.id);
      const st = s.plots[pl.id] ?? { building: null, level: 0 };
      const locked = pl.tier > o.tier.tier;
      const b = (st.building ?? pl.fixed ?? null) as BuildingId | null;
      const level = st.level ?? 0;
      const band = level <= 0 ? 0 : level < 5 ? 1 : level < 10 ? 2 : level < 20 ? 3 : 4;
      const busy = !!o.queueTargets?.has(pl.id);
      const show = b && !locked;
      const key = locked ? 'locked' : show ? `${b}:${band}:${level <= 0 && busy ? 'b' : ''}` : 'open';
      let pv = this.plots.get(pl.id);
      if (!pv) {
        const plate = document.createElement('button');
        plate.className = 'd3-plate';
        plate.dataset.plot = pl.id;
        this.plates.appendChild(plate);
        pv = { key: '', obj: null, sprite: null, plate, top: 4, label: '', scale: 1 };
        this.plots.set(pl.id, pv);
      }
      const paint = show && PAINTED[b!] ? this.painted(b!) : null;
      const fullKey = paint ? `${key}:p` : key;
      if (pv.key !== fullKey) {
        if (pv.obj) { this.r.dropObj(pv.obj); this.r.objs = this.r.objs.filter((x) => x !== pv!.obj); pv.obj = null; }
        if (pv.sprite) { this.r.sprites = this.r.sprites.filter((x) => x !== pv!.sprite); pv.sprite = null; }
      }
      if (paint && pv.key !== fullKey) {
        const w = lot.size * PAINTED[b!]!.w, aspect = paint.h / paint.w;
        // the lot's centre sits about a quarter of the picture's width above its bottom edge (the middle of the pad)
        const sp: SpriteObj = { id: pl.id, tex: paint.tex, at: [lot.x, pl.id === 'p_magmacore' ? 0 : LOT_TOP, lot.z], w, aspect, pivot: Math.min(0.45, (0.23 * paint.w) / paint.h), front: lot.size / 2, hi: [0, 0, 0, 0], visible: true };
        this.r.sprites.push(sp);
        pv.sprite = sp; pv.key = fullKey; pv.top = 0;
      }
      if (pv.key !== fullKey) {
        let solid: Mesh, glass: Mesh | null = null, sc = 1;
        if (show) {
          const md = buildingModel(b!, level, lot.size, ACCENT[b!] ?? '#7dd3fc', hashId(pl.id), busy);
          solid = upload(gl, md.solid); glass = md.glass ? upload(gl, md.glass) : null;
          // grow the model to fill its lot (the kit models to a 2-unit margin)
          const ext = Math.max(solid.max[0] - solid.min[0], solid.max[2] - solid.min[2], 1);
          if (pl.id !== 'p_magmacore') sc = clamp((lot.size - 0.5) / ext, 0.85, 1.12);
        } else solid = upload(gl, plotMarker(lot.size, locked));
        const model = new Float32Array([sc, 0, 0, 0, 0, sc, 0, 0, 0, 0, sc, 0, lot.x, pl.id === 'p_magmacore' ? 0 : LOT_TOP, lot.z, 1]);
        const obj: Obj = {
          id: pl.id, mesh: solid, glass, model,
          center: [lot.x, (solid.max[1] + solid.min[1]) / 2 * sc, lot.z], radius: Math.max(lot.size * 0.75, (solid.max[1] - solid.min[1]) * 0.6 * sc), hi: [0, 0, 0, 0], shadow: !!show, visible: true,
        };
        this.r.objs.push(obj);
        pv.obj = obj; pv.key = key; pv.top = Math.max(solid.max[1] * sc, 1.5) + (pl.id === 'p_magmacore' ? 0 : LOT_TOP); pv.scale = sc;
      }
      // nameplate
      const name = b ? BUILDINGS[b].name : 'Open plot';
      const ac = b ? ACCENT[b] : '#7dd3fc';
      const up = o.upgradable?.has(pl.id);
      let inner: string;
      if (locked) inner = `<span class="dnp lock"><i>🔒</i><b>T${pl.tier}</b></span>`;
      else if (b) inner = `<span class="dnp${busy ? ' busy' : up ? ' up' : level ? '' : ' build'}">${roleIcon(b, 'dnp-ic')}<b>${esc(BUILDINGS[b].short)}</b><em>${level ? `Lv ${level}` : 'Build'}</em>${busy ? '<u aria-label="upgrading">⏱</u>' : up ? '<u aria-label="can upgrade">▲</u>' : ''}</span>`;
      else inner = `<span class="dnp open">${roleIcon('open', 'dnp-ic')}<b>Build</b></span>`;
      const tut = o.tutTarget === `build-${pl.id}`;
      const label = `${inner}|${locked}|${tut}|${ac}`;
      if (pv.label !== label) {
        pv.label = label;
        pv.plate.innerHTML = inner;
        pv.plate.style.setProperty('--ac', ac);
        pv.plate.classList.toggle('locked', locked);
        pv.plate.classList.toggle('tut-target', tut);
        if (locked) { pv.plate.dataset.act = 'lockedplot'; pv.plate.dataset.v = String(pl.tier); }
        else { pv.plate.dataset.act = 'selplot'; pv.plate.dataset.v = pl.id; }
        pv.plate.title = `${name}${locked ? ` · unlocks at Dome Tier ${pl.tier}` : ''}`;
        pv.plate.setAttribute('aria-label', `${name}${level ? `, level ${level}` : ''}${locked ? `, unlocks at Dome Tier ${pl.tier}` : ''}`);
      }
      pv.plate.classList.toggle('sel', o.selectedPlot === pl.id);
      const sel = o.selectedPlot === pl.id, c = hex(ac);
      const hiv: [number, number, number, number] = sel ? [c[0], c[1], c[2], 0.35] : [0, 0, 0, 0];
      if (pv.obj) pv.obj.hi = hiv;
      if (pv.sprite) pv.sprite.hi = hiv;
    }
    for (const [id, pv] of this.plots) if (!seen.has(id)) { pv.plate.remove(); if (pv.obj) this.r.dropObj(pv.obj); if (pv.sprite) this.r.sprites = this.r.sprites.filter((x) => x !== pv.sprite); this.plots.delete(id); }
    this.selected = o.selectedPlot ?? null;
    const sl = this.selected ? PLOT_LOT[this.selected] : null;
    this.r.ring = sl ? [sl.x, sl.z, sl.size * 0.5 + 0.6, 1] : [0, 0, 0, 0];
    const busyPlot = [...(o.queueTargets ?? [])].find((id) => PLOT_LOT[id]);
    const bl = busyPlot ? PLOT_LOT[busyPlot] : null;
    this.r.ring2 = bl ? [bl.x, bl.z, bl.size * 0.5 + 1.4, 1] : [0, 0, 0, 0];
    this.bakeLight(s, o);
  }

  /** Light map: lamps, road strips, the crystal, and every built building's window spill and footprint shadow. */
  private bakeLight(s: GameState, o: View3DOpts) {
    const keyParts: string[] = [o.tier.tier + o.skin];
    for (const [id, pv] of this.plots) keyParts.push(id + pv.key.replace(/:p$/, ''));
    const key = keyParts.join(',');
    if (key === this.lightKey) return;
    this.lightKey = key;
    const lights: W.Light[] = [...W.lampLights(this.lamps), ...W.stripLights()];
    const occ: W.Occluder[] = [];
    const core = s.plots.p_magmacore?.level ?? 1;
    lights.push({ x: 0, z: 0, r: 16 + Math.min(30, core) * 0.4, c: [0.25, 0.7, 1], i: 1.6 }, { x: 0, z: 0, r: 7, c: [0.5, 0.85, 1], i: 1.2 });
    occ.push({ x: 0, z: 0, r: 10.5, k: 0.5 });
    for (const [id, pv] of this.plots) {
      const lot = PLOT_LOT[id]; if (!lot || id === 'p_magmacore') continue;
      if (pv.key === 'locked' || pv.key === 'open') { lights.push({ x: lot.x, z: lot.z, r: lot.size * 0.3, c: pv.key === 'open' ? [0.2, 0.7, 1] : [0.2, 0.3, 0.45], i: pv.key === 'open' ? 0.35 : 0.1 }); continue; }
      const b = pv.key.split(':')[0] as BuildingId, ac = hex(ACCENT[b] ?? '#7dd3fc');
      lights.push({ x: lot.x, z: lot.z + lot.size * 0.42, r: lot.size * 0.4, c: [1, 0.62, 0.3], i: 0.38 }, { x: lot.x, z: lot.z, r: lot.size * 0.6, c: ac, i: 0.14 });
      occ.push({ x: lot.x, z: lot.z, r: lot.size * 0.36, k: 0.45 });
    }
    const n = 512, size = (DECK_R + 18) * 2, x0 = -size / 2;
    this.r.setLightMap(W.bakeLightMap(n, x0, size, lights, occ), n, x0, x0, size);
  }

  // ------------------------------------------------------------ painted buildings

  private paints = new Map<BuildingId, { tex: WebGLTexture; w: number; h: number } | 'loading' | 'failed'>();

  /** The painted picture of a building, loading it the first time (null until it has arrived). */
  private painted(b: BuildingId): { tex: WebGLTexture; w: number; h: number } | null {
    const hit = this.paints.get(b);
    if (hit && typeof hit === 'object') return hit;
    if (hit) return null;
    this.paints.set(b, 'loading');
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const gl = this.r.gl, tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.paints.set(b, { tex, w: img.naturalWidth, h: img.naturalHeight });
      if (this.live) this.update(this.live.s, this.live.o);
    };
    img.onerror = () => { this.paints.set(b, 'failed'); };
    img.src = paintedUrl(b);
    return null;
  }

  /** Screen rectangle of a painted building [left, top, right, bottom] in CSS px, or null when off screen. */
  private spriteRect(sp: SpriteObj): [number, number, number, number] | null {
    const v = this.r.cam.view(), right: V3 = [v[0], v[4], v[8]], up: V3 = [v[1], v[5], v[9]], h = sp.w * sp.aspect;
    const at = (u: number, vv: number): V3 => [sp.at[0] + right[0] * u * sp.w + up[0] * vv * h, sp.at[1] + right[1] * u * sp.w + up[1] * vv * h, sp.at[2] + right[2] * u * sp.w + up[2] * vv * h];
    const a = this.r.toScreen(at(-0.5, -sp.pivot)), b = this.r.toScreen(at(0.5, 1 - sp.pivot));
    return a && b ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] : null;
  }

  // ------------------------------------------------------------ attach / loop

  /** Put the canvas into a freshly rendered city element. */
  attach(city: HTMLElement) {
    if (this.host.parentElement !== city) city.prepend(this.host);
    this.setActive(true);
  }
  setActive(on: boolean) {
    this.active = on;
    if (on) this.start(); else this.stop();
  }
  private start() { if (!this.raf && !document.hidden) this.raf = requestAnimationFrame(this.frame); }
  private stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }

  private frame = (now: number) => {
    this.raf = 0;
    if (!this.active || !this.host.isConnected) return;
    const cw = this.host.clientWidth, ch = this.host.clientHeight;
    if (cw > 0 && ch > 0) {
      this.r.resize(cw, ch);
      this.fitCamera(cw, ch);
      this.stepCamera(now);
      const t = reduced() ? this.tPaused : (now - this.t0) / 1000;
      this.r.render(t);
      this.placePlates();
      this.measure(now);
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Frame-time watch: step quality down when the device struggles, up when it has room. */
  private measure(now: number) {
    this.frames.push(now);
    if (this.frames.length < 90) return;
    const dt = (this.frames[this.frames.length - 1] - this.frames[0]) / (this.frames.length - 1);
    this.frames = [];
    const lv = this.r.q.level;
    if (dt > 26 && lv > 0) this.setQ(lv - 1);
    else if (dt < 12 && lv < 2 && !this.downgraded) this.setQ(lv + 1);
  }
  private downgraded = false;
  private setQ(level: number) {
    if (level < this.r.q.level) this.downgraded = true;
    this.r.setQuality(QUALITY[level]);
    try { localStorage.setItem('ad.city3d.q', String(level)); } catch { /* no storage */ }
  }

  // ------------------------------------------------------------ nameplates and picking

  private placePlates() {
    const cam = this.r.cam, z = cam.dist, k = (z - cam.minDist) / (cam.maxDist - cam.minDist), far = k > 0.12, vfar = k > 0.42;
    this.plates.classList.toggle('far', far); this.plates.classList.toggle('vfar', vfar);
    const scale = clamp(1.05 - k * 0.5, 0.6, 1.05);
    for (const [id, pv] of this.plots) {
      const lot = PLOT_LOT[id];
      let p = this.r.toScreen([lot.x, pv.top + 0.6, lot.z]);
      if (pv.sprite) { const rc = this.spriteRect(pv.sprite); p = rc ? [(rc[0] + rc[2]) / 2, rc[1] + (rc[3] - rc[1]) * 0.12] : null; }
      if (!p || p[0] < -80 || p[1] < -40 || p[0] > this.host.clientWidth + 80 || p[1] > this.host.clientHeight + 40) { pv.plate.style.visibility = 'hidden'; continue; }
      pv.plate.style.visibility = '';
      pv.plate.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      pv.plate.style.zIndex = String(Math.round(1000 + lot.z));
    }
  }

  /** The plot under a screen point: the nearest model whose box the ray passes through, else the lot it lands on. */
  pick(px: number, py: number): string | null {
    const { o, d } = this.r.ray(px, py);
    let best: string | null = null, bt = Infinity;
    // painted buildings: the nearest whose picture is under the point (its opaque middle, not the transparent corners)
    let near = Infinity;
    for (const [id, pv] of this.plots) {
      if (!pv.sprite) continue;
      const rc = this.spriteRect(pv.sprite); if (!rc) continue;
      const iw = (rc[2] - rc[0]) * 0.12, ih = (rc[3] - rc[1]) * 0.08;
      if (px < rc[0] + iw || px > rc[2] - iw || py < rc[1] + ih || py > rc[3] - ih) continue;
      const e = this.r.cam.eye(), d = (pv.sprite.at[0] - e[0]) ** 2 + (pv.sprite.at[2] - e[2]) ** 2;
      if (d < near) { near = d; best = id; }
    }
    if (best) return best;
    for (const [id, pv] of this.plots) {
      if (!pv.obj) continue;
      const m = pv.obj.mesh, lot = PLOT_LOT[id], y0 = id === 'p_magmacore' ? 0 : LOT_TOP, k = pv.scale;
      const lo: V3 = [lot.x + m.min[0] * k, y0 + m.min[1] * k, lot.z + m.min[2] * k], hi: V3 = [lot.x + m.max[0] * k, y0 + Math.max(m.max[1] * k, 1.5), lot.z + m.max[2] * k];
      let t0 = 0, t1 = Infinity, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        if (Math.abs(d[k]) < 1e-8) { if (o[k] < lo[k] || o[k] > hi[k]) ok = false; continue; }
        let a = (lo[k] - o[k]) / d[k], b = (hi[k] - o[k]) / d[k]; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false;
      }
      if (ok && t0 < bt) { bt = t0; best = id; }
    }
    if (best) return best;
    if (d[1] >= 0) return null;
    const t = -o[1] / d[1], gx = o[0] + d[0] * t, gz = o[2] + d[2] * t;
    for (const [id] of this.plots) { const l = PLOT_LOT[id]; if (Math.abs(gx - l.x) < l.size / 2 && Math.abs(gz - l.z) < l.size / 2) return id; }
    return null;
  }

  // ------------------------------------------------------------ camera

  private fitCamera(w: number, h: number) {
    const cam = this.r.cam, aspect = w / h;
    // keep a sensible horizontal field on tall phone screens: the vertical field widens instead
    cam.fov = Math.max(30 * Math.PI / 180, 2 * Math.atan(Math.tan(13 * Math.PI / 180) / aspect));
    const hf = 2 * Math.atan(Math.tan(cam.fov / 2) * aspect);
    const distFor = (width: number) => width / 2 / Math.tan(hf / 2);
    cam.minDist = distFor(24); cam.maxDist = distFor(aspect < 1 ? 240 : 300);
    cam.dist = clamp(cam.dist, cam.minDist, cam.maxDist);
    if (!this.camInit) { this.camInit = true; if (!this.hadPrefs) cam.dist = distFor(62); }
  }
  private camInit = false;
  private hadPrefs = false;

  private clampTarget() {
    const cam = this.r.cam, lim = DECK_R - 6, d = Math.hypot(cam.tx, cam.tz);
    if (d > lim) { cam.tx *= lim / d; cam.tz *= lim / d; }
  }

  private stepCamera(now: number) {
    const cam = this.r.cam;
    if (this.anim) {
      const a = this.anim, k = clamp((now - a.t) / 650, 0, 1), e = 1 - Math.pow(1 - k, 3);
      cam.tx = a.from[0] + (a.tx - a.from[0]) * e; cam.tz = a.from[1] + (a.tz - a.from[1]) * e; cam.dist = a.from[2] + (a.dist - a.from[2]) * e;
      if (k >= 1) { this.anim = null; this.saveCam(); }
    } else if (!this.pointers.size && (Math.abs(this.vel[0]) > 0.001 || Math.abs(this.vel[1]) > 0.001)) {
      cam.tx += this.vel[0]; cam.tz += this.vel[1];
      this.vel[0] *= 0.9; this.vel[1] *= 0.9;
      this.clampTarget();
      if (Math.abs(this.vel[0]) + Math.abs(this.vel[1]) < 0.002) { this.vel = [0, 0]; this.saveCam(); }
    }
  }

  /** Pan (and zoom in a little) so a plot sits in the view; with a sheet of `cover` px over the bottom, above it. */
  focusPlot(id: string, smooth: boolean, cover = 0) {
    const lot = PLOT_LOT[id]; if (!lot) return;
    const cam = this.r.cam, h = this.host.clientHeight || 1;
    const dist = clamp(cam.dist, cam.minDist, cam.minDist + (cam.maxDist - cam.minDist) * 0.3);
    // shift the target down the screen by half the covered height, in world units at that zoom
    const worldPerPx = (2 * Math.tan(cam.fov / 2) * dist) / h / Math.sin(cam.pitch);
    const tz = lot.z + (cover / 2) * worldPerPx * 0.9;
    if (!smooth) { cam.tx = lot.x; cam.tz = tz; cam.dist = dist; this.saveCam(); return; }
    this.anim = { tx: lot.x, tz, dist, t: performance.now(), from: [cam.tx, cam.tz, cam.dist] };
  }

  private saveCam() {
    const c = this.r.cam;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify([+c.tx.toFixed(2), +c.tz.toFixed(2), +c.dist.toFixed(2)])); } catch { /* no storage */ }
  }
  private restoreCam() {
    try {
      const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null');
      if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) { [this.r.cam.tx, this.r.cam.tz, this.r.cam.dist] = v; this.hadPrefs = true; }
    } catch { /* no storage */ }
  }

  // ------------------------------------------------------------ input

  private pointers = new Map<number, { x: number; y: number }>();
  private tapAt: [number, number] | null = null;
  private gesture: { x: number; y: number; t: number; moved: boolean; pinch: number; mid: [number, number] } | null = null;

  /** World point on the deck under a screen point. */
  private ground(px: number, py: number): [number, number] | null {
    const { o, d } = this.r.ray(px, py);
    if (d[1] >= -1e-4) return null;
    const t = -o[1] / d[1];
    return [o[0] + d[0] * t, o[2] + d[2] * t];
  }

  private zoomAt(factor: number, px: number, py: number) {
    const cam = this.r.cam, before = this.ground(px, py);
    cam.dist = clamp(cam.dist * factor, cam.minDist, cam.maxDist);
    this.r.updateVP();
    const after = this.ground(px, py);
    if (before && after) { cam.tx += before[0] - after[0]; cam.tz += before[1] - after[1]; this.clampTarget(); }
  }

  private bindControls() {
    const el = this.host;
    const local = (e: PointerEvent | WheelEvent) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as [number, number]; };
    el.addEventListener('pointerdown', (e) => {
      const onPlate = !!(e.target as HTMLElement).closest('.d3-plate');
      const [x, y] = local(e);
      this.pointers.set(e.pointerId, { x, y });
      // a press on a nameplate keeps its own click; anywhere else the city takes the pointer
      if (!onPlate) { try { el.setPointerCapture(e.pointerId); } catch { /* not capturable */ } }
      this.r.updateVP();
      this.anim = null; this.vel = [0, 0];
      if (this.pointers.size === 1) { this.gesture = { x, y, t: performance.now(), moved: false, pinch: 0, mid: [x, y] }; this.dragged = false; }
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
        this.gesture.moved = true; this.dragged = true; el.classList.add('dragging');
        const a = this.ground(p.x, p.y), b = this.ground(x, y);
        if (a && b) {
          const cam = this.r.cam; cam.tx += a[0] - b[0]; cam.tz += a[1] - b[1]; this.clampTarget();
          this.vel = [(a[0] - b[0]) * 0.6 + this.vel[0] * 0.4, (a[1] - b[1]) * 0.6 + this.vel[1] * 0.4];
          this.r.updateVP();
        }
        p.x = x; p.y = y;
      } else if (this.pointers.size === 2) {
        p.x = x; p.y = y;
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mid: [number, number] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
        if (this.gesture.pinch > 0 && d > 0) this.zoomAt(this.gesture.pinch / d, mid[0], mid[1]);
        const g0 = this.ground(this.gesture.mid[0], this.gesture.mid[1]), g1 = this.ground(mid[0], mid[1]);
        if (g0 && g1) { this.r.cam.tx += g0[0] - g1[0]; this.r.cam.tz += g0[1] - g1[1]; this.clampTarget(); }
        this.gesture.pinch = d; this.gesture.mid = mid; this.dragged = true;
      }
    });
    const end = (e: PointerEvent) => {
      const g = this.gesture;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) {
        el.classList.remove('dragging');
        // a tap on a model: remembered here, acted on in the click that follows, so the sheet the tap opens is
        // not hit by that same click
        this.tapAt = g && !g.moved && performance.now() - g.t < 450 && !(e.target as HTMLElement).closest('.d3-plate') ? local(e) : null;
        this.gesture = null;
        this.saveCam();
        if (this.dragged) setTimeout(() => { this.dragged = false; }, 60);
      } else if (this.pointers.size === 1 && g) { const [p] = [...this.pointers.values()]; g.pinch = 0; g.mid = [p.x, p.y]; }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      const [x, y] = local(e);
      this.anim = null;
      this.zoomAt(Math.exp(e.deltaY * 0.0015), x, y);
      this.saveCam();
    }, { passive: false });
    // a click that ends a drag must not reach a nameplate; a tap on a model presses that plot's nameplate
    el.addEventListener('click', (e) => {
      if (this.dragged) { e.stopPropagation(); e.preventDefault(); return; }
      if ((e.target as HTMLElement).closest('.d3-plate')) return;
      e.stopPropagation();
      const at = this.tapAt ?? local(e as PointerEvent); this.tapAt = null;
      const id = this.pick(at[0], at[1]);
      if (id) this.plots.get(id)?.plate.click();
    }, true);
  }

  // ------------------------------------------------------------ stills (tier preview, building pictures)

  private thumbs = new Map<string, string>();

  /** Render into the canvas at a given size, read it back as a PNG data URL, and put the live view back. */
  private still(w: number, h: number, setup: () => void, teardown: () => void): string {
    const r = this.r, cam = r.cam;
    const saved = { tx: cam.tx, tz: cam.tz, dist: cam.dist, fov: cam.fov, min: cam.minDist, max: cam.maxDist };
    let url = '';
    try {
      setup();
      r.resize(w, h);
      r.render((performance.now() - this.t0) / 1000);
      url = this.canvas.toDataURL('image/jpeg', 0.86);
    } finally {
      teardown();
      Object.assign(cam, { tx: saved.tx, tz: saved.tz, dist: saved.dist, fov: saved.fov, minDist: saved.min, maxDist: saved.max });
      const cw = this.host.clientWidth, ch = this.host.clientHeight;
      if (cw > 0 && ch > 0) { r.resize(cw, ch); r.render((performance.now() - this.t0) / 1000); }
    }
    return url;
  }

  /** A picture of one building at a level: the model alone on its pad over the deep, in the city's light. */
  thumb(b: BuildingId, level: number): string {
    const band = level <= 0 ? 0 : level < 5 ? 1 : level < 10 ? 2 : level < 20 ? 3 : 4;
    const key = `${b}:${band}`;
    const hit = this.thumbs.get(key); if (hit) return hit;
    const r = this.r, gl = r.gl, size = b === 'magmacore' ? 32 : 17;
    const md = buildingModel(b, Math.max(1, level), size, ACCENT[b] ?? '#7dd3fc', 7);
    const solid = upload(gl, md.solid), glass = md.glass ? upload(gl, md.glass) : null;
    const ident = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const obj: Obj = { id: 'thumb', mesh: solid, glass, model: ident, center: [0, 4, 0], radius: size, hi: [0, 0, 0, 0], shadow: true, visible: true };
    const kept = { objs: r.objs, shells: r.shells, swim: r.swim, walkers: r.walkers, parts: r.parts, ring: r.ring, ring2: r.ring2 };
    const ext = Math.max(solid.max[0] - solid.min[0], solid.max[2] - solid.min[2], solid.max[1] - solid.min[1]);
    const url = this.still(160, 160, () => {
      r.objs = [obj]; r.shells = []; r.swim = []; r.walkers = null; r.parts = null; r.ring = [0, 0, 0, 0]; r.ring2 = [0, 0, 0, 0];
      const cam = r.cam; cam.fov = 30 * Math.PI / 180; cam.tx = 0; cam.tz = -Math.max(0, solid.max[1] - 6) * 0.35; cam.minDist = 10; cam.maxDist = 400; cam.dist = ext * 2.25;
    }, () => { Object.assign(r, kept); r.dropObj(obj); });
    this.thumbs.set(key, url);
    return url;
  }

  /** The whole dome from above for a tier (the Next Dome Tier Preview). */
  overview(s: GameState, o: View3DOpts): string {
    const live = this.live;
    return this.still(360, 300, () => {
      this.update(s, o, true);
      const cam = this.r.cam; cam.fov = 30 * Math.PI / 180; cam.tx = 0; cam.tz = 6; cam.minDist = 10; cam.maxDist = 900; cam.dist = 420;
    }, () => { if (live) this.update(live.s, live.o); });
  }

  dispose() { this.stop(); this.r.dispose(); this.host.remove(); }
}

const hashId = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

let inst: Dominion3D | null = null;
let failed = false;

/** Whether the 3D Dominion can run here (WebGL2 present and not failed before). `?city=2d` keeps the painted view. */
export function canUse3D(): boolean {
  if (failed) return false;
  if (typeof location !== 'undefined' && /[?&]city=2d\b/.test(location.search)) return false;
  if (inst) return true;
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; }
}

/** Mount (or re-attach) the 3D Dominion into `.city` and bring it up to date. Returns false when it cannot run. */
export function mountDominion3D(city: HTMLElement, s: GameState, o: View3DOpts): boolean {
  if (failed) return false;
  try {
    if (!inst) inst = new Dominion3D();
    inst.update(s, o);
    inst.attach(city);
    return true;
  } catch (err) {
    console.error('[3d] Dominion view failed, falling back to the painted view', err);
    failed = true;
    inst?.dispose(); inst = null;
    return false;
  }
}
export function pauseDominion3D() { inst?.setActive(false); }
export function focusDominion3D(plotId: string, smooth: boolean, cover = 0) { inst?.focusPlot(plotId, smooth, cover); }
/** True just after the player dragged the 3D city (so the tap that ended it is ignored). */
export const dominion3DDragged = () => !!inst?.dragged;
/** Picture of a building at a level, drawn by the 3D view (null without it). */
export function buildingThumb3D(b: BuildingId, level: number): string | null {
  if (PAINTED[b]) return paintedUrl(b);
  if (!canUse3D()) return null;
  try { if (!inst) inst = new Dominion3D(); return inst.thumb(b, level); } catch { return null; }
}
const overviews = new Map<string, string>();
/** The dome at a tier from above, for the tier preview (cached per state of the plots). */
export function tierOverview3D(s: GameState, o: View3DOpts): string | null {
  if (!canUse3D()) return null;
  const key = `${o.tier.tier}|${o.skin}|${Object.entries(s.plots).map(([k, v]) => `${k}${v.building ?? ''}${v.level}`).join()}`;
  const hit = overviews.get(key); if (hit) return hit;
  try {
    if (!inst) inst = new Dominion3D();
    const url = inst.overview(s, o);
    if (overviews.size > 8) overviews.clear();
    overviews.set(key, url);
    return url;
  } catch { return null; }
}

/** For QA tooling: the live renderer (environment, camera, quality). */
export const debugDominion3D = () => (inst as unknown as { r: Renderer } | null)?.r ?? null;
