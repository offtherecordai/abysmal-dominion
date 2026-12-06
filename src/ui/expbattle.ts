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
import { TICKS_PER_SECOND, MAX_TICKS } from '../data/sublevel';
import { HERO_BY_ID } from '../data/heroes';
import type { TroopClass } from '../data/troops';
import type { BattleEvent, ExpBattle, Tap, Unit } from '../core/expsim';
import { fmtNum } from '../core/format';
import type { Grant } from '../monetization/catalog';
import { setBattleAudio } from '../platform/audio';
import { paintSeabed } from './crucible';
import { CLASS_COLOR, RARITY_COLOR, TROOP_ART, heroShort } from './art';
import { chips } from './common';
import { esc, sprite } from './html';

/** What the game decided, and what the result panel shows. */
export interface BattleOutcome {
  ok: boolean; won?: boolean; reason?: string;
  /** Panel heading (default Victory / Defeat) and extra lines under it. */
  title?: string; lines?: string[];
  grants?: Grant[]; grantsLabel?: string;
  /** Show the "Upgrade your squad" suggestions. */
  hint?: boolean;
  /** Label of a forward button (next stage, next node); no button when missing. */
  next?: string;
  /** Label of the retry button; false hides it. */
  retry?: string | false;
}
export interface ExpBattleOpts {
  battle: ExpBattle;
  head: { label: string; name: string; hue: number; seed: number; /** Depth and pressure readout (Sub-Level Push). */ depth?: string };
  /** The banner over a won fight (default VICTORY). */
  winBanner?: string;
  /** Score attack: a live damage counter, and the timer is the goal. */
  score?: boolean;
  /** Skip is offered once the squad has 125% of the recommended power (and always in a score attack). */
  canSkip: boolean;
  /** The player chose Manual last time. */
  manual: boolean;
  /** Label of the button that closes the result panel. */
  backLabel?: string;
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

interface Vis { x: number; y: number; r: number; lungeAt: number; lungeTo: [number, number] | null; flashAt: number; deadAt: number; hpShown: number; img?: HTMLImageElement; esc?: HTMLImageElement }
interface Shot { kind: 'bolt' | 'beam' | 'arc'; x1: number; y1: number; x2: number; y2: number; t0: number; dur: number; color: string; w: number }
interface Ring { x: number; y: number; t0: number; dur: number; r0: number; r1: number; color: string; w: number }
interface Float { x: number; y: number; text: string; color: string; size: number; t0: number }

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
        ${o.canSkip ? '<button data-xb="skip">Skip ⏭</button>' : ''}<button data-xb="exit" aria-label="Retreat">✕</button></div></div>
    <div class="xb-banner" aria-live="polite"></div>
    <div class="xb-heroes">${allies.map((u) => {
      const h = HERO_BY_ID[u.id];
      return `<button class="xb-h" data-xb="ult" data-v="${u.i}" style="--rc:${h ? RARITY_COLOR[h.rarity] : '#38d6ff'}"><span class="xb-hring"><img src="${sprite(u.sprite)}" alt="" draggable="false"></span><small>${esc(heroShort(u.id))}</small><em>${esc(u.ult?.name ?? '')}</em></button>`;
    }).join('')}</div>
    <div class="xb-result" hidden></div>`;
  document.body.appendChild(root);
  setBattleAudio(true);
  const bg = root.querySelector<HTMLCanvasElement>('.xb-bg')!, cv = root.querySelector<HTMLCanvasElement>('.xb-cv')!;
  const ctx = cv.getContext('2d')!;
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const heroBtns = [...root.querySelectorAll<HTMLButtonElement>('.xb-h')];

  // ---- Layout ----
  let W = 0, H = 0, dpr = 1;
  const vis: Vis[] = b.units.map((u) => ({ x: 0, y: 0, r: 30, lungeAt: -1e9, lungeTo: null, flashAt: -1e9, deadAt: 0, hpShown: u.maxHp, img: img(u.sprite), esc: u.escort ? img(TROOP_ART[u.escort.cls]) : undefined }));
  function layout() {
    W = root.clientWidth; H = root.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    paintSeabed(bg, W, H, st.hue, st.seed);
    const top0 = Math.min(110, H * 0.14), bottom = Math.min(130, H * 0.17);
    // On a tall phone the two lines would sit far apart: keep the field no taller than it is wide, centred.
    const room = H - top0 - bottom, ah = Math.min(room, W * 1.15), top = top0 + (room - ah) / 2;
    const r = Math.max(18, Math.min(W * 0.075, ah * 0.085, 46));
    const col = { aBack: 0.14, aFront: 0.35, eFront: 0.65, eBack: 0.86 };
    for (const u of b.units) {
      const front = u.slot < 2;
      const fx = u.side === 'a' ? (front ? col.aFront : col.aBack) : (front ? col.eFront : col.eBack);
      const rows = front ? [0.36, 0.66] : [0.2, 0.5, 0.8];
      const ry = rows[front ? u.slot : u.slot - 2] ?? 0.5;
      const v = vis[u.i];
      v.x = W * fx; v.y = top + ah * ry; v.r = u.boss === 'boss' ? r * 1.9 : u.boss === 'guard' ? r * 1.35 : r;
      if (u.side === 'e' && u.boss === 'boss') { v.x = W * 0.74; v.y = top + ah * 0.5; }
    }
  }
  layout();
  const onResize = () => layout();
  window.addEventListener('resize', onResize);

  // ---- FX ----
  let vt = 0; // visual clock (ms), runs at battle speed
  const shots: Shot[] = [], rings: Ring[] = [], floats: Float[] = [];
  let shakeAt = -1e9, shakeMag = 0;
  const motes = Array.from({ length: 46 }, (_, i) => ({ x: (i * 97) % 100 / 100, y: (i * 61) % 100 / 100, s: 0.4 + ((i * 37) % 10) / 10, p: i }));
  const center = (i: number): [number, number] => { const v = vis[i]; return [v.x, v.y]; };
  const float = (i: number, text: string, color: string, size = 15) => { const [x, y] = center(i); floats.push({ x: x + (Math.random() - 0.5) * vis[i].r, y: y - vis[i].r * 0.6, text, color, size, t0: vt }); };
  const banner = (text: string, cls = '') => {
    const el = $<HTMLDivElement>('.xb-banner');
    const n = document.createElement('div'); n.className = `xb-bn ${cls}`; n.innerHTML = text; el.appendChild(n);
    setTimeout(() => n.remove(), 1500 / speed + 300);
  };

  function onEvents(ev: BattleEvent[]) {
    for (const e of ev) {
      switch (e.k) {
        case 'hit': {
          const a = b.units[e.a], va = vis[e.a], [tx, ty] = center(e.t);
          if (a.cls === 'rifleman') shots.push({ kind: 'bolt', x1: va.x, y1: va.y, x2: tx, y2: ty, t0: vt, dur: 220, color: a.side === 'a' ? '#7ff3ff' : '#c4b5fd', w: 2 });
          else { va.lungeAt = vt; va.lungeTo = [tx, ty]; }
          vis[e.t].flashAt = vt + (a.cls === 'rifleman' ? 200 : 120);
          float(e.t, `${e.crit ? '✦' : ''}${fmtNum(e.dmg + e.shield)}`, e.crit ? '#d8b4fe' : e.adv > 0 ? '#7ff3ff' : '#e6f8ff', e.crit ? 19 : 14);
          break;
        }
        case 'dmg': {
          vis[e.t].flashAt = vt;
          float(e.t, `${e.crit ? '✦' : ''}${fmtNum(e.dmg + e.shield)}`, e.src === 'thorns' ? '#93c5fd' : e.crit ? '#d8b4fe' : '#bfefff', e.crit ? 20 : 16);
          break;
        }
        case 'heal': float(e.t, `+${fmtNum(e.amt)}`, '#4fe3a0', 15); rings.push({ ...xy(e.t), t0: vt, dur: 500, r0: vis[e.t].r * 0.6, r1: vis[e.t].r * 1.4, color: '#4fe3a0', w: 2 }); break;
        case 'shield': float(e.t, `⬡${fmtNum(e.amt)}`, '#5eead4', 13); break;
        case 'stun': float(e.t, '⚡ STUN', '#c4b5fd', 13); break;
        case 'rally': break;
        case 'die': vis[e.u].deadAt = vt; break;
        case 'ult': ultFx(e); break;
        case 'end': break;
      }
    }
  }
  const xy = (i: number) => ({ x: vis[i].x, y: vis[i].y });

  function ultFx(e: Extract<BattleEvent, { k: 'ult' }>) {
    const u = b.units[e.a], v = vis[e.a], color = ULT_COLOR[e.kind] ?? '#38d6ff';
    rings.push({ x: v.x, y: v.y, t0: vt, dur: 450, r0: v.r, r1: v.r * 1.9, color, w: 4 });
    if (u.side === 'a') banner(`<b>${esc(heroShort(u.id))}</b> · ${esc(u.ult?.name ?? '')}`, `k-${e.kind}`);
    else banner(`<b>${esc(u.name)}</b> · ${u.boss === 'boss' ? 'Abyssal Slam' : 'Crushing Sweep'}`, 'foe');
    switch (e.kind) {
      case 'shockwave': for (let k = 0; k < 3; k++) rings.push({ x: v.x, y: v.y, t0: vt + k * 110, dur: 700, r0: v.r, r1: W * 0.75, color, w: 3 - k * 0.6 }); break;
      case 'slam': shakeAt = vt; shakeMag = u.boss === 'boss' ? 9 : 5; for (let k = 0; k < 2; k++) rings.push({ x: v.x, y: v.y, t0: vt + k * 140, dur: 650, r0: v.r, r1: W * 0.7, color, w: 4 }); break;
      case 'shield': for (const t of e.t) rings.push({ ...xy(t), t0: vt, dur: 600, r0: vis[t].r * 1.6, r1: vis[t].r * 1.25, color, w: 3 }); break;
      case 'repair': for (const t of e.t) rings.push({ ...xy(t), t0: vt, dur: 700, r0: vis[t].r * 0.4, r1: vis[t].r * 1.7, color, w: 3 }); break;
      case 'rally': for (const t of e.t) rings.push({ ...xy(t), t0: vt, dur: 600, r0: vis[t].r * 1.2, r1: vis[t].r * 2, color, w: 2 }); break;
      case 'barrage': e.t.forEach((t, k) => shots.push({ kind: 'bolt', x1: v.x, y1: v.y - v.r * 0.3, x2: vis[t].x, y2: vis[t].y, t0: vt + k * 90, dur: 260, color, w: 3 })); break;
      case 'pierce': for (const t of e.t) shots.push({ kind: 'beam', x1: v.x, y1: v.y, x2: vis[t].x, y2: vis[t].y, t0: vt, dur: 520, color, w: 9 }); break;
      case 'stun': for (const t of e.t) shots.push({ kind: 'arc', x1: v.x, y1: v.y, x2: vis[t].x, y2: vis[t].y, t0: vt, dur: 480, color, w: 2.5 }); break;
    }
  }

  // ---- Drawing ----
  function drawUnit(u: Unit, v: Vis) {
    const dead = !u.alive;
    const fade = dead ? Math.max(0, 1 - (vt - v.deadAt) / 700) : 1;
    if (fade <= 0) return;
    let x = v.x, y = v.y;
    if (v.lungeTo && vt - v.lungeAt < 260) {
      const p = (vt - v.lungeAt) / 260, k = Math.sin(p * Math.PI) * 0.28;
      x += (v.lungeTo[0] - v.x) * k; y += (v.lungeTo[1] - v.y) * k;
    }
    const bob = Math.sin((vt / 900 + u.i) * 1.3) * 2.2;
    y += bob + (dead ? (vt - v.deadAt) / 25 : 0);
    ctx.save();
    ctx.globalAlpha = fade;
    const r = v.r;
    const flash = vt >= v.flashAt && vt - v.flashAt < 140;
    if (u.side === 'a') {
      // Escort subs trailing the hero.
      if (v.esc?.complete && v.esc.naturalWidth && u.escort?.n) {
        const n = Math.min(3, Math.max(1, Math.ceil(u.escort.n / 40)));
        for (let k = 0; k < n; k++) {
          const ex = x - r * (1.15 + k * 0.42), ey = y + r * (k % 2 ? 0.55 : -0.35) + Math.sin(vt / 700 + k) * 1.5, es = r * 0.95;
          ctx.globalAlpha = fade * 0.85;
          ctx.drawImage(v.esc, ex - es / 2, ey - es / 2, es, es * (v.esc.naturalHeight / v.esc.naturalWidth));
        }
        ctx.globalAlpha = fade;
      }
      const rc = HERO_BY_ID[u.id] ? RARITY_COLOR[HERO_BY_ID[u.id].rarity] : '#38d6ff';
      ctx.shadowColor = u.energy >= 100 ? '#7ff3ff' : rc; ctx.shadowBlur = u.energy >= 100 ? 22 : 10;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#06162a'; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 2, 0, Math.PI * 2); ctx.clip();
      if (v.img?.complete && v.img.naturalWidth) {
        const iw = v.img.naturalWidth, ih = v.img.naturalHeight, side = Math.min(iw, ih);
        ctx.drawImage(v.img, (iw - side) / 2, Math.max(0, (ih - side) * 0.15), side, side, x - r, y - r, r * 2, r * 2);
      }
      if (flash) { ctx.fillStyle = '#ffffff88'; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
      if (u.stunUntil > b.tick) { ctx.fillStyle = '#7c3aed55'; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
      ctx.restore();
      ctx.lineWidth = 2.5; ctx.strokeStyle = rc; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      // Class pip.
      ctx.beginPath(); ctx.arc(x + r * 0.72, y + r * 0.72, r * 0.24, 0, Math.PI * 2); ctx.fillStyle = CLASS_COLOR[u.cls as TroopClass]; ctx.fill(); ctx.strokeStyle = '#02101e'; ctx.lineWidth = 1.5; ctx.stroke();
    } else {
      const im = v.img;
      const size = r * 2.3;
      if (flash) { ctx.shadowColor = '#e6f8ff'; ctx.shadowBlur = 24; }
      else if (u.boss) { ctx.shadowColor = u.boss === 'boss' ? '#a855f7' : '#38bdf8'; ctx.shadowBlur = 18; }
      if (im?.complete && im.naturalWidth) {
        const ar = im.naturalWidth / im.naturalHeight, w = ar >= 1 ? size : size * ar, h = ar >= 1 ? size / ar : size;
        ctx.drawImage(im, x - w / 2, y - h / 2, w, h);
      } else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#1e1b4b'; ctx.fill(); }
      ctx.shadowBlur = 0;
      if (u.stunUntil > b.tick) { ctx.fillStyle = '#c4b5fd'; ctx.font = `700 ${Math.round(r * 0.5)}px var(--font-display, sans-serif)`; ctx.textAlign = 'center'; ctx.fillText('⚡', x, y - r * 1.15); }
    }
    // Shield bubble.
    if (u.shield > 0) {
      ctx.strokeStyle = '#5eead4'; ctx.globalAlpha = fade * (0.55 + 0.25 * Math.sin(vt / 180)); ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) { const a = (Math.PI / 3) * k + Math.PI / 6, px = x + Math.cos(a) * r * 1.3, py = y + Math.sin(a) * r * 1.3; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke(); ctx.globalAlpha = fade;
    }
    if (u.rallyUntil > b.tick) { ctx.fillStyle = '#a78bfa'; ctx.font = `700 ${Math.round(r * 0.42)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('▲', x - r * 0.8, y - r * 0.75); }
    // Bars: hull, then energy for heroes.
    const bw = Math.max(46, r * 2.1), bh = Math.max(4, r * 0.14), bx = x - bw / 2, by = y + (u.side === 'a' ? r + 6 : r * 1.05 + 4);
    v.hpShown += (u.hp - v.hpShown) * 0.12;
    ctx.fillStyle = '#020a14cc'; ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2 + (u.side === 'a' ? bh * 0.8 + 2 : 0));
    ctx.fillStyle = '#ffffff30'; ctx.fillRect(bx, by, bw * Math.max(0, v.hpShown / u.maxHp), bh);
    ctx.fillStyle = u.side === 'a' ? '#2dd4bf' : u.boss ? '#c084fc' : '#e05a8a';
    ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), bh);
    if (u.shield > 0) { ctx.fillStyle = '#ccfbf1'; ctx.fillRect(bx, by, bw * Math.min(1, u.shield / u.maxHp), bh * 0.4); }
    if (u.side === 'a') { ctx.fillStyle = u.energy >= 100 ? '#7ff3ff' : '#0ea5e9'; ctx.fillRect(bx, by + bh + 2, bw * (u.energy / 100), bh * 0.8); }
    if (u.boss) { ctx.fillStyle = '#e9d5ff'; ctx.font = `600 ${Math.max(10, Math.round(r * 0.22))}px var(--font-body, sans-serif)`; ctx.textAlign = 'center'; ctx.fillText(u.name, x, by + bh + 13); }
    ctx.restore();
  }

  function frame() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const shake = vt - shakeAt < 380 ? shakeMag * (1 - (vt - shakeAt) / 380) : 0;
    if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    // Drifting motes.
    for (const m of motes) {
      const y = ((m.y * H - vt * 0.008 * m.s) % H + H) % H, x = m.x * W + Math.sin(vt / 2200 + m.p) * 10;
      ctx.fillStyle = m.p % 3 ? '#7ff3ff22' : '#b794ff22'; ctx.beginPath(); ctx.arc(x, y, 1 + m.s, 0, Math.PI * 2); ctx.fill();
    }
    for (const u of b.units) drawUnit(u, vis[u.i]);
    // Shots.
    for (let k = shots.length - 1; k >= 0; k--) {
      const s = shots[k], p = (vt - s.t0) / s.dur;
      if (p < 0) continue;
      if (p > 1) { shots.splice(k, 1); continue; }
      ctx.save(); ctx.strokeStyle = s.color; ctx.lineCap = 'round'; ctx.shadowColor = s.color; ctx.shadowBlur = 12;
      if (s.kind === 'bolt') {
        const hx = s.x1 + (s.x2 - s.x1) * p, hy = s.y1 + (s.y2 - s.y1) * p, tx = s.x1 + (s.x2 - s.x1) * Math.max(0, p - 0.25), ty = s.y1 + (s.y2 - s.y1) * Math.max(0, p - 0.25);
        ctx.lineWidth = s.w; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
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
      ctx.save(); ctx.globalAlpha = (1 - p) * 0.9; ctx.strokeStyle = g.color; ctx.lineWidth = g.w; ctx.shadowColor = g.color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r0 + (g.r1 - g.r0) * p, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    for (let k = floats.length - 1; k >= 0; k--) {
      const f = floats[k], p = (vt - f.t0) / 900;
      if (p > 1) { floats.splice(k, 1); continue; }
      ctx.save(); ctx.globalAlpha = Math.min(1, (1 - p) * 1.6); ctx.fillStyle = f.color; ctx.strokeStyle = '#020a14'; ctx.lineWidth = 3;
      ctx.font = `700 ${f.size}px var(--font-display, sans-serif)`; ctx.textAlign = 'center';
      const y = f.y - p * 34; ctx.strokeText(f.text, f.x, y); ctx.fillText(f.text, f.x, y); ctx.restore();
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
    banner(o.score ? `${fmtNum(Math.round(b.dealt))} DAMAGE` : localWon ? (o.winBanner ?? 'VICTORY') : b.timeout ? 'OUT OF AIR' : 'THE SQUAD FELL BACK', localWon ? 'win' : 'loss');
    const res = $<HTMLDivElement>('.xb-result');
    setTimeout(() => {
      if (closed) return;
      res.hidden = false;
      res.innerHTML = `<div class="xb-panel"><span class="btn-spin" aria-hidden="true"></span> Recording the dive…</div>`;
      void o.submit(b.taps, b.dealt).then((r) => { if (!closed) showResult(r, localWon); });
    }, skipping ? 150 : 1100 / speed);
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
    const alive = allies.filter((u) => u.alive).length;
    const lines = r.lines ?? (o.score ? [] : won ? [`${alive}/${allies.length} heroes standing · ${(b.tick / TICKS_PER_SECOND).toFixed(1)} s`] : [`${b.timeout ? 'Ninety seconds passed and the air ran out.' : 'The squad was pushed back.'}`]);
    const retry = r.retry === false ? '' : `<button class="btn${r.next ? ' ghost' : ' glow'}" data-xb="retry">${esc(r.retry ?? (won ? 'Replay' : 'Retry'))}</button>`;
    res.innerHTML = `<div class="xb-panel ${won ? 'win' : 'loss'}">
      <h2>${esc(r.title ?? (won ? 'Victory' : 'Defeat'))}</h2><p class="xb-sub">${esc(st.label)} · ${esc(st.name)}${st.depth ? ` · ${esc(st.depth)}` : ''}</p>
      ${lines.map((l) => `<p class="meta">${esc(l)}</p>`).join('')}
      ${!o.score && won !== localWon ? '<p class="meta">The server\'s replay decided this result.</p>' : ''}
      ${r.grants?.length ? `<div class="meta">${esc(r.grantsLabel ?? 'Rewards')}</div>${chips(r.grants)}` : ''}
      ${r.hint ? `<div class="xb-hint"><b>Upgrade your squad</b><p class="meta">This one has held twice. Grow stronger: nothing is ever locked.</p>
        <div class="xb-acts"><button class="btn sm" data-xb="go" data-act="tab" data-v="heroes">Level heroes &amp; gear</button><button class="btn sm ghost" data-xb="go" data-act="xpanel" data-v="skills">Sortie Skills</button><button class="btn sm ghost" data-xb="go" data-act="xstrike" data-v="">Trench Strike Bundle</button></div></div>` : ''}
      <div class="xb-acts"><button class="btn ghost" data-xb="close">${back}</button>${retry}${r.next ? `<button class="btn glow" data-xb="next">${esc(r.next)}</button>` : ''}</div></div>`;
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
    else if (k === 'exit') { if (ended || confirm('Retreat? This fight will not count.')) close(); }
    else if (k === 'ult') { const i = Number(t.dataset.v); if (!auto && b.ready(i)) { b.tap(i); t.classList.add('tapped'); setTimeout(() => t.classList.remove('tapped'), 300); } }
    else if (k === 'close') close();
    else if (k === 'retry') { close(); o.retry(); }
    else if (k === 'next') { close(); o.next(); }
    else if (k === 'go') { const act = t.dataset.act ?? '', v = t.dataset.v ?? ''; close(); o.act(act, v); }
  });
}
