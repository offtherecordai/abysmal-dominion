/**
 * The live Sub-Level Push battle: a side-view deep-sea crucible on a canvas, five heroes (with their escort subs)
 * on the left against the monsters on the right, played out tick by tick from the battle engine (core/expsim.ts).
 *
 * It lives in its own layer on <body>, outside the app's render cycle. The seabed is painted once (ui/crucible.ts);
 * units, beams, rings and floating numbers are redrawn each frame on a second canvas; the controls are DOM.
 *
 * The battle always runs in Manual mode underneath: "Auto" simply taps each Ultimate the moment it is charged, so the
 * player can switch between the two mid-fight and the server can replay exactly what happened from the list of taps.
 * Strictly cool colours: cyan, teal and violet on deep blue.
 */
import { dprCap } from '../utils/gfx';
import { playBattleCue } from '../platform/sfx';
import { HAPTIC, vibrate } from '../platform/haptics';
import { TICKS_PER_SECOND, MAX_TICKS } from '../data/sublevel';
import { HERO_BY_ID } from '../data/heroes';
import type { TroopClass } from '../data/troops';
import type { BattleEvent, ExpBattle, Tap, Unit } from '../core/expsim';
import { fmtNum } from '../core/format';
import type { Grant } from '../monetization/catalog';
import { setBattleAudio } from '../platform/audio';
import { HORIZON, paintTrench } from './trenchfloor';

/**
 * Hero paintings are full-body figures on dark painted backdrops. Lift the figure out once per image: key out pixels
 * close to the border colour, then feather the edges with an elliptical mask so no hard rectangle shows on the floor.
 */
const CUTS = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
export function cutout(im: HTMLImageElement): HTMLCanvasElement | null {
  if (!im.complete || !im.naturalWidth) return null;
  const hit = CUTS.get(im); if (hit) return hit;
  const sc = Math.min(1, 360 / im.naturalHeight), w = Math.max(2, Math.round(im.naturalWidth * sc)), h = Math.max(2, Math.round(im.naturalHeight * sc));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true }); if (!c) return null;
  c.drawImage(im, 0, 0, w, h);
  try {
    const d = c.getImageData(0, 0, w, h), px = d.data;
    let br = 0, bg = 0, bb = 0, n = 0;
    const take = (x: number, y: number) => { const o = (y * w + x) * 4; br += px[o]; bg += px[o + 1]; bb += px[o + 2]; n++; };
    for (let x = 0; x < w; x += 2) { take(x, 0); take(x, 1); }
    for (let y = 0; y < h; y += 2) { take(0, y); take(w - 1, y); }
    br /= n; bg /= n; bb /= n;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, dr = px[o] - br, dg = px[o + 1] - bg, db = px[o + 2] - bb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db), key = Math.max(0, Math.min(1, (dist - 18) / 40));
      const ex = (x / w - 0.5) / 0.5, ey = (y / h - 0.52) / 0.5, e = ex * ex + ey * ey, mask = Math.max(0, Math.min(1, (1.05 - e) / 0.3));
      px[o + 3] = Math.round(px[o + 3] * Math.min(1, key * 1.15) * mask);
    }
    c.putImageData(d, 0, 0);
  } catch { /* cross-origin image: keep the painting with the elliptical feather only */
    c.globalCompositeOperation = 'destination-in';
    const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.55);
    g.addColorStop(0, '#000'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  CUTS.set(im, cv);
  return cv;
}
const TINTS = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
const RIMS = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
/** A small escort sprite baked once: the cut-out with a class-coloured rim, at about twice its on-screen size. */
function rimmed(cut: HTMLCanvasElement, color: string): HTMLCanvasElement {
  let m = RIMS.get(cut); if (!m) { m = new Map(); RIMS.set(cut, m); }
  let t = m.get(color);
  if (!t) {
    const h = 110, w = Math.max(2, Math.round(h * cut.width / cut.height)), pad = 6;
    t = document.createElement('canvas'); t.width = w + pad * 2; t.height = h + pad * 2;
    const c = t.getContext('2d')!;
    c.globalAlpha = 0.8; c.drawImage(tinted(cut, color), 0, 0, w + pad * 2, h + pad * 2);
    c.globalAlpha = 1; c.drawImage(cut, pad, pad, w, h);
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35; c.drawImage(cut, pad, pad, w, h);
    m.set(color, t);
  }
  return t;
}
function tinted(cut: HTMLCanvasElement, color: string): HTMLCanvasElement {
  let m = TINTS.get(cut); if (!m) { m = new Map(); TINTS.set(cut, m); }
  let t = m.get(color);
  if (!t) {
    t = document.createElement('canvas'); t.width = cut.width; t.height = cut.height;
    const c = t.getContext('2d')!; c.drawImage(cut, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, t.width, t.height);
    m.set(color, t);
  }
  return t;
}
import { CLASS_COLOR, RARITY_COLOR, TROOP_ART, heroShort } from './art';
import { rewardCells } from './common';
import { esc, sprite } from './html';

/** What the game decided, and what the result panel shows. */
export interface BattleOutcome {
  ok: boolean; won?: boolean; reason?: string;
  /** Panel heading (default Victory / Defeat) and extra lines under it. */
  title?: string; lines?: string[];
  grants?: Grant[]; grantsLabel?: string;
  /** Show the "Upgrade your squad" suggestions. */
  hint?: boolean;
  /** A loss: show the Get Stronger shortcuts (heroes, Pressure Rig, research). */
  stronger?: boolean;
  /** Label of a forward button (next stage, next node); no button when missing. */
  next?: string;
  /** Label of the retry button; false hides it. */
  retry?: string | false;
}
export interface ExpBattleOpts {
  battle: ExpBattle;
  head: { label: string; name: string; hue: number; seed: number; /** Depth and pressure readout (Sub-Level Push). */ depth?: string };
  /** The herald over a won fight (default VICTORY). */
  winHerald?: string;
  /** Score attack: a live damage counter, and the timer is the goal. */
  score?: boolean;
  /** Skip is offered once the squad has 125% of the recommended power (and always in a score attack). */
  canSkip: boolean;
  /** Why Skip is off, when it can open later: the button stays in place, greyed, so Auto never slides under the thumb. */
  skipLocked?: string;
  /** The player chose Manual last time. */
  manual: boolean;
  /** Label of the button that closes the result panel. */
  backLabel?: string;
  /** While the tutorial runs: a glowing button on a win that goes straight to the next step. */
  nextStep?: () => string | null;
  /** Send the fight to the game (server or offline core) and get the decided result. */
  submit(taps: Tap[], dealt: number): Promise<BattleOutcome>;
  next(): void;
  retry(): void;
  /** A button in the result panel that opens another screen (heroes, skills, store). */
  act(act: string, v: string): void;
  closed(): void;
  setManual(on: boolean): void;
}

const SPEED_KEY = 'abysmal-dominion.exp-speed';
const TICK_MS = 1000 / TICKS_PER_SECOND;
const ULT_COLOR: Record<string, string> = { shockwave: '#38d6ff', shield: '#2dd4bf', barrage: '#7dd3fc', stun: '#b794ff', repair: '#4fe3a0', pierce: '#5b8cff', rally: '#a78bfa', slam: '#c084fc' };

interface Vis { x: number; y: number; r: number; /** Depth scale (3/4 view: nearer the bottom = nearer the camera) and the feet line. */ s: number; feet: number; lungeAt: number; lungeTo: [number, number] | null; flashAt: number; deadAt: number; hpShown: number; img?: HTMLImageElement; esc?: HTMLImageElement; /** Home spot, and the spot it fights from once the frontlines close. */ hx: number; hy: number; ex: number; ey: number; /** Knockback: when, and which way. */ kbAt: number; kbDir: number; kbMag: number; troops: Trooper[] }
interface Shot { kind: 'bolt' | 'beam' | 'arc' | 'chain' | 'mini'; x1: number; y1: number; x2: number; y2: number; t0: number; dur: number; color: string; w: number }
interface Ring { x: number; y: number; t0: number; dur: number; r0: number; r1: number; color: string; w: number; /** Lying flat on the seafloor (vertical squash), and rising as it grows (px). */ flat?: number; rise?: number }
/** A particle: bioluminescent glow, a bubble rising, a bit of debris falling, a crit spark. */
interface Bit { x: number; y: number; vx: number; vy: number; t0: number; life: number; color: string; r: number; kind: 'glow' | 'bubble' | 'debris' | 'spark' }
/** A melee slash arc at the target. */
interface Slash { x: number; y: number; t0: number; dir: 1 | -1; color: string; r: number }
/** One escort trooper: where it stands about its hero, and when it fell. */
interface Trooper { ox: number; oy: number; deadAt: number; x: number; y: number; fireAt: number }
interface Float { x: number; y: number; text: string; color: string; size: number; t0: number; crit?: boolean }

const imgCache = new Map<string, HTMLImageElement>();
function img(key: string): HTMLImageElement {
  let i = imgCache.get(key);
  if (!i) { i = new Image(); i.decoding = 'async'; i.src = sprite(key); imgCache.set(key, i); }
  return i;
}

let open: { close(): void } | null = null;
export const expBattleOpen = () => !!open;

export function openExpBattle(o: ExpBattleOpts) {
  open?.close();
  const b = o.battle, st = o.head;
  let speed = Number(localStorage.getItem(SPEED_KEY)) === 2 ? 2 : 1;
  let auto = !o.manual;
  let skipping = false, ended = false, closed = false;

  const root = document.createElement('div');
  root.className = 'xb';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', `Battle ${st.label}`);
  const allies = b.units.filter((u) => u.side === 'a');
  root.innerHTML = `<canvas class="xb-bg" aria-hidden="true"></canvas><canvas class="xb-cv" aria-hidden="true"></canvas>
    <div class="xb-top"><div class="xb-title"><b>${esc(st.label)}</b><span>${esc(st.name)}${st.depth ? ` · ${esc(st.depth)}` : ''}</span></div>${o.score ? '<b class="xb-score">0</b>' : ''}<b class="xb-timer">1:30</b>
      <div class="xb-ctrl"><button data-xb="speed" aria-label="Battle speed">${speed}x</button><button data-xb="auto" class="${auto ? 'on' : ''}">${auto ? 'Auto' : 'Manual'}</button>
        ${o.canSkip ? '<button data-xb="skip">Skip ⏭</button>' : o.skipLocked ? `<button class="off" data-xb="skipinfo" title="${esc(o.skipLocked)}">Skip ⏭</button>` : ''}<button data-xb="exit" aria-label="Retreat">✕</button></div></div>
    <div class="xb-herald" aria-live="polite"></div>
    <div class="xb-heroes">${allies.map((u) => {
      const h = HERO_BY_ID[u.id];
      return `<button class="xb-h" data-xb="ult" data-v="${u.i}" style="--rc:${h ? RARITY_COLOR[h.rarity] : '#38d6ff'}"><span class="xb-hring"><img src="${sprite(u.sprite)}" alt="" draggable="false"></span><small>${esc(heroShort(u.id))}</small><em>${esc(u.ult?.name ?? '')}</em></button>`;
    }).join('')}</div>
    <div class="xb-result" hidden></div>`;
  document.body.appendChild(root);
  setBattleAudio(true); playBattleCue(); vibrate(HAPTIC.battle);
  const bg = root.querySelector<HTMLCanvasElement>('.xb-bg')!, cv = root.querySelector<HTMLCanvasElement>('.xb-cv')!;
  const ctx = cv.getContext('2d')!;
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const heroBtns = [...root.querySelectorAll<HTMLButtonElement>('.xb-h')];

  // ---- Layout ----
  let W = 0, H = 0, dpr = 1;
  const vis: Vis[] = b.units.map((u) => ({ x: 0, y: 0, r: 30, s: 1, feet: 0, lungeAt: -1e9, lungeTo: null, flashAt: -1e9, deadAt: 0, hpShown: u.maxHp, img: img(u.sprite), esc: u.escort ? img(TROOP_ART[u.escort.cls]) : undefined,
    hx: 0, hy: 0, ex: 0, ey: 0, kbAt: -1e9, kbDir: 0, kbMag: 0,
    // 3-4 escort troopers per hero, around and a step ahead of it: they charge with it, trade fire and fall as its hull drops.
    troops: u.side === 'a' && u.escort?.n ? Array.from({ length: u.escort.n >= 60 ? 4 : 3 }, (_, k) => ({ ox: [0.75, 0.55, 1.35, 1.2][k], oy: [-0.9, 0.7, -0.35, 1.05][k], deadAt: 0, x: 0, y: 0, fireAt: 700 + k * 260 + u.i * 90 })) : [] }));
  /** The frontlines march to the middle over this long at the start, then fight up close. */
  const ADVANCE_MS = 950;
  function layout() {
    W = root.clientWidth; H = root.clientHeight; dpr = Math.min(dprCap(), window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    paintTrench(bg, W, H, st.hue, st.seed);
    const top0 = Math.max(Math.min(110, H * 0.14), H * HORIZON + 30), bottom = Math.min(130, H * 0.17);
    // On a tall phone the two lines would sit far apart: keep the field no taller than it is wide, centred.
    const room = H - top0 - bottom, ah = Math.min(room, W * 1.15), top = top0 + (room - ah) / 2;
    const r = Math.max(16, Math.min(W * 0.085, ah * 0.09, 46));
    const col = { aBack: 0.15, aFront: 0.36, eFront: 0.64, eBack: 0.85 };
    // Spread whoever is actually in each line down the field (a lone frontliner stands in the middle, not up top).
    const ROWS: Record<string, number[][]> = { f: [[0.5], [0.36, 0.66]], b: [[0.42], [0.28, 0.68], [0.2, 0.5, 0.8]] };
    const lineOf = (u: Unit) => `${u.side}${u.slot < 2 ? 'f' : 'b'}`;
    const lines = new Map<string, Unit[]>();
    for (const u of b.units) { const k = lineOf(u); lines.set(k, [...(lines.get(k) ?? []), u].sort((p, q) => p.slot - q.slot)); }
    for (const u of b.units) {
      const front = u.slot < 2;
      const fx = u.side === 'a' ? (front ? col.aFront : col.aBack) : (front ? col.eFront : col.eBack);
      const mates = lines.get(lineOf(u)) ?? [u], set = ROWS[front ? 'f' : 'b'][Math.min(mates.length, front ? 2 : 3) - 1];
      const ry = set[Math.max(0, mates.indexOf(u))] ?? 0.5;
      const v = vis[u.i];
      v.x = W * fx; v.y = top + ah * ry;
      if (u.side === 'e' && u.boss === 'boss') { v.x = W * 0.74; v.y = top + ah * 0.5; }
      // 3/4 view: the lower a fighter stands, the nearer and larger; the backline sits a step further off.
      v.s = (0.8 + 0.4 * Math.max(0, Math.min(1, (v.y - top) / Math.max(1, ah)))) * (front ? 1.04 : 0.94);
      v.r = (u.boss === 'boss' ? r * 1.9 : u.boss === 'guard' ? r * 1.35 : r) * v.s;
      v.feet = v.y + v.r * 1.45;
      // Home spot, and the engaged spot: the two frontlines close in on the centre; the backline holds and shoots.
      v.hx = v.x; v.hy = v.y;
      v.ex = front ? (u.side === 'a' ? W * 0.445 : W * 0.565) : v.x; v.ey = v.y;
      if (u.side === 'e' && u.boss === 'boss') { v.ex = W * 0.64; v.ey = v.y; }
    }
    // Brighter, living seafloor: sunlight from above and a faint bioluminescent glow along the floor.
    const g = bg.getContext('2d');
    if (g) {
      g.save(); g.setTransform(bg.width / Math.max(1, W), 0, 0, bg.height / Math.max(1, H), 0, 0);
      const sun = g.createRadialGradient(W * 0.5, -H * 0.15, 0, W * 0.5, -H * 0.15, H * 0.95);
      sun.addColorStop(0, 'rgba(150,225,255,0.22)'); sun.addColorStop(0.5, 'rgba(80,170,230,0.08)'); sun.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sun; g.fillRect(0, 0, W, H);
      const floor = g.createLinearGradient(0, H * 0.55, 0, H);
      floor.addColorStop(0, 'rgba(45,212,191,0)'); floor.addColorStop(0.6, 'rgba(45,212,191,0.07)'); floor.addColorStop(1, 'rgba(56,189,248,0.12)');
      g.fillStyle = floor; g.fillRect(0, H * 0.55, W, H * 0.45);
      g.restore();
    }
  }
  /** Where every fighter stands right now: marching from home to the engaged spot at the start. */
  function place() {
    const k = Math.min(1, vt / ADVANCE_MS), e = k * k * (3 - 2 * k);
    for (const v of vis) { v.x = v.hx + (v.ex - v.hx) * e; v.y = v.hy + (v.ey - v.hy) * e; v.feet = v.y + v.r * 1.45; }
  }
  layout();
  const onResize = () => layout();
  window.addEventListener('resize', onResize);

  // ---- FX ----
  let vt = 0; // visual clock (ms), runs at battle speed
  const shots: Shot[] = [], rings: Ring[] = [], floats: Float[] = [], bits: Bit[] = [], slashes: Slash[] = [];
  /** Shield domes on the frontline: [unit index, start]. */
  const domes: [number, number][] = [];
  /** Chains / nets snapped onto stunned targets: [unit index, start]. */
  const snares: [number, number][] = [];
  const kelp = Array.from({ length: 7 }, (_, i) => ({ x: (i + 0.5) / 7 + ((i * 37) % 10 - 5) / 140, h: 0.07 + ((i * 53) % 10) / 140, p: i * 1.7 }));
  const burst = (x: number, y: number, n: number, color: string, kind: Bit['kind'], spd = 60, life = 700, r = 2.2) => {
    for (let k = 0; k < n && bits.length < 160; k++) { const a = Math.random() * Math.PI * 2, sp = spd * (0.4 + Math.random() * 0.8); bits.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'bubble' ? 40 : 0), t0: vt, life: life * (0.7 + Math.random() * 0.6), color, r: r * (0.6 + Math.random() * 0.8), kind }); }
  };
  const sparks: { x: number; y: number; a: number; t0: number; color: string }[] = [];
  const spark = (i: number, delay: number, color: string) => { const v = vis[i]; sparks.push({ x: v.x + (Math.random() - 0.5) * v.r * 0.6, y: v.y + (Math.random() - 0.5) * v.r * 0.6, a: Math.random() * Math.PI, t0: vt + delay, color }); };
  let shakeAt = -1e9, shakeMag = 0;
  const motes = Array.from({ length: 46 }, (_, i) => ({ x: (i * 97) % 100 / 100, y: (i * 61) % 100 / 100, s: 0.4 + ((i * 37) % 10) / 10, p: i }));
  const center = (i: number): [number, number] => { const v = vis[i]; return [v.x, v.y]; };
  const float = (i: number, text: string, color: string, size = 15) => { const [x, y] = center(i); floats.push({ x: x + (Math.random() - 0.5) * vis[i].r, y: y - vis[i].r * 0.6, text, color, size, t0: vt }); };
  /** One compact callout at a time (a new one replaces the last); the battle's end keeps its big herald. */
  const herald = (text: string, cls = '') => {
    const el = $<HTMLDivElement>('.xb-herald');
    el.replaceChildren();
    const n = document.createElement('div'); n.className = `xb-bn ${cls}`; n.innerHTML = text; el.appendChild(n);
    const big = cls === 'win' || cls === 'loss';
    setTimeout(() => n.remove(), big ? 2600 : 900 / speed + 150);
  };
  /** A hero's Ultimate: a quick portrait flash on the left edge (0.3 s in, gone by 0.7 s), no pill stacked over the fight. */
  const ultFlash = (u: Unit, color: string) => {
    const n = document.createElement('div'); n.className = 'xb-ultf'; n.style.setProperty('--uc', color);
    n.innerHTML = `<img src="${esc(sprite(u.sprite))}" alt="" draggable="false"><b>${esc(u.ult?.name ?? '')}</b>`;
    root.appendChild(n);
    setTimeout(() => n.remove(), 750 / Math.max(1, speed * 0.75));
  };

  function onEvents(ev: BattleEvent[]) {
    for (const e of ev) {
      switch (e.k) {
        case 'hit': {
          const a = b.units[e.a], va = vis[e.a], [tx, ty] = center(e.t), ranged = a.cls === 'rifleman', col = a.side === 'a' ? '#7ff3ff' : '#c4b5fd';
          // Ranged: a fast glowing harpoon bolt with a trail. Melee: lunge, slash, snap back.
          if (ranged) shots.push({ kind: 'bolt', x1: va.x, y1: va.y - va.r * 0.2, x2: tx, y2: ty, t0: vt, dur: 190, color: col, w: 3.5 });
          else { va.lungeAt = vt; va.lungeTo = [tx, ty]; slashes.push({ x: tx, y: ty, t0: vt + 110, dir: a.side === 'a' ? 1 : -1, color: col, r: vis[e.t].r }); }
          const land = ranged ? 190 : 110, tv = vis[e.t];
          tv.flashAt = vt + land; tv.kbAt = vt + land; tv.kbDir = a.side === 'a' ? 1 : -1; tv.kbMag = e.crit ? 10 : 6 + Math.random() * 2;
          spark(e.t, land, a.side === 'a' ? '#a5f3fc' : '#d8b4fe');
          if (e.crit) { shakeAt = vt + land; shakeMag = Math.max(shakeMag * (vt - shakeAt < 380 ? 1 : 0), 4); setTimeout(() => burst(tx, ty, 10, '#ffcf4a', 'spark', 120, 380, 2), land / speed); }
          dmgFloat(e.t, e.dmg + e.shield, e.crit, e.adv > 0 ? '#9ff6ff' : '#ffffff');
          break;
        }
        case 'dmg': {
          vis[e.t].flashAt = vt; vis[e.t].kbAt = vt; vis[e.t].kbDir = b.units[e.t].side === 'a' ? -1 : 1; vis[e.t].kbMag = 6;
          dmgFloat(e.t, e.dmg + e.shield, e.crit, e.src === 'thorns' ? '#93c5fd' : '#d6f6ff');
          if (e.crit) burst(vis[e.t].x, vis[e.t].y, 8, '#ffcf4a', 'spark', 110, 360, 2);
          break;
        }
        case 'heal': {
          float(e.t, `+${fmtNum(e.amt)} HP`, '#5dffb0', 21);
          for (let k = 0; k < 2; k++) rings.push({ ...xy(e.t), t0: vt + k * 140, dur: 650, r0: vis[e.t].r * 0.5, r1: vis[e.t].r * 1.3, color: k ? '#67e8f9' : '#4fe3a0', w: 2.5, rise: 34 });
          break;
        }
        case 'shield': float(e.t, `⬡${fmtNum(e.amt)}`, '#5eead4', 15); break;
        case 'stun': snares.push([e.t, vt]); break;
        case 'rally': break;
        case 'die': {
          const v = vis[e.u], foe = b.units[e.u].side === 'e';
          v.deadAt = vt;
          // A crisp underwater burst: dissolving bioluminescent motes and a stream of bubbles.
          burst(v.x, v.y, 18, foe ? '#c4b5fd' : '#7ff3ff', 'glow', 90, 900, 2.8);
          burst(v.x, v.y, 10, '#e0f7ff', 'bubble', 30, 1400, 3.2);
          rings.push({ x: v.x, y: v.feet, t0: vt, dur: 520, r0: v.r * 0.4, r1: v.r * 2.1, color: foe ? '#a78bfa' : '#38d6ff', w: 3, flat: 0.32 });
          break;
        }
        case 'ult': ultFx(e); break;
        case 'end': break;
      }
    }
  }
  const xy = (i: number) => ({ x: vis[i].x, y: vis[i].y });
  /** Bigger, bolder damage numbers that pop up with a bounce; crits in gold with a spark burst. */
  function dmgFloat(i: number, n: number, crit: boolean, color: string) {
    const [x, y] = center(i);
    floats.push({ x: x + (Math.random() - 0.5) * vis[i].r, y: y - vis[i].r * 0.7, text: `${crit ? 'CRIT ' : ''}${fmtNum(n)}`, color: crit ? '#ffcf4a' : color, size: crit ? 28 : 20, t0: vt, crit });
  }

  function ultFx(e: Extract<BattleEvent, { k: 'ult' }>) {
    const u = b.units[e.a], v = vis[e.a], color = ULT_COLOR[e.kind] ?? '#38d6ff';
    rings.push({ x: v.x, y: v.y, t0: vt, dur: 450, r0: v.r, r1: v.r * 1.9, color, w: 4 });
    if (u.side === 'a') ultFlash(u, color);
    else herald(`<b>${esc(u.name)}</b> · ${u.boss === 'boss' ? 'Abyssal Slam' : 'Crushing Sweep'}`, 'foe');
    switch (e.kind) {
      case 'shockwave': {
        // A shockwave across the seafloor (cyan, then gold), a short 3 px shake, debris and bubbles thrown up.
        for (let k = 0; k < 3; k++) rings.push({ x: v.x, y: v.feet, t0: vt + k * 110, dur: 750, r0: v.r, r1: W * 0.7, color: k === 1 ? '#fcd34d' : color, w: 4 - k, flat: 0.34 });
        shakeAt = vt; shakeMag = Math.max(shakeMag, 3);
        for (const t of e.t) { burst(vis[t].x, vis[t].feet, 6, '#94a3b8', 'debris', 110, 700, 2.4); burst(vis[t].x, vis[t].feet, 4, '#e0f7ff', 'bubble', 30, 1100, 2.6); }
        break;
      }
      case 'slam': shakeAt = vt; shakeMag = u.boss === 'boss' ? 9 : 5; for (let k = 0; k < 2; k++) rings.push({ x: v.x, y: v.feet, t0: vt + k * 140, dur: 650, r0: v.r, r1: W * 0.7, color, w: 4, flat: 0.34 }); burst(v.x, v.feet, 12, '#94a3b8', 'debris', 140, 800, 2.6); break;
      case 'shield': {
        // A glowing hex dome pulsing round the frontline.
        const front = e.t.filter((t) => b.units[t].slot < 2);
        for (const t of front.length ? front : e.t) domes.push([t, vt]);
        break;
      }
      case 'repair': for (const t of e.t) for (let k = 0; k < 3; k++) rings.push({ ...xy(t), t0: vt + k * 120, dur: 800, r0: vis[t].r * 0.4, r1: vis[t].r * 1.5, color: k % 2 ? '#67e8f9' : '#4fe3a0', w: 3, rise: 40 }); break;
      case 'rally': for (const t of e.t) rings.push({ ...xy(t), t0: vt, dur: 600, r0: vis[t].r * 1.2, r1: vis[t].r * 2, color, w: 2 }); break;
      case 'barrage': e.t.forEach((t, k) => shots.push({ kind: 'bolt', x1: v.x, y1: v.y - v.r * 0.3, x2: vis[t].x, y2: vis[t].y, t0: vt + k * 90, dur: 260, color, w: 3 })); break;
      case 'pierce': for (const t of e.t) shots.push({ kind: 'beam', x1: v.x, y1: v.y, x2: vis[t].x, y2: vis[t].y, t0: vt, dur: 520, color, w: 9 }); break;
      case 'stun': for (const t of e.t) { shots.push({ kind: 'chain', x1: v.x, y1: v.y, x2: vis[t].x, y2: vis[t].y, t0: vt, dur: 520, color, w: 3 }); snares.push([t, vt + 240]); } break;
    }
  }

  // ---- Drawing ----
  /** A vector class badge: Hullguard shield, Spearhead spear, Diver fin, Goliath hammer. */
  function classBadge(cx: number, cy: number, s: number, cls: TroopClass, alpha: number) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(cx, cy, s, 0, Math.PI * 2); ctx.fillStyle = '#041226ee'; ctx.fill();
    ctx.lineWidth = Math.max(1, s * 0.16); ctx.strokeStyle = CLASS_COLOR[cls] ?? '#7ff3ff'; ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle; ctx.strokeStyle = CLASS_COLOR[cls] ?? '#7ff3ff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const k = s * 0.55; ctx.beginPath();
    if (cls === 'ironclad') { ctx.moveTo(cx, cy - k); ctx.lineTo(cx + k * 0.85, cy - k * 0.6); ctx.lineTo(cx + k * 0.7, cy + k * 0.3); ctx.lineTo(cx, cy + k); ctx.lineTo(cx - k * 0.7, cy + k * 0.3); ctx.lineTo(cx - k * 0.85, cy - k * 0.6); ctx.closePath(); ctx.fill(); }
    else if (cls === 'rifleman') { ctx.moveTo(cx - k * 0.8, cy + k * 0.8); ctx.lineTo(cx + k * 0.5, cy - k * 0.5); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx + k * 0.9, cy - k * 0.9); ctx.lineTo(cx + k * 0.15, cy - k * 0.6); ctx.lineTo(cx + k * 0.6, cy - k * 0.15); ctx.closePath(); ctx.fill(); }
    else if (cls === 'rally') { ctx.moveTo(cx - k * 0.6, cy + k * 0.9); ctx.lineTo(cx + k * 0.2, cy - k * 0.1); ctx.stroke(); ctx.save(); ctx.translate(cx + k * 0.3, cy - k * 0.3); ctx.rotate(Math.PI / 4); ctx.fillRect(-k * 0.75, -k * 0.32, k * 1.5, k * 0.64); ctx.restore(); }
    else { ctx.moveTo(cx - k * 0.8, cy + k * 0.6); ctx.quadraticCurveTo(cx - k * 0.1, cy - k * 1.2, cx + k * 0.8, cy - k * 0.6); ctx.quadraticCurveTo(cx + k * 0.1, cy - k * 0.1, cx + k * 0.4, cy + k * 0.7); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }

  function star(x: number, y: number, r: number, color: string) {
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  }
  /**
   * A hero's escort troopers: tiny subs of its class round it, a step toward the enemy. They charge with it, fire
   * little bolts now and then, and drop out (sinking, a puff of bubbles) as its hull falls.
   */
  function drawTroops(u: Unit, v: Vis, hx: number, hy: number) {
    const alive = u.alive ? Math.ceil(v.troops.length * Math.max(0, u.hp) / u.maxHp) : 0;
    const dir = u.side === 'a' ? 1 : -1, r = v.r, cut = v.esc?.complete && v.esc.naturalWidth ? cutout(v.esc) : null;
    const foes = b.units.filter((o) => o.side !== u.side && o.alive);
    v.troops.forEach((t, k) => {
      if (k >= alive && !t.deadAt) { t.deadAt = vt; burst(t.x, t.y, 5, '#e0f7ff', 'bubble', 22, 900, 2); }
      const gone = t.deadAt ? (vt - t.deadAt) / 600 : 0;
      if (gone >= 1) return;
      const wob = Math.sin(vt / 260 + k * 1.9) * 1.6;
      t.x = hx + dir * r * t.ox; t.y = v.feet + (hy - v.y) - r * (0.55 - t.oy * 0.5) + wob + gone * 18;
      ctx.save(); ctx.globalAlpha = 1 - gone;
      const w = r * 1.2;
      ctx.fillStyle = '#00081466'; ctx.beginPath(); ctx.ellipse(t.x, v.feet + (hy - v.y) + t.oy * r * 0.25, w * 0.42, w * 0.1, 0, 0, Math.PI * 2); ctx.fill();
      if (cut) {
        const sp = rimmed(cut, CLASS_COLOR[u.escort?.cls as TroopClass] ?? '#7ff3ff'), h = w * sp.height / sp.width;
        ctx.translate(t.x, t.y); if (dir < 0) ctx.scale(-1, 1); ctx.drawImage(sp, -w / 2, -h / 2, w, h);
      }
      else classBadge(t.x, t.y, r * 0.22, (u.escort?.cls ?? 'ironclad') as TroopClass, 1);
      ctx.restore();
      // trade fire once the lines have closed
      if (!t.deadAt && vt > ADVANCE_MS && vt >= t.fireAt && foes.length) {
        t.fireAt = vt + 900 + Math.random() * 700;
        const f = vis[foes[(k + Math.floor(vt / 1000)) % foes.length].i];
        shots.push({ kind: 'mini', x1: t.x + dir * w * 0.4, y1: t.y, x2: f.x + (Math.random() - 0.5) * f.r * 0.6, y2: f.y + (Math.random() - 0.5) * f.r * 0.5, t0: vt, dur: 230, color: CLASS_COLOR[u.escort?.cls as TroopClass] ?? '#7ff3ff', w: 1.6 });
      }
    });
  }
  function drawUnit(u: Unit, v: Vis) {
    const dead = !u.alive;
    const fade = dead ? Math.max(0, 1 - (vt - v.deadAt) / 450) : 1;
    if (fade <= 0) { if (v.troops.length) drawTroops(u, v, v.x, v.y); return; }
    let x = v.x, y = v.y;
    // Melee: a quick lunge in, then snap back.
    if (v.lungeTo && vt - v.lungeAt < 240) {
      const p = (vt - v.lungeAt) / 240, k = (p < 0.35 ? p / 0.35 : Math.max(0, 1 - (p - 0.35) / 0.65)) * 0.45;
      x += (v.lungeTo[0] - v.x) * k; y += (v.lungeTo[1] - v.y) * k;
    }
    // Knocked back 6-10 px by every hit.
    if (vt >= v.kbAt && vt - v.kbAt < 220) { const p = (vt - v.kbAt) / 220; x += v.kbDir * v.kbMag * Math.sin(Math.PI * Math.min(1, p * 1.6)) * (1 - p * 0.4); }
    // Marching in: a stride bob while the frontline closes, then a slow idle sway.
    const marching = vt < ADVANCE_MS && v.ex !== v.hx;
    const bob = marching ? -Math.abs(Math.sin(vt / 95)) * 3 : Math.sin((vt / 900 + u.i) * 1.3) * 2.2;
    y += bob;
    if (v.troops.length) drawTroops(u, v, x, y);
    ctx.save();
    ctx.globalAlpha = fade;
    const r = v.r;
    const flash = vt >= v.flashAt && vt - v.flashAt < 80; // a bright white flash on every hit
    // Ground shadow under the feet.
    if (!dead) {
      ctx.save(); ctx.globalAlpha = fade * 0.55; ctx.fillStyle = '#000814';
      ctx.beginPath(); ctx.ellipse(x, v.feet + (y - v.y - bob), r * (u.side === 'a' ? 0.85 : 1.05), r * 0.22, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (u.side === 'a') {
      const rc = HERO_BY_ID[u.id] ? RARITY_COLOR[HERO_BY_ID[u.id].rarity] : '#38d6ff';
      const fh = r * 3.2, top = v.feet + (y - v.y) - fh; // standing figure, feet on the floor
      const cut = v.img ? cutout(v.img) : null;
      if (u.energy >= 100) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(x, top + fh * 0.55, 0, x, top + fh * 0.55, fh * 0.6); g.addColorStop(0, '#7ff3ff40'); g.addColorStop(1, '#7ff3ff00'); ctx.fillStyle = g; ctx.fillRect(x - fh, top, fh * 2, fh); ctx.restore(); }
      if (cut) {
        const fw = fh * (cut.width / cut.height);
        ctx.drawImage(cut, x - fw / 2, top, fw, fh);
        if (flash || u.stunUntil > b.tick) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fade * (flash ? 0.5 : 0.3);
          ctx.drawImage(tinted(cut, flash ? '#ffffff' : '#7c3aed'), x - fw / 2, top, fw, fh); ctx.restore();
        }
      } else {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#06162a'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = rc; ctx.stroke();
      }
      // Rarity ring at the feet.
      ctx.save(); ctx.globalAlpha = fade * 0.7; ctx.strokeStyle = rc; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, v.feet + (y - v.y - bob), r * 0.7, r * 0.18, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      classBadge(x + r * 0.62, top + fh * 0.16, r * 0.24, u.cls as TroopClass, fade);
    } else {
      const im = v.img;
      const size = r * 2.3;
      if (flash) { ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 12; }
      else if (u.boss) { ctx.shadowColor = u.boss === 'boss' ? '#a855f7' : '#38bdf8'; ctx.shadowBlur = 18; }
      if (im?.complete && im.naturalWidth) {
        const ar = im.naturalWidth / im.naturalHeight, w = ar >= 1 ? size : size * ar, h = ar >= 1 ? size / ar : size;
        ctx.drawImage(im, x - w / 2, y - h / 2, w, h);
        if (flash) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.drawImage(im, x - w / 2, y - h / 2, w, h); ctx.restore(); }
      } else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#1e1b4b'; ctx.fill(); }
      ctx.shadowBlur = 0;
    }
    // Shield bubble.
    if (u.shield > 0) {
      ctx.strokeStyle = '#5eead4'; ctx.globalAlpha = fade * (0.55 + 0.25 * Math.sin(vt / 180)); ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) { const a = (Math.PI / 3) * k + Math.PI / 6, px = x + Math.cos(a) * r * 1.3, py = y + Math.sin(a) * r * 1.3; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke(); ctx.globalAlpha = fade;
    }
    // Stunned: three stars circling overhead.
    if (u.stunUntil > b.tick) {
      const sy = (u.side === 'a' ? v.feet + (y - v.y) - r * 3.35 : y - r * 1.45);
      for (let k = 0; k < 3; k++) { const a = vt / 260 + k * 2.094, sx = x + Math.cos(a) * r * 0.5, syy = sy + Math.sin(a) * r * 0.14; star(sx, syy, Math.max(3, r * 0.13), Math.sin(a) > 0 ? '#fde68a' : '#c4b5fd'); }
    }
    if (u.rallyUntil > b.tick) { ctx.fillStyle = '#a78bfa'; ctx.font = `700 ${Math.round(r * 0.42)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('▲', x - r * 0.8, y - r * 0.75); }
    // Bars: hull, then energy for heroes.
    const bw = Math.max(40, r * 1.9), bh = Math.max(4, r * 0.13), bx = x - bw / 2;
    const by = u.side === 'a' ? v.feet + (y - v.y) - r * 3.2 - bh * 2.2 - 6 : y - r * 1.2 - bh - 8;
    v.hpShown += (u.hp - v.hpShown) * 0.12;
    ctx.fillStyle = '#020a14cc'; ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2 + (u.side === 'a' ? bh * 0.8 + 2 : 0));
    ctx.fillStyle = '#ffffff30'; ctx.fillRect(bx, by, bw * Math.max(0, v.hpShown / u.maxHp), bh);
    ctx.fillStyle = u.side === 'a' ? '#2dd4bf' : u.boss ? '#c084fc' : '#e05a8a';
    ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), bh);
    if (u.shield > 0) { ctx.fillStyle = '#ccfbf1'; ctx.fillRect(bx, by, bw * Math.min(1, u.shield / u.maxHp), bh * 0.4); }
    if (u.side === 'a') { ctx.fillStyle = u.energy >= 100 ? '#7ff3ff' : '#0ea5e9'; ctx.fillRect(bx, by + bh + 2, bw * (u.energy / 100), bh * 0.8); }
    if (u.boss) { ctx.fillStyle = '#e9d5ff'; ctx.font = `600 ${Math.max(10, Math.round(r * 0.22))}px var(--font-body, sans-serif)`; ctx.textAlign = 'center'; ctx.fillText(u.name, x, by - 4); }
    ctx.restore();
  }

  function frame() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const shake = vt - shakeAt < 380 ? shakeMag * (1 - (vt - shakeAt) / 380) : 0;
    if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    place();
    // Kelp and trench ridges swaying along the back of the battlefield.
    const back = H * HORIZON + 26;
    ctx.save(); ctx.lineCap = 'round';
    for (const kp of kelp) {
      // a wavy frond in a few segments, each swaying a little more than the one below, with leaf blades
      const bx = kp.x * W, len = H * kp.h, seg = 4;
      let px = bx, py = back + 4;
      ctx.strokeStyle = 'rgba(52,200,160,0.34)'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(px, py);
      const pts: [number, number][] = [];
      for (let q = 1; q <= seg; q++) { const f = q / seg; const nx = bx + Math.sin(vt / 1400 + kp.p + f * 2.2) * 7 * f; const ny = back + 4 - len * f; ctx.lineTo(nx, ny); pts.push([nx, ny]); px = nx; py = ny; }
      ctx.stroke();
      ctx.fillStyle = 'rgba(70,220,170,0.22)';
      ctx.beginPath(); pts.forEach(([lx, ly], q) => { const side = q % 2 ? 1 : -1; ctx.moveTo(lx, ly); ctx.quadraticCurveTo(lx + side * 7, ly - 4, lx + side * 10, ly + 1); ctx.quadraticCurveTo(lx + side * 5, ly + 3, lx, ly); }); ctx.fill();
    }
    ctx.restore();
    // Drifting motes and bubbles rising.
    for (const m of motes) {
      const rise = m.p % 4 === 0;
      const y = ((m.y * H - vt * (rise ? 0.03 : 0.008) * m.s) % H + H) % H, x = m.x * W + Math.sin(vt / 2200 + m.p) * 10;
      if (rise) { ctx.strokeStyle = '#d6f6ff44'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 1.5 + m.s * 1.6, 0, Math.PI * 2); ctx.stroke(); }
      else { ctx.fillStyle = m.p % 3 ? '#7ff3ff33' : '#b794ff2e'; ctx.beginPath(); ctx.arc(x, y, 1 + m.s, 0, Math.PI * 2); ctx.fill(); }
    }
    // Shield domes on the frontline: a glowing hex dome pulsing for ~1.4 s.
    for (let k = domes.length - 1; k >= 0; k--) {
      const [i, t0] = domes[k], p = (vt - t0) / 1400, v = vis[i];
      if (p > 1 || !b.units[i].alive) { domes.splice(k, 1); continue; }
      const R = v.r * 1.9 * (p < 0.15 ? 0.6 + p / 0.15 * 0.4 : 1), cy = v.feet - v.r * 1.3, a = (p < 0.15 ? p / 0.15 : 1) * (1 - Math.max(0, p - 0.75) / 0.25);
      ctx.save(); ctx.globalAlpha = a * (0.75 + 0.25 * Math.sin(vt / 120));
      ctx.beginPath();
      for (let q = 0; q <= 6; q++) { const ang = (Math.PI / 3) * q + Math.PI / 6, px = v.x + Math.cos(ang) * R, py = cy + Math.sin(ang) * R * 1.1; if (q) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.fillStyle = 'rgba(45,212,191,0.14)'; ctx.fill(); ctx.strokeStyle = '#5eead4'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.globalAlpha *= 0.5; ctx.lineWidth = 1;
      for (let q = 0; q < 3; q++) { const ang = (Math.PI / 3) * q + Math.PI / 6; ctx.beginPath(); ctx.moveTo(v.x + Math.cos(ang) * R, cy + Math.sin(ang) * R * 1.1); ctx.lineTo(v.x - Math.cos(ang) * R, cy - Math.sin(ang) * R * 1.1); ctx.stroke(); }
      ctx.restore();
    }
    for (const u of [...b.units].sort((a, c) => vis[a.i].feet - vis[c.i].feet)) drawUnit(u, vis[u.i]);
    // Melee slash arcs.
    for (let k = slashes.length - 1; k >= 0; k--) {
      const sl = slashes[k], p = (vt - sl.t0) / 170;
      if (p > 1) { slashes.splice(k, 1); continue; }
      if (p < 0) continue;
      ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round';
      const a0 = sl.dir > 0 ? -2.2 : -0.94, sweep = 1.6 * Math.min(1, p * 2.2) * sl.dir;
      ctx.lineWidth = 5 * (1 - p) + 1; ctx.beginPath(); ctx.arc(sl.x - sl.dir * sl.r * 0.3, sl.y, sl.r * 0.95, a0, a0 + sweep, sl.dir < 0); ctx.stroke();
      ctx.strokeStyle = sl.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sl.x - sl.dir * sl.r * 0.3, sl.y, sl.r * 1.08, a0, a0 + sweep, sl.dir < 0); ctx.stroke();
      ctx.restore();
    }
    // Anchor snares: a heavy glowing chain net snapped round the stunned target.
    for (let k = snares.length - 1; k >= 0; k--) {
      const [i, t0] = snares[k], p = (vt - t0) / 900, v = vis[i];
      if (p > 1) { snares.splice(k, 1); continue; }
      if (p < 0) continue;
      const R = v.r * (1.25 - Math.min(0.25, p * 1.2)), cy = b.units[i].side === 'a' ? v.feet - v.r * 1.4 : v.y;
      ctx.save(); ctx.globalAlpha = 1 - Math.max(0, p - 0.6) / 0.4; ctx.strokeStyle = '#c4b5fd'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(v.x, cy, R, R * 0.95, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = '#e9d5ff';
      for (let q = 0; q < 4; q++) { const ang = q * Math.PI / 4; ctx.beginPath(); ctx.moveTo(v.x + Math.cos(ang) * R, cy + Math.sin(ang) * R); ctx.lineTo(v.x - Math.cos(ang) * R, cy - Math.sin(ang) * R); ctx.stroke(); }
      ctx.restore();
    }
    // Particles: glow motes dissolving, bubbles rising, debris falling, crit sparks.
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = bits.length - 1; k >= 0; k--) {
      const q = bits[k], age = (vt - q.t0) / 1000, p = (vt - q.t0) / q.life;
      if (p > 1) { bits.splice(k, 1); continue; }
      if (p < 0) continue;
      const g = q.kind === 'debris' ? 260 : q.kind === 'bubble' ? -60 : 0, drag = q.kind === 'glow' ? 0.55 : 1;
      const x = q.x + q.vx * age * drag, y = q.y + q.vy * age * drag + 0.5 * g * age * age;
      ctx.globalAlpha = (1 - p) * (q.kind === 'bubble' ? 0.7 : 1);
      if (q.kind === 'bubble') { ctx.strokeStyle = q.color; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(x + Math.sin(age * 9 + k) * 2, y, q.r, 0, Math.PI * 2); ctx.stroke(); }
      else if (q.kind === 'spark') { ctx.strokeStyle = q.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - q.vx * 0.05, y - q.vy * 0.05); ctx.stroke(); }
      else { ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(x, y, q.r * (q.kind === 'glow' ? 1 - p * 0.5 : 1), 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
    for (let k = sparks.length - 1; k >= 0; k--) {
      const sp = sparks[k], p = (vt - sp.t0) / 320;
      if (p > 1) { sparks.splice(k, 1); continue; }
      if (p < 0) continue;
      ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = sp.color; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.shadowColor = sp.color; ctx.shadowBlur = 8;
      for (let q = 0; q < 6; q++) {
        const a = sp.a + q * (Math.PI / 3), d0 = 4 + p * 10, d1 = d0 + 6 * (1 - p);
        ctx.beginPath(); ctx.moveTo(sp.x + Math.cos(a) * d0, sp.y + Math.sin(a) * d0); ctx.lineTo(sp.x + Math.cos(a) * d1, sp.y + Math.sin(a) * d1); ctx.stroke();
      }
      ctx.restore();
    }
    // Shots.
    for (let k = shots.length - 1; k >= 0; k--) {
      const s = shots[k], p = (vt - s.t0) / s.dur;
      if (p < 0) continue;
      if (p > 1) { shots.splice(k, 1); continue; }
      ctx.save(); ctx.strokeStyle = s.color; ctx.lineCap = 'round'; ctx.shadowColor = s.color; ctx.shadowBlur = 12;
      if (s.kind === 'mini') {
        const hx = s.x1 + (s.x2 - s.x1) * p, hy = s.y1 + (s.y2 - s.y1) * p;
        ctx.shadowBlur = 0; ctx.lineWidth = s.w; ctx.beginPath(); ctx.moveTo(s.x1 + (s.x2 - s.x1) * Math.max(0, p - 0.2), s.y1 + (s.y2 - s.y1) * Math.max(0, p - 0.2)); ctx.lineTo(hx, hy); ctx.stroke();
      } else if (s.kind === 'chain') {
        // a heavy chain snapping out to the target: links along the line, then it holds and fades
        const reach = Math.min(1, p * 2.6), n = 12, ex = s.x1 + (s.x2 - s.x1) * reach, ey = s.y1 + (s.y2 - s.y1) * reach, ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        ctx.globalAlpha = 1 - Math.max(0, p - 0.7) / 0.3; ctx.lineWidth = 2.2; ctx.shadowBlur = 8;
        for (let q = 0; q < n; q++) { const f = q / n; if (f > reach) break; const lx = s.x1 + (ex - s.x1) * (f / Math.max(reach, 0.01)), ly = s.y1 + (ey - s.y1) * (f / Math.max(reach, 0.01)); ctx.beginPath(); ctx.ellipse(lx, ly, 5, 3, ang + (q % 2 ? 0 : Math.PI / 2), 0, Math.PI * 2); ctx.stroke(); }
      } else if (s.kind === 'bolt') {
        const hx = s.x1 + (s.x2 - s.x1) * p, hy = s.y1 + (s.y2 - s.y1) * p, tx = s.x1 + (s.x2 - s.x1) * Math.max(0, p - 0.3), ty = s.y1 + (s.y2 - s.y1) * Math.max(0, p - 0.3);
        // glowing trail of particles behind the head
        ctx.fillStyle = s.color; for (let q = 1; q <= 3; q++) { const f = Math.max(0, p - q * 0.09); ctx.globalAlpha = 0.5 * (1 - q / 4); ctx.beginPath(); ctx.arc(s.x1 + (s.x2 - s.x1) * f, s.y1 + (s.y2 - s.y1) * f + Math.sin(q * 2.3 + p * 20) * 2, s.w * 0.75, 0, Math.PI * 2); ctx.fill(); }
        ctx.globalAlpha = 1;
        ctx.lineWidth = s.w; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.lineWidth = s.w * 0.4; ctx.strokeStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo((tx + hx) / 2, (ty + hy) / 2); ctx.lineTo(hx, hy); ctx.stroke(); ctx.strokeStyle = s.color;
        // Harpoon head.
        const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1), hl = 4 + s.w * 1.6;
        ctx.fillStyle = '#e6f8ff'; ctx.beginPath(); ctx.moveTo(hx + Math.cos(ang) * hl, hy + Math.sin(ang) * hl);
        ctx.lineTo(hx + Math.cos(ang + 2.5) * hl * 0.7, hy + Math.sin(ang + 2.5) * hl * 0.7); ctx.lineTo(hx + Math.cos(ang - 2.5) * hl * 0.7, hy + Math.sin(ang - 2.5) * hl * 0.7); ctx.closePath(); ctx.fill();
      } else if (s.kind === 'beam') {
        ctx.globalAlpha = 1 - p; ctx.lineWidth = s.w * (1 - p * 0.6); ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
        ctx.lineWidth = s.w * 0.3; ctx.strokeStyle = '#e6f8ff'; ctx.stroke();
      } else {
        ctx.globalAlpha = 1 - p; ctx.lineWidth = s.w; ctx.beginPath(); ctx.moveTo(s.x1, s.y1);
        const n = 7;
        for (let q = 1; q < n; q++) { const f = q / n; ctx.lineTo(s.x1 + (s.x2 - s.x1) * f + (Math.random() - 0.5) * 18, s.y1 + (s.y2 - s.y1) * f + (Math.random() - 0.5) * 18); }
        ctx.lineTo(s.x2, s.y2); ctx.stroke();
      }
      ctx.restore();
    }
    for (let k = rings.length - 1; k >= 0; k--) {
      const g = rings[k], p = (vt - g.t0) / g.dur;
      if (p < 0) continue;
      if (p > 1) { rings.splice(k, 1); continue; }
      ctx.save(); ctx.globalAlpha = (1 - p) * 0.9; ctx.strokeStyle = g.color; ctx.lineWidth = g.w; ctx.shadowColor = g.color; ctx.shadowBlur = g.flat ? 0 : 14;
      const rr = g.r0 + (g.r1 - g.r0) * p;
      ctx.beginPath(); ctx.ellipse(g.x, g.y - (g.rise ?? 0) * p, rr, rr * (g.flat ?? 1), 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    for (let k = floats.length - 1; k >= 0; k--) {
      const f = floats[k], p = (vt - f.t0) / 950;
      if (p > 1) { floats.splice(k, 1); continue; }
      // pop up with a quick scale-bounce, then float and fade
      const sc = p < 0.12 ? 0.5 + (p / 0.12) * 0.85 : p < 0.25 ? 1.35 - ((p - 0.12) / 0.13) * 0.35 : 1;
      ctx.save(); ctx.globalAlpha = Math.min(1, (1 - p) * 1.8); ctx.fillStyle = f.color; ctx.strokeStyle = f.crit ? '#5a1d00' : '#020a14'; ctx.lineWidth = f.crit ? 5 : 4; ctx.lineJoin = 'round';
      ctx.font = `900 ${Math.round(f.size * sc)}px var(--font-display, sans-serif)`; ctx.textAlign = 'center';
      const y = f.y - (p < 0.25 ? p * 60 : 15 + (p - 0.25) * 40); ctx.strokeText(f.text, f.x, y); ctx.fillText(f.text, f.x, y); ctx.restore();
    }
  }

  // ---- HUD ----
  function hud() {
    const left = Math.max(0, Math.ceil((MAX_TICKS - b.tick) / TICKS_PER_SECOND));
    if (o.score) $<HTMLElement>('.xb-score').textContent = fmtNum(Math.round(b.dealt));
    $<HTMLElement>('.xb-timer').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    for (const btn of heroBtns) {
      const u = b.units[Number(btn.dataset.v)];
      btn.style.setProperty('--e', `${u.energy.toFixed(0)}%`);
      btn.classList.toggle('ready', u.alive && u.energy >= 100);
      btn.classList.toggle('dead', !u.alive);
      btn.classList.toggle('manual', !auto);
    }
  }

  // ---- Clock ----
  let acc = 0, last = performance.now(), raf = 0;
  const step = () => {
    if (auto) for (const u of allies) if (b.ready(u.i)) b.tap(u.i);
    onEvents(b.step());
  };
  function loop(now: number) {
    if (closed) return;
    const dt = Math.min(100, now - last); last = now;
    if (!ended) {
      vt += dt * speed; acc += dt * speed;
      let n = 0;
      while (acc >= TICK_MS && !b.done && n++ < 8) { acc -= TICK_MS; step(); }
      if (n) hud();
      if (b.done) finish();
    } else vt += dt;
    frame();
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  function skip() {
    if (b.done || ended) return;
    skipping = true; auto = true;
    while (!b.done) { for (const u of allies) if (b.ready(u.i)) b.tap(u.i); b.step(); }
    for (const v of vis) v.hpShown = 0;
    b.units.forEach((u, i) => { vis[i].hpShown = u.hp; if (!u.alive) vis[i].deadAt = vt - 1000; });
    hud();
    finish();
  }

  function finish() {
    if (ended) return;
    ended = true;
    const localWon = b.won;
    herald(o.score ? `${fmtNum(Math.round(b.dealt))} DAMAGE` : localWon ? (o.winHerald ?? 'VICTORY') : b.timeout ? 'OUT OF AIR' : 'THE SQUAD FELL BACK', localWon ? 'win' : 'loss');
    const res = $<HTMLDivElement>('.xb-result');
    // Straight to the result: the server's answer usually lands before anything needs showing; the "Recording" note
    // only appears if it takes longer than a moment.
    let answered = false;
    void o.submit(b.taps, b.dealt).then((r) => {
      answered = true;
      const show = () => { if (!closed) { res.hidden = false; showResult(r, localWon); } };
      const wait = Math.max(0, (skipping ? 120 : 650 / speed) - (performance.now() - endedAt));
      setTimeout(show, wait);
    });
    const endedAt = performance.now();
    setTimeout(() => { if (closed || answered || !res.hidden) return; res.hidden = false; res.innerHTML = `<div class="xb-panel"><span class="btn-spin" aria-hidden="true"></span> Recording the dive…</div>`; }, 1400);
  }

  function showResult(r: BattleOutcome, localWon: boolean) {
    const res = $<HTMLDivElement>('.xb-result');
    const back = esc(o.backLabel ?? 'Back');
    if (!r.ok) {
      res.innerHTML = `<div class="xb-panel loss"><h2>Not recorded</h2><p class="meta">${esc(r.reason ?? 'Try again in a moment.')}</p>
        <div class="xb-acts"><button class="btn ghost" data-xb="close">${back}</button><button class="btn glow" data-xb="retry">Retry</button></div></div>`;
      return;
    }
    const won = !!r.won;
    const tut = won ? o.nextStep?.() ?? null : null;
    const alive = allies.filter((u) => u.alive).length;
    const lines = r.lines ?? (o.score ? [] : won ? [`${alive}/${allies.length} heroes standing · ${(b.tick / TICKS_PER_SECOND).toFixed(1)} s`] : [`${b.timeout ? 'Ninety seconds passed and the air ran out.' : 'The squad was pushed back.'}`]);
    const retry = r.retry === false ? '' : `<button class="btn${r.next ? ' ghost' : ' glow'}" data-xb="retry">${esc(r.retry ?? (won ? 'Replay' : 'Retry'))}</button>`;
    res.innerHTML = `<div class="xb-panel ${won ? 'win' : 'loss'}">
      <h2>${esc(r.title ?? (won ? 'Victory' : 'Defeat'))}</h2><p class="xb-sub">${esc(st.label)} · ${esc(st.name)}${st.depth ? ` · ${esc(st.depth)}` : ''}</p>
      ${lines.map((l) => `<p class="meta">${esc(l)}</p>`).join('')}
      ${!o.score && won !== localWon ? '<p class="meta">The server\'s replay decided this result.</p>' : ''}
      ${r.grants?.length ? `<div class="meta">${esc(r.grantsLabel ?? 'Rewards')}</div>${rewardCells(r.grants)}` : ''}
      ${r.hint || r.stronger ? `<div class="xb-hint"><b>Get Stronger</b>${r.hint ? '<p class="meta">This one has held twice. Grow stronger: nothing is ever locked.</p>' : ''}
        <div class="xb-acts xb-stronger"><button class="btn sm" data-xb="go" data-act="tab" data-v="heroes">Upgrade Heroes</button><button class="btn sm" data-xb="go" data-act="xmode" data-v="rig">Pressure Rig</button><button class="btn sm" data-xb="go" data-act="tab" data-v="research">Research</button></div></div>` : ''}
      <div class="xb-acts"><button class="btn ghost" data-xb="close">${back}</button>${retry}${r.next ? `<button class="btn${tut ? ' ghost' : ' glow'}" data-xb="next">${esc(r.next)}</button>` : ''}</div>${tut ? `<button class="btn glow tut-target xb-tut" data-xb="go" data-act="questgo" data-v="">${esc(tut)} ➜</button>` : ''}</div>`;
  }

  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    root.remove();
    setBattleAudio(false);
    if (open?.close === close) open = null;
    o.closed();
  }
  open = { close };

  root.addEventListener('click', (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-xb]');
    if (!t) return;
    const k = t.dataset.xb;
    if (k === 'speed') { speed = speed === 1 ? 2 : 1; localStorage.setItem(SPEED_KEY, String(speed)); t.textContent = `${speed}x`; }
    else if (k === 'auto') { auto = !auto; o.setManual(!auto); t.textContent = auto ? 'Auto' : 'Manual'; t.classList.toggle('on', auto); hud(); }
    else if (k === 'skip') skip();
    else if (k === 'skipinfo') herald(esc(o.skipLocked ?? ''), 'foe');
    else if (k === 'exit') { if (ended || confirm('Retreat? This fight will not count.')) close(); }
    else if (k === 'ult') { const i = Number(t.dataset.v); if (!auto && b.ready(i)) { b.tap(i); t.classList.add('tapped'); setTimeout(() => t.classList.remove('tapped'), 300); } }
    else if (k === 'close') close();
    else if (k === 'retry') { close(); o.retry(); }
    else if (k === 'next') { close(); o.next(); }
    else if (k === 'go') { const act = t.dataset.act ?? '', v = t.dataset.v ?? ''; close(); o.act(act, v); }
  });
}
