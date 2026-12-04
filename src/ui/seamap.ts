import { SEA_MONSTERS, type SeaMonsterDef } from '../data/content';
import type { GameState, March } from '../core/state';
import { SCAN_COST, SCAN_SECONDS, SWEEP_COST, chargeCap, chargeTimers } from '../core/economy';
import { fmtClock, fmtEta } from '../core/format';
import { homeTile, tileById, type Tile, type WorldState } from '../core/world';
import type { IntelContact } from '../core/intel';
import { NODE_NAME, type ResourceNode } from '../core/gather';
import { BEACON_ART, KRAKEN_ART, hasArt, monsterArt, nodeSvg } from './art';
import { esc, sprite } from './html';

/**
 * Open-ocean Trench Map: one continuous deep-sea floor, several screens across, that the player
 * drags and zooms. Locations, Leviathans and Trench Krakens stand on the seabed as free objects (no grid).
 *
 * Outside the light the abyss is deep midnight water: a near-opaque navy darkness canvas (#030a14 → #071729,
 * with slow depth variation) sits ABOVE every rival dome, Leviathan, Trench Kraken, vent and ruin, with
 * marine snow drifting over it. No fog: only a trace of the seafloor shows through.
 * Targets in the dark are completely invisible: no silhouette, nameplate or faction ring. They appear only
 * while the Searchlight cone is on them (feathered so it brightens the water smoothly) or for a moment after
 * a SWEEP pulse ring washes over them. A revealed contact gets a cyan target ring (no callouts); the first reveal logs it; the radar
 * in the HUD keeps the sonar memory, so the map itself stays dark. Light a target again to inspect or attack.
 *
 * The Searchlight runs on Charge (GameState.charge), like stamina: +1 every 5 minutes up to the cap, with
 * fixed costs and no drain. A Scan (10) lights an aimable beam for an 18-second window; a SWEEP (20) sends a
 * 360° pulse ring that reveals everything nearby. Both are spent through the `searchlight` command, so the
 * server keeps the same pool. Battery Cells, Heavy Packs and Crystal Refills top it up.
 */

// ---------------- Layout ----------------
/** World units between neighbouring map cells (cells only place things; they are never drawn). */
const CELL = 290;
const PAD = 170;
export const worldSize = (w: WorldState) => w.size * CELL + PAD * 2;

/** Stable 0..1 pseudo-random number from a string, so placement never changes between renders. */
function hash01(key: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Where a tile sits on the seafloor: its cell centre, nudged so locations don't line up in rows. */
export function tilePos(t: Tile): { x: number; y: number } {
  const j = t.kind === 'sanctum' ? 0 : CELL * 0.3;
  return {
    x: PAD + (t.x + 0.5) * CELL + (hash01(t.id, 1) - 0.5) * 2 * j,
    y: PAD + (t.y + 0.5) * CELL + (hash01(t.id, 2) - 0.5) * 2 * j,
  };
}

/** Where each Leviathan roams (weak ones close to your dome) and where the Trench Krakens lurk (deep out; the Colossus by the Sanctum). */
const SPAWNS: Record<string, { count: number; near: 'home' | 'sanctum'; min: number; max: number }> = {
  eel1: { count: 3, near: 'home', min: 1, max: 3.3 },
  crab3: { count: 3, near: 'home', min: 2, max: 4.6 },
  angler4: { count: 2, near: 'home', min: 2.5, max: 5.5 },
  wyrm5: { count: 2, near: 'home', min: 3, max: 6.5 },
  lev6: { count: 2, near: 'home', min: 3, max: 6.5 },
  sentinel: { count: 2, near: 'home', min: 4, max: 9 },
  colossus: { count: 1, near: 'sanctum', min: 0.9, max: 2.2 },
};
export interface MonsterSpawn { key: string; def: SeaMonsterDef; x: number; y: number }

export function monsterSpawns(w: WorldState): MonsterSpawn[] {
  const home = homeTile(w), sanctum = w.tiles.find((t) => t.kind === 'sanctum') ?? home;
  const open = w.tiles.filter((t) => t.kind === 'trench');
  const used: Tile[] = [];
  const out: MonsterSpawn[] = [];
  for (const def of SEA_MONSTERS) {
    const sp = SPAWNS[def.id] ?? { count: 1, near: 'home', min: 2, max: 6 };
    const anchor = sp.near === 'home' ? home : sanctum;
    const pool = open.filter((t) => !used.includes(t)).sort((a, b) => hash01(def.id + a.id, 11) - hash01(def.id + b.id, 11));
    const dist = (t: Tile) => Math.hypot(t.x - anchor.x, t.y - anchor.y);
    const picks: Tile[] = [];
    const apart = (t: Tile) => [...used, ...picks].every((u) => Math.hypot(u.x - t.x, u.y - t.y) >= 1.4);
    for (const t of pool) if (picks.length < sp.count && dist(t) >= sp.min && dist(t) <= sp.max && apart(t)) picks.push(t);
    for (const t of [...pool].sort((a, b) => dist(a) - dist(b))) if (picks.length < sp.count && !picks.includes(t) && apart(t)) picks.push(t);
    picks.forEach((t, i) => {
      used.push(t);
      const p = tilePos(t);
      out.push({ key: `monster:${def.id}:${i}`, def, x: p.x, y: p.y });
    });
  }
  return out;
}

// ---------------- Sonar Radar Intel contacts ----------------
/** Where an Intel contact sits: beside its open-trench tile, offset so it never stacks on a roaming Leviathan there. */
export function intelPos(w: WorldState, c: IntelContact): { x: number; y: number } | null {
  const t = tileById(w, c.tileId); if (!t) return null;
  const p = tilePos(t), a = hash01(c.id, 31) * Math.PI * 2;
  return { x: p.x + Math.cos(a) * CELL * 0.36, y: p.y + Math.sin(a) * CELL * 0.3 };
}
/** Contacts the radar has pointed out this session: they stay visible with their target ring. */
const located = new Set<string>();
let pendingFocus: { x: number; y: number } | null = null;
/** From the Sonar Radar: pan the camera onto a contact (now, or on the next map render) and keep it lit. No Charge is spent. */
export function locateIntel(s: GameState, id: string) {
  const c = s.intel.contacts.find((x) => x.id === id); if (!c) return;
  const p = intelPos(s.world, c); if (!p) return;
  located.add(id); beam.used = true; // the dark-map hint has done its job
  pendingFocus = p;
  if (viewport() && cam.ready) { focus(p.x, p.y); pendingFocus = null; }
}
/** Where a resource node sits: beside its trench tile, on the opposite side from intel contacts. */
export function nodePos(w: WorldState, n: ResourceNode): { x: number; y: number } | null {
  const t = tileById(w, n.tileId); if (!t) return null;
  const p = tilePos(t), a = hash01(n.id, 41) * Math.PI * 2;
  return { x: p.x + Math.cos(a) * CELL * 0.3, y: p.y + Math.sin(a) * CELL * 0.26 };
}
/** From the gathering list: pan to a node and keep it lit. */
export function locateNode(s: GameState, id: string) {
  const n = s.gather?.nodes.find((x) => x.id === id); if (!n) return;
  const p = nodePos(s.world, n); if (!p) return;
  located.add(`node:${id}`); beam.used = true;
  pendingFocus = p;
  if (viewport() && cam.ready) { focus(p.x, p.y); pendingFocus = null; }
}
/** Art for a sonar contact (painted drop-in art when present); shared with the radar modal. */
export const INTEL_ART = (c: IntelContact) => {
  if (c.kind === 'kraken' && hasArt(KRAKEN_ART)) return KRAKEN_ART;
  if (c.monsterId) { const m = SEA_MONSTERS.find((x) => x.id === c.monsterId); return m ? monsterArt(m) : 'beast_eel'; }
  if (c.kind === 'rescue') return hasArt(BEACON_ART) ? BEACON_ART : 'map_sub_salvage';
  return c.rarity === 'epic' ? 'map_vent' : 'map_ruin';
};

/** Raids on other commanders are not map locations: their subs head for a stable spot out in open water. */
function offMapPos(w: WorldState, id: string, from: { x: number; y: number }) {
  const size = worldSize(w);
  const ang = hash01(id, 3) * Math.PI * 2, dist = 500 + hash01(id, 4) * 500;
  const clamp = (v: number) => Math.max(PAD, Math.min(size - PAD, v));
  return { x: clamp(from.x + Math.cos(ang) * dist), y: clamp(from.y + Math.sin(ang) * dist) };
}

const ART: Partial<Record<Tile['kind'], { key: string; w: number }>> = {
  vent: { key: 'map_vent', w: 96 },
  ruin: { key: 'map_ruin', w: 128 },
  sanctum: { key: 'map_sanctum', w: 260 },
  home: { key: 'map_dome_home', w: 160 },
  rival: { key: 'map_dome_rival', w: 160 },
};
/** Native facing of each sub picture (1 = nose points right). */
const SUBS = { breach: { key: 'map_sub_breach', face: 1 }, recon: { key: 'map_sub_recon', face: 1 }, salvage: { key: 'map_sub_salvage', face: -1 } };

// ---------------- Searchlight geometry ----------------
export const BEAM_RANGE = 720;
export const BEAM_HALF = 0.32; // half-width of the cone, radians (~18°)

/** True when world point (x, y) is inside a light cone from (ox, oy) pointing at angle `ang`. */
export function inCone(ox: number, oy: number, ang: number, x: number, y: number, range = BEAM_RANGE, half = BEAM_HALF): boolean {
  const dx = x - ox, dy = y - oy, d = Math.hypot(dx, dy);
  if (d > range) return false;
  if (d < 60) return true; // the probe's own glow
  let diff = Math.atan2(dy, dx) - ang;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  return Math.abs(diff) <= half;
}

const beam = { on: false, ang: -0.6, used: false, until: 0 };

// ---------------- Searchlight Charge ----------------
export interface SeaHooks { spend(kind: 'scan' | 'sweep'): Promise<boolean> }
let hooks: SeaHooks = { spend: async () => false };
let spending = false;

const charge = () => (getState ? getState().charge : 0);
function shake(vp: HTMLElement, sel: string) {
  const b = vp.querySelector(sel); b?.classList.add('shake'); window.setTimeout(() => b?.classList.remove('shake'), 600);
}

/** Switch the beam on (one Scan window) or off, keeping the buttons in step. */
function setBeam(on: boolean) {
  const vp = viewport();
  beam.on = on; beam.until = on ? performance.now() + SCAN_SECONDS * 1000 : 0;
  if (on) beam.used = true;
  if (!vp) return;
  vp.classList.toggle('beam-on', beam.on);
  vp.querySelector('[data-sea="scan"]')?.classList.toggle('on', beam.on);
  lastKey = ''; updateExplored(); chargeShown = ''; updateCharge(vp);
}
/** SCAN: spend 10 Charge for an aimable beam window. Tapping again while it is lit ends the window early. */
async function scan(vp: HTMLElement) {
  if (beam.on) { setBeam(false); return; }
  if (spending) return;
  if (charge() < SCAN_COST) shake(vp, '[data-sea="scan"]');
  spending = true;
  const ok = await hooks.spend('scan').finally(() => { spending = false; });
  if (ok) setBeam(true);
}
/** SWEEP: spend 20 Charge on a 360° pulse ring from the centre of the view. */
async function sweep(vp: HTMLElement) {
  if (spending || sonar) return;
  if (charge() < SWEEP_COST) shake(vp, '[data-sea="sweep"]');
  spending = true;
  const ok = await hooks.spend('sweep').finally(() => { spending = false; });
  if (ok) pulse(vp);
}

let chargeShown = '';
/** SEARCHLIGHT 87/120 meter: cyan bar, countdown to the next +1 and the full-recharge ETA (or the Scan window left). */
function updateCharge(vp: HTMLElement) {
  const s = getState?.(); if (!s) return;
  const cap = chargeCap(s), c = Math.floor(s.charge), t = chargeTimers(s);
  const left = beam.on ? Math.max(0, Math.ceil((beam.until - performance.now()) / 1000)) : 0;
  const sub = beam.on ? `Scan active · ${left}s left` : s.charge > cap ? `Over the cap · regen resumes below ${cap}` : s.charge >= cap ? 'Fully charged' : `+1 in ${fmtClock(t.next)} · Full in ${fmtEta(t.full)}`;
  const items = s.batteryCells + s.batteryPacks;
  const key = `${c}|${cap}|${sub}|${items}|${left}`;
  if (key === chargeShown && vp.dataset.batt === '1') return;
  chargeShown = key; vp.dataset.batt = '1';
  const m = vp.querySelector<HTMLElement>('.sea-meter');
  if (m) {
    m.querySelector<HTMLElement>('.sl-bar i')!.style.width = `${Math.min(100, (s.charge / cap) * 100)}%`;
    m.querySelector('.sl-num')!.innerHTML = `<b>${c}</b>/${cap}`;
    m.querySelector('.sl-sub')!.textContent = sub;
    m.dataset.level = c < SCAN_COST ? 'flat' : c < cap * 0.2 ? 'low' : 'ok';
    m.classList.toggle('over', s.charge > cap);
  }
  const sc = vp.querySelector<HTMLElement>('[data-sea="scan"] em');
  if (sc) sc.textContent = beam.on ? `${left}s` : `${SCAN_COST}`;
  const plus = vp.querySelector<HTMLElement>('.sea-plus em');
  if (plus) plus.textContent = items ? `×${items}` : '';
}

// ---------------- Darkness & the sonar log (contacts kept per save in localStorage) ----------------
const FOG = 70; // world units per darkness cell
const RES = 0.25; // darkness canvas pixels per world unit
const HOME_GLOW = 190; // radius of the small permanent glow round your Home Dome
const DARK_A = 0.93; // opacity of the midnight water outside the light (only a trace of the seafloor shows through)

/** Smooth value noise in 0..1 over darkness cells, for slow variations in depth. */
function depthNoise(cx: number, cy: number, scale = 9): number {
  const x = cx / scale, y = cy / scale, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const v = (i: number, j: number) => hash01(`${i},${j}`, 77);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * sx, b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}
interface Fog { id: string; n: number; bits: Uint8Array; light: Float32Array; dirty: boolean }
let fog: Fog | null = null;
let fogTimer = 0;
let base: HTMLCanvasElement | null = null;
let baseDirty = true;

function ensureFog(s: GameState): Fog {
  const id = `abysmal-dominion.sonar.${s.createdAt}`, n = Math.ceil(worldSize(s.world) / FOG);
  if (fog && fog.id === id && fog.n === n) return fog;
  const bits = new Uint8Array(n * n);
  try {
    const raw = globalThis.localStorage?.getItem(id);
    if (raw) { const b = atob(raw); if (b.length === bits.length) for (let i = 0; i < b.length; i++) bits[i] = b.charCodeAt(i); }
  } catch { /* private mode: charting just resets */ }
  fog = { id, n, bits, light: new Float32Array(n * n), dirty: false };
  baseDirty = true;
  return fog;
}
function saveFogSoon() {
  if (fogTimer || !fog) return;
  fogTimer = window.setTimeout(() => {
    fogTimer = 0;
    if (!fog?.dirty) return;
    try { globalThis.localStorage?.setItem(fog.id, btoa(String.fromCharCode(...fog.bits))); fog.dirty = false; } catch { /* quota: ignore */ }
  }, 1500);
}
function fogCell(f: Fog, x: number, y: number) {
  const cx = Math.min(f.n - 1, Math.max(0, Math.floor(x / FOG))), cy = Math.min(f.n - 1, Math.max(0, Math.floor(y / FOG)));
  return cy * f.n + cx;
}
const seen = (f: Fog, x: number, y: number) => f.bits[fogCell(f, x, y)] === 1;

/** The only permanent light: a tight glow round your Home Dome. Swept water never stays lit. */
function computeLights(s: GameState) {
  const f = fog; if (!f) return;
  const h = tilePos(homeTile(s.world));
  for (let i = 0; i < f.light.length; i++) {
    const mx = ((i % f.n) + 0.5) * FOG, my = (Math.floor(i / f.n) + 0.5) * FOG;
    const d = Math.hypot(mx - h.x, my - h.y), k = Math.min(1, Math.max(0, (HOME_GLOW - d) / (HOME_GLOW * 0.45)));
    f.light[i] = k * k * (3 - 2 * k);
  }
  baseDirty = true;
}

/** One pixel per darkness cell (plus a pitch-black border ring), scaled up smoothly over the world. */
function buildBase() {
  const f = fog; if (!f) return;
  const N = f.n + 2;
  base ??= document.createElement('canvas');
  if (base.width !== N) { base.width = N; base.height = N; }
  const ctx = base.getContext('2d'); if (!ctx) return;
  const img = ctx.createImageData(N, N);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const cx = px - 1, cy = py - 1, inside = cx >= 0 && cy >= 0 && cx < f.n && cy < f.n;
    const l = inside ? f.light[cy * f.n + cx] : 0;
    // Midnight navy between #030a14 (deep) and #071729 (shallower), a touch denser in the deep patches.
    const d = depthNoise(cx, cy) * 0.75 + depthNoise(cx, cy, 3) * 0.25;
    const o = (py * N + px) * 4;
    img.data[o] = Math.round(3 + 4 * d); img.data[o + 1] = Math.round(10 + 13 * d); img.data[o + 2] = Math.round(20 + 21 * d);
    img.data[o + 3] = Math.round(Math.min(1, DARK_A + 0.06 * (1 - d)) * (1 - l) * 255);
  }
  ctx.putImageData(img, 0, 0);
  baseDirty = false;
}

// ---------------- Objects on the map: found by the beam or sonar, marked only by a cyan target ring ----------------
interface Obj { el: HTMLElement; x: number; y: number; cell: number; name: string; target: boolean; hostile: boolean; known: boolean; lit: boolean; on: boolean; sonarUntil: number; intel: boolean }
let objs: Obj[] = [];

function indexObjects(vp: HTMLElement) {
  objs = [];
  const f = fog, world = vp.querySelector('.sea-world'); if (!f || !world) return;
  for (const el of vp.querySelectorAll<HTMLElement>('.sea-obj[data-x]')) {
    const x = Number(el.dataset.x), y = Number(el.dataset.y), cell = fogCell(f, x, y);
    const lit = f.light[cell] > 0.5, target = !el.classList.contains('home');
    const hostile = el.classList.contains('monster') || el.classList.contains('rival');
    const intel = el.classList.contains('intel');
    const o: Obj = { el, x, y, cell, name: el.dataset.name ?? '', target, hostile, known: el.classList.contains('known') || lit || intel, lit, on: false, sonarUntil: 0, intel };
    if (lit && !f.bits[cell]) { f.bits[cell] = 1; f.dirty = true; }
    el.classList.toggle('lit', lit); el.classList.toggle('known', o.known);
    objs.push(o);
    syncObj(o);
  }
}
function syncObj(o: Obj) {
  o.el.classList.toggle('sonar', o.sonarUntil > performance.now() && !o.on && !o.lit);
}

/** Light reached an object this frame: show it (with its target ring), and if it was never found before, log it. */
function lightObj(o: Obj, on: boolean) {
  if (o.on === on) return;
  o.on = on;
  o.el.classList.toggle('inbeam', on);
  if (on) discover(o);
  syncObj(o);
}
function discover(o: Obj) {
  if (!o.known && !o.intel) {
    o.known = true; o.el.classList.add('known');
    const f = fog; if (f && !f.bits[o.cell]) { f.bits[o.cell] = 1; charted(1); } // log the contact's coordinates
    updateExplored();
  }
}

// ---------------- SWEEP: 360° pulse ring ----------------
export const SWEEP_RANGE = 560; // world units the pulse reaches from the centre of the view
const SONAR_MS = 1300, SONAR_HOLD = 4200;
let sonar: { x: number; y: number; t0: number } | null = null;

/** Send the pulse from the centre of the view: everything it washes over shows (with its target ring) for a few seconds. */
function pulse(vp: HTMLElement) {
  const now = performance.now(), p = probePos(vp);
  sonar = { x: p.x, y: p.y, t0: now };
  beam.used = true; vp.querySelector('.sea-hint')?.classList.add('gone');
  vp.querySelector('[data-sea="sweep"]')?.classList.add('on');
  const world = vp.querySelector('.sea-world');
  if (world) {
    const ring = document.createElement('div');
    ring.className = 'sea-sonar-ring';
    ring.style.cssText = `left:${p.x}px;top:${p.y}px;width:${SWEEP_RANGE * 2}px;height:${SWEEP_RANGE * 2}px;animation-duration:${SONAR_MS}ms`;
    world.appendChild(ring); window.setTimeout(() => ring.remove(), SONAR_MS + 200);
  }
}
/** Each frame: reveal what the expanding ring has reached, and let earlier returns fade. */
function updateSonar(vp: HTMLElement, now: number) {
  if (sonar) {
    const k = Math.min(1, (now - sonar.t0) / SONAR_MS), r = SWEEP_RANGE * (1 - (1 - k) ** 2);
    for (const o of objs) {
      if (!o.target || o.sonarUntil > now) continue;
      if (Math.hypot(o.x - sonar.x, o.y - sonar.y) <= r) { o.sonarUntil = now + SONAR_HOLD; discover(o); syncObj(o); }
    }
    if (k >= 1) { sonar = null; vp.querySelector('[data-sea="sweep"]')?.classList.remove('on'); }
  }
  for (const o of objs) if (o.el.classList.contains('sonar') && o.sonarUntil <= now) syncObj(o);
}

// ---------------- Radar (sonar memory lives here, not on the dark map) ----------------
const RADAR_RANGE = 1500;
function drawRadar(vp: HTMLElement, t: number) {
  const cv = vp.querySelector<HTMLCanvasElement>('.sea-radar canvas'); if (!cv) return;
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const W = cv.width, c = W / 2, R = c - 4, p = probePos(vp), s = R / RADAR_RANGE;
  ctx.clearRect(0, 0, W, W);
  ctx.save(); ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#031426'; ctx.fillRect(0, 0, W, W);
  ctx.strokeStyle = 'rgba(56,189,248,.28)'; ctx.lineWidth = 1.5;
  for (const f of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(c, c, R * f - 1, 0, Math.PI * 2); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(c - R, c); ctx.lineTo(c + R, c); ctx.moveTo(c, c - R); ctx.lineTo(c, c + R); ctx.stroke();
  // Rotating sweep wedge.
  const a = (t * 1.6) % (Math.PI * 2);
  const g = ctx.createRadialGradient(c, c, 0, c, c, R);
  g.addColorStop(0, 'rgba(0,180,255,.55)'); g.addColorStop(1, 'rgba(0,180,255,.08)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, R, a - 0.7, a); ctx.closePath(); ctx.fill();
  // The searchlight cone, when on.
  if (beam.on) { ctx.fillStyle = 'rgba(200,240,255,.22)'; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, BEAM_RANGE * s, beam.ang - BEAM_HALF, beam.ang + BEAM_HALF); ctx.closePath(); ctx.fill(); }
  // Logged contacts (and home).
  for (const o of objs) {
    if (!o.known) continue;
    const dx = (o.x - p.x) * s, dy = (o.y - p.y) * s;
    if (dx * dx + dy * dy > R * R) continue;
    const col = o.intel ? '#5ff3ff' : !o.target ? '#e6f8ff' : o.hostile ? '#ff5c8a' : '#38bdf8';
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = o.intel ? 10 : 6;
    ctx.beginPath();
    if (o.intel) { const r = 4.5; ctx.moveTo(c + dx, c + dy - r); ctx.lineTo(c + dx + r, c + dy); ctx.lineTo(c + dx, c + dy + r); ctx.lineTo(c + dx - r, c + dy); ctx.closePath(); } // Intel contact: a diamond
    else ctx.arc(c + dx, c + dy, o.target ? 3 : 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  if (sonar) { const k = Math.min(1, (performance.now() - sonar.t0) / SONAR_MS); ctx.strokeStyle = `rgba(125,211,252,${(1 - k).toFixed(2)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c, c, SWEEP_RANGE * s * (1 - (1 - k) ** 2), 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = '#e6f8ff'; ctx.beginPath(); ctx.arc(c, c, 3, 0, Math.PI * 2); ctx.fill();
}

function charted(fresh: number) {
  if (!fresh || !fog) return;
  fog.dirty = true; saveFogSoon(); updateExplored();
}

function updateExplored() {
  const vp = viewport(), el = vp?.querySelector('.sea-explored'); if (!el || !fog) return;
  const targets = objs.filter((o) => o.target && !o.intel), found = targets.filter((o) => o.known).length;
  el.innerHTML = `Sonar Log <b>${found}/${targets.length}</b>`;
  vp!.querySelector('.sea-hint')?.classList.toggle('gone', beam.used && found >= 3);
}

// ---------------- Camera (kept outside the HTML so pan/zoom survive re-renders) ----------------
interface Cam { x: number; y: number; z: number; ready: boolean }
const cam: Cam = { x: 0, y: 0, z: 1, ready: false };
const Z_MIN = 0.22, Z_MAX = 1.8;

function viewport(): HTMLElement | null { return document.querySelector<HTMLElement>('.seamap'); }

/** Keep the world in view, with a little dark open water allowed past each edge so anything near an edge can still be centred. */
function clampCam(vw: number, vh: number, size: number) {
  cam.z = Math.min(Z_MAX, Math.max(Math.max(Z_MIN, Math.min(vw, vh) / size), cam.z));
  const span = size * cam.z, m = Math.min(vw, vh) * 0.32;
  cam.x = span <= vw ? (vw - span) / 2 : Math.min(m, Math.max(vw - span - m, cam.x));
  cam.y = span <= vh ? (vh - span) / 2 : Math.min(m, Math.max(vh - span - m, cam.y));
}

function applyCam() {
  const vp = viewport(), world = vp?.querySelector<HTMLElement>('.sea-world');
  if (!vp || !world) return;
  clampCam(vp.clientWidth, vp.clientHeight, Number(world.dataset.size));
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`;
  world.style.setProperty('--iz', (1 / cam.z).toFixed(3));
}

/** Centre the camera on a world point. */
function focus(x: number, y: number) {
  const vp = viewport(); if (!vp) return;
  cam.x = vp.clientWidth / 2 - x * cam.z;
  cam.y = vp.clientHeight / 2 - y * cam.z;
  applyCam();
}

function zoomAt(factor: number, px: number, py: number) {
  const z = Math.min(Z_MAX, Math.max(Z_MIN, cam.z * factor));
  cam.x = px - ((px - cam.x) * z) / cam.z;
  cam.y = py - ((py - cam.y) * z) / cam.z;
  cam.z = z;
  applyCam();
}

/** The searchlight probe rides at the centre of the view. */
function probePos(vp: HTMLElement) { return { x: (vp.clientWidth / 2 - cam.x) / cam.z, y: (vp.clientHeight / 2 - cam.y) / cam.z }; }

// ---------------- Marches → submarine positions ----------------
interface SubPlan { id: string; sub: keyof typeof SUBS; x: number; y: number; flip: boolean; from: { x: number; y: number }; to: { x: number; y: number }; out: boolean }

function marchTarget(s: GameState, m: March, home: { x: number; y: number }) {
  if (m.target.type === 'intel') { const c = s.intel.contacts.find((x) => x.id === m.target.id); const p = c && intelPos(s.world, c); if (p) return p; }
  if (m.target.type === 'node') { const n = s.gather?.nodes.find((x) => x.id === m.target.id); const p = n && nodePos(s.world, n); if (p) return p; }
  if (m.target.type === 'tile') { const t = s.world.tiles.find((x) => x.id === m.target.id); if (t) return tilePos(t); }
  if (m.target.type === 'monster') {
    const d = (b: MonsterSpawn) => Math.hypot(b.x - home.x, b.y - home.y);
    const near = monsterSpawns(s.world).filter((b) => b.def.id === m.target.id).sort((a, b) => d(a) - d(b))[0];
    if (near) return near;
  }
  return offMapPos(s.world, `${m.target.type}:${m.target.id}`, home);
}

function subPlan(s: GameState, m: March, now: number): SubPlan {
  const home = tilePos(homeTile(s.world));
  const target = marchTarget(s, m, home);
  const out = now < m.arriveAt;
  // A rally waits at home until it launches; a gathering fleet holds at its node until its cargo holds are full.
  const [a, b, t0, t1] = out ? [home, target, m.departAt, m.arriveAt] : [target, home, m.holdUntil ?? m.arriveAt, m.returnAt];
  const raw = Math.min(1, Math.max(0, (now - t0) / Math.max(1, t1 - t0)));
  const k = raw * raw * (3 - 2 * raw); // ease out of the dock and into the target
  const sub: keyof typeof SUBS = !out ? 'salvage' : m.target.type === 'monster' || m.target.type === 'node' ? 'recon' : 'breach';
  const goingRight = b.x >= a.x;
  return { id: m.id, sub, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, flip: goingRight !== (SUBS[sub].face === 1), from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, out };
}
const subTransform = (p: { x: number; y: number }) => `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%)`;

// ---------------- Drawing the darkness and the light ----------------
/** A cone filled with a gradient that fades out along its length. */
function cone(ctx: CanvasRenderingContext2D, ox: number, oy: number, ang: number, half: number, range: number, stops: [number, string][]) {
  const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, range);
  for (const [o, c] of stops) g.addColorStop(o, c);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(ox, oy); ctx.arc(ox, oy, range, ang - half, ang + half); ctx.closePath(); ctx.fill();
}
function glowDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, inner: string, outer: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

const toC = (v: number) => (v + FOG) * RES; // world units → darkness canvas pixels

/** Pitch black over everything, with a hole cut ONLY where the beam cone is (the home glow is baked into `base`). */
function drawDark(canvas: HTMLCanvasElement, probe: { x: number; y: number } | null) {
  const ctx = canvas.getContext('2d'); if (!ctx || !base) return;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'destination-out';
  if (probe) {
    // Nested cones, each clearing a little more, so the water brightens smoothly towards the beam's core.
    // The feather stays inside the cone's own width: nothing outside it is lifted out of the dark.
    const ox = toC(probe.x), oy = toC(probe.y), R = BEAM_RANGE * RES;
    for (let k = 0; k < 6; k++) {
      const a = 0.42;
      cone(ctx, ox, oy, beam.ang, BEAM_HALF * (1 - k * 0.09), R * (1 - k * 0.015), [[0, `rgba(0,0,0,${a})`], [0.7, `rgba(0,0,0,${a})`], [1, 'rgba(0,0,0,0)']]);
    }
    cone(ctx, ox, oy, beam.ang, BEAM_HALF * 0.42, R * 0.9, [[0, 'rgba(0,0,0,1)'], [0.7, 'rgba(0,0,0,1)'], [1, 'rgba(0,0,0,0)']]);
    glowDot(ctx, ox, oy, 70 * RES, 'rgba(0,0,0,1)', 'rgba(0,0,0,0)');
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** The visible light itself: a volumetric cone with drifting motes and a hot spot where it lands. */
function drawGlow(canvas: HTMLCanvasElement, probe: { x: number; y: number } | null, t: number) {
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'lighter';
  if (!probe) return;
  const ox = toC(probe.x), oy = toC(probe.y), R = BEAM_RANGE * RES, a = beam.ang;
  // Volumetric light: nested cones that stack into a soft, cool-white core (no hard bands).
  for (let k = 0; k < 7; k++) {
    const w = 1 - k * 0.1, i = 0.06 + k * 0.014;
    cone(ctx, ox, oy, a, BEAM_HALF * w, R * (1 - k * 0.02), [[0, `rgba(190,232,255,${(i * 1.7).toFixed(3)})`], [0.6, `rgba(140,205,255,${(i * 1.05).toFixed(3)})`], [1, 'rgba(140,205,255,0)']]);
  }
  // Where the beam lands on the seabed.
  glowDot(ctx, ox + Math.cos(a) * R * 0.72, oy + Math.sin(a) * R * 0.72, R * 0.26, 'rgba(170,225,255,.26)', 'rgba(170,225,255,0)');
  // Marine snow drifting through the beam.
  for (let i = 0; i < 34; i++) {
    const along = (hash01(`m${i}`, 41) + t * (0.02 + hash01(`m${i}`, 42) * 0.03)) % 1;
    const off = (hash01(`m${i}`, 43) - 0.5) * 2 * BEAM_HALF * 0.9 + Math.sin(t * 0.8 + i) * 0.03;
    const d = along * R, x = ox + Math.cos(a + off) * d, y = oy + Math.sin(a + off) * d;
    const alpha = (1 - along) * (0.35 + 0.35 * Math.sin(t * 3 + i * 1.7) ** 2);
    ctx.fillStyle = `rgba(230,250,255,${alpha.toFixed(2)})`;
    ctx.beginPath(); ctx.arc(x, y, 0.9 + hash01(`m${i}`, 44) * 1.4, 0, Math.PI * 2); ctx.fill();
  }
  // Lens at the probe.
  glowDot(ctx, ox, oy, 18, 'rgba(235,250,255,.85)', 'rgba(235,250,255,0)');
}

// ---------------- Animation loop ----------------
// Game time advances in 250 ms ticks; subs are drawn every frame between them.
let syncNow = 0, syncWall = 0, frame = 0, lastKey = '';
let getState: (() => GameState) | null = null;
let getScale: () => number = () => 1;

function animate(tNow: number) {
  const vp = viewport();
  if (!vp || !getState) { frame = 0; return; }
  const s = getState();
  const now = syncNow + Math.min(2000, performance.now() - syncWall) * getScale();

  for (const el of vp.querySelectorAll<HTMLElement>('.sea-sub')) {
    const m = s.marches.find((x) => x.id === el.dataset.march); if (!m) continue;
    const p = subPlan(s, m, now);
    if (el.dataset.kind !== p.sub) { el.dataset.kind = p.sub; el.className = `sea-sub ${p.sub}`; el.querySelector('img')!.src = sprite(SUBS[p.sub].key); }
    el.classList.toggle('flip', p.flip);
    el.style.transform = subTransform(p);
  }

  if (beam.on && performance.now() >= beam.until) setBeam(false); // the Scan window is over
  updateCharge(vp);
  updateSonar(vp, performance.now());
  drawRadar(vp, tNow / 1000);

  const probe = beam.on ? probePos(vp) : null;
  if (probe) {
    const pe = vp.querySelector<HTMLElement>('.sea-probe');
    if (pe) { pe.style.transform = subTransform(probe); pe.classList.toggle('flip', Math.cos(beam.ang) < 0); }
  }
  if (baseDirty) { buildBase(); lastKey = ''; }

  const dark = vp.querySelector<HTMLCanvasElement>('.sea-dark'), glow = vp.querySelector<HTMLCanvasElement>('.sea-light');
  const key = probe ? `${probe.x.toFixed(0)},${probe.y.toFixed(0)},${beam.ang.toFixed(3)}` : 'off';
  if (dark && key !== lastKey) {
    lastKey = key;
    drawDark(dark, probe);
    // Show the things the beam is on right now; everything else drops back into the dark.
    for (const o of objs) lightObj(o, !!probe && inCone(probe.x, probe.y, beam.ang, o.x, o.y));
  }
  if (glow) {
    if (probe) { drawGlow(glow, probe, tNow / 1000); glow.dataset.clear = '0'; }
    else if (glow.dataset.clear !== '1') { glow.getContext('2d')?.clearRect(0, 0, glow.width, glow.height); glow.dataset.clear = '1'; }
  }
  frame = requestAnimationFrame(animate);
}

/** Called every game tick between full renders. */
export function refreshSeaMap(s: GameState) { syncNow = s.now; syncWall = performance.now(); }

// ---------------- HTML ----------------
export interface SeaMapOpts { selectedTile: string | null; homeColor: string; ownerColor: (owner: string) => string | undefined; ownerTag: (owner: string) => string; intelAlerts?: number }

export function seaMapHtml(s: GameState, o: SeaMapOpts): string {
  const w = s.world, size = worldSize(w), f = ensureFog(s);
  const known = (x: number, y: number) => (seen(f, x, y) ? ' known' : '');
  const at = (x: number, y: number, name: string) => `data-x="${x.toFixed(1)}" data-y="${y.toFixed(1)}" data-name="${esc(name)}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;`;

  const locations = w.tiles.filter((t) => ART[t.kind]).map((t) => {
    const art = ART[t.kind]!, p = tilePos(t);
    const width = art.w * (t.kind === 'vent' || t.kind === 'ruin' ? 0.9 + t.level * 0.07 : 1);
    const oc = t.kind === 'home' ? o.homeColor : t.owner !== 'neutral' ? o.ownerColor(t.owner) : undefined;
    const label = t.kind === 'home' ? o.ownerTag('player') : t.owner !== 'neutral' ? o.ownerTag(t.owner) : '';
    const name = `${label ? `${label} ` : ''}${t.name}${t.level ? ` · Lv ${t.level}` : ''}`;
    return { y: p.y, html: `<button class="sea-obj ${t.kind}${o.selectedTile === t.id ? ' sel' : ''}${t.kind === 'home' ? ' known' : known(p.x, p.y)}" data-act="seltile" data-v="${t.id}" title="${esc(t.name)}" ${at(p.x, p.y, name)}width:${width.toFixed(0)}px;z-index:${Math.round(p.y)}${oc ? `;--oc:${oc}` : ''}">
      <span class="sea-ring${oc ? ' owned' : ''}"></span><span class="sea-target" aria-hidden="true"></span><img src="${sprite(art.key)}" alt="" draggable="false">
      <span class="sea-tag">${label ? `<b>${esc(label)}</b>` : ''}${t.kind === 'home' ? 'Home Dome' : `${t.level ? `<em>Lv ${t.level}</em>` : ''}${esc(t.name)}`}</span></button>` };
  });
  const monsters = monsterSpawns(w).map((b) => {
    const kraken = b.def.rally && hasArt(KRAKEN_ART);
    const width = kraken ? 200 : b.def.kind === 'guardian' ? 150 : 84 + b.def.level * 6;
    const name = `Lv ${b.def.level} ${b.def.name}`;
    return { y: b.y, html: `<button class="sea-obj monster ${b.def.kind}${o.selectedTile === b.key ? ' sel' : ''}${known(b.x, b.y)}" data-act="seltile" data-v="${b.key}" title="${esc(b.def.name)}" ${at(b.x, b.y, name)}width:${width}px;z-index:${Math.round(b.y)};--bob:-${(hash01(b.key, 12) * 3).toFixed(2)}s">
      <span class="sea-target" aria-hidden="true"></span><img src="${sprite(monsterArt(b.def))}" alt="" draggable="false">
      <span class="sea-tag"><em>Lv ${b.def.level}</em>${esc(b.def.name)}</span></button>` };
  });
  const intel = s.intel.contacts.filter((c) => c.status !== 'done').flatMap((c) => {
    const p = intelPos(w, c); if (!p) return [];
    const key = `intel:${c.id}`, width = c.kind === 'kraken' ? (hasArt(KRAKEN_ART) ? 190 : 140) : c.kind === 'hunt' ? 84 + c.level * 6 : 96;
    const lit = located.has(c.id) || c.status !== 'new' ? ' located' : '';
    return [{ y: p.y, html: `<button class="sea-obj intel r-${c.rarity} k-${c.kind}${o.selectedTile === key ? ' sel' : ''}${lit}" data-act="seltile" data-v="${key}" title="${esc(c.name)}" ${at(p.x, p.y, c.name)}width:${width}px;z-index:${Math.round(p.y)}">
      <span class="sea-target" aria-hidden="true"></span><img src="${sprite(INTEL_ART(c))}" alt="" draggable="false">
      <span class="sea-tag"><em>${c.kind === 'hunt' || c.kind === 'kraken' ? `Lv ${c.level}` : 'Intel'}</em>${esc(c.name)}</span></button>` }];
  });
  const nodes = (s.gather?.nodes ?? []).flatMap((n) => {
    const p = nodePos(w, n); if (!p) return [];
    const key = `node:${n.id}`, working = s.marches.some((m) => m.gather?.nodeId === n.id && m.returnAt > s.now);
    const lit = located.has(key) || working ? ' located' : known(p.x, p.y);
    const name = `Lv ${n.level} ${NODE_NAME[n.kind]}`;
    return [{ y: p.y, html: `<button class="sea-obj node k-${n.kind}${n.amount <= 0 ? ' drained' : ''}${working ? ' working' : ''}${o.selectedTile === key ? ' sel' : ''}${lit}" data-act="seltile" data-v="${key}" title="${esc(name)}" ${at(p.x, p.y, name)}width:${74 + n.level * 4}px;z-index:${Math.round(p.y)}">
      <span class="sea-target" aria-hidden="true"></span>${nodeSvg(n.kind)}<span class="node-fill"><i style="width:${Math.round((n.amount / Math.max(1, n.max)) * 100)}%"></i></span>
      <span class="sea-tag"><em>Lv ${n.level}</em>${esc(NODE_NAME[n.kind].replace(/^(Bioluminescent|Hydrothermal|Abyssal) /, ''))}</span></button>` }];
  });
  const objects = [...locations, ...monsters, ...intel, ...nodes].sort((a, b) => a.y - b.y).map((x) => x.html).join('');

  const sel = o.selectedTile ? w.tiles.find((t) => t.id === o.selectedTile) : undefined;
  const pin = sel && !ART[sel.kind] ? (() => { const p = tilePos(sel); return `<div class="sea-pin" style="left:${p.x}px;top:${p.y}px"></div>`; })() : '';

  const plans = s.marches.map((m) => subPlan(s, m, s.now));
  const routes = plans.map((p) => `<line x1="${p.from.x.toFixed(0)}" y1="${p.from.y.toFixed(0)}" x2="${p.to.x.toFixed(0)}" y2="${p.to.y.toFixed(0)}" class="${p.out ? 'out' : 'back'}"/>`).join('');
  const subs = plans.map((p) => `<div class="sea-sub ${p.sub}${p.flip ? ' flip' : ''}" data-march="${esc(p.id)}" data-kind="${p.sub}" style="transform:${subTransform(p)}"><img src="${sprite(SUBS[p.sub].key)}" alt="" draggable="false"></div>`).join('');

  // Scattered seabed rocks and glowing life, fixed per world so the floor never looks tiled.
  const decor = Array.from({ length: 220 }, (_, i) => {
    const x = hash01(`d${i}`, 5) * size, y = hash01(`d${i}`, 6) * size, r = 6 + hash01(`d${i}`, 7) * 30;
    return i % 3 === 0
      ? `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(r / 6).toFixed(1)}" class="glow"/>`
      : `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${r.toFixed(0)}" ry="${(r * 0.55).toFixed(0)}" class="rock"/>`;
  }).join('');
  // Marine snow drifting down over the whole view, in and out of the light.
  const snow = Array.from({ length: 46 }, (_, i) => {
    const sz = 1 + hash01(`s${i}`, 21) * 2.4, dur = 16 + hash01(`s${i}`, 22) * 22;
    return `<i style="left:${(hash01(`s${i}`, 23) * 100).toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;opacity:${(0.12 + hash01(`s${i}`, 24) * 0.3).toFixed(2)};animation-duration:${dur.toFixed(1)}s;animation-delay:-${(hash01(`s${i}`, 25) * dur).toFixed(1)}s"></i>`;
  }).join('');
  // The darkness reaches one cell past every edge of the world, so no strip of seabed ever shows unlit.
  const span = (f.n + 2) * FOG, px = Math.round(span * RES);
  const layer = (cls: string) => `<canvas class="${cls}" width="${px}" height="${px}" style="left:${-FOG}px;top:${-FOG}px;width:${span}px;height:${span}px" aria-hidden="true"></canvas>`;

  return `<div class="seamap${beam.on ? ' beam-on' : ''}" data-act="seafloor">
    <div class="sea-world" data-size="${size}" style="width:${size}px;height:${size}px;transform:translate(${cam.x}px, ${cam.y}px) scale(${cam.z});--iz:${(1 / cam.z).toFixed(3)}">
      <svg class="sea-floor" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <defs>
          <filter id="seaSand"><feTurbulence type="fractalNoise" baseFrequency="0.008" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 0.05  0 0 0 0 0.13  0 0 0 0 0.24  0 0 0 0.9 0"/></filter>
          <radialGradient id="seaLight" cx=".5" cy=".5" r=".7"><stop offset="0" stop-color="#1b4a78" stop-opacity=".45"/><stop offset="1" stop-color="#030a14" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="${size}" height="${size}" fill="#0a1d33"/>
        <rect width="${size}" height="${size}" filter="url(#seaSand)"/>
        <rect width="${size}" height="${size}" fill="url(#seaLight)"/>
        ${decor}
      </svg>
      ${pin}${objects}
      ${layer('sea-dark')}
      <svg class="sea-routes" viewBox="0 0 ${size} ${size}" aria-hidden="true">${routes}</svg>
      ${layer('sea-light')}
      ${subs}
      <div class="sea-probe" style="transform:translate3d(0,0,0)"><img src="${sprite(SUBS.recon.key)}" alt="" draggable="false"></div>
    </div>
    <div class="sea-snow" aria-hidden="true">${snow}</div>
    <div class="sea-hint${beam.used ? ' gone' : ''}">The abyss is dark. <b>SCAN</b> (${SCAN_COST} Charge) lights an aimable beam for ${SCAN_SECONDS}s; <b>SWEEP</b> (${SWEEP_COST}) sends a 360° pulse that reveals everything nearby.</div>
    <div class="sea-hud top">
      <button class="sea-radar hud-panel" data-act="radar" title="Open the Sonar Radar: Intel contacts, refreshed every 6 hours"><canvas width="168" height="168" aria-hidden="true"></canvas><div class="sea-explored"></div>${o.intelAlerts ? `<span class="rd-badge">${o.intelAlerts}</span>` : ''}</button>
      <div class="sea-meter hud-panel${beam.on ? ' on' : ''}" title="Searchlight Charge: +1 every 5 minutes. Scan ${SCAN_COST}, SWEEP ${SWEEP_COST}.">
        <span class="sl-top"><span>Searchlight</span><span class="sl-num"></span></span><span class="sl-bar"><i></i></span><small class="sl-sub"></small></div>
      <button class="sea-plus hud-panel" data-act="batteryprompt" title="Recharge the Searchlight: battery items, Crystal Refill or supply packs">
        <span class="plus" aria-hidden="true">＋</span><b>Recharge</b><em></em></button>
    </div>
    <div class="sea-hud bottom">
      <button data-sea="scan" class="hud-btn${beam.on ? ' on' : ''}" title="Scan: ${SCAN_COST} Charge lights an aimable beam for ${SCAN_SECONDS} seconds (tap again to end it)"><span class="hb-ico beam" aria-hidden="true"></span><span>Scan</span><em>${SCAN_COST}</em></button>
      <button data-sea="sweep" class="hud-btn" title="SWEEP: ${SWEEP_COST} Charge sends a 360° pulse ring that reveals targets nearby"><span class="hb-ico sweep" aria-hidden="true"></span><span>Sweep</span><em>${SWEEP_COST}</em></button>
      <button data-sea="out" class="hud-btn sq" title="Zoom out">－</button>
      <button data-sea="home" class="hud-btn home" title="Pan back to your Home Dome"><span class="hb-ico dome" aria-hidden="true"></span><span>Home Dome</span></button>
      <button data-sea="in" class="hud-btn sq" title="Zoom in">＋</button>
    </div>
  </div>`;
}

/** Call after every render: positions the camera (first visit: your dome), lights the map and starts the animation. */
export function mountSeaMap(s: GameState) {
  const vp = viewport(); if (!vp) return;
  ensureFog(s);
  computeLights(s);
  indexObjects(vp);
  if (!cam.ready) {
    cam.z = vp.clientWidth < 600 ? 0.5 : 0.62;
    cam.ready = true;
    const h = tilePos(homeTile(s.world)); focus(h.x, h.y);
  } else applyCam();
  if (pendingFocus) { focus(pendingFocus.x, pendingFocus.y); pendingFocus = null; }
  buildBase();
  refreshSeaMap(s);
  lastKey = ''; chargeShown = '';
  updateExplored(); updateCharge(vp);
  if (!frame) frame = requestAnimationFrame(animate);
}

/**
 * Drag to pan, wheel / pinch to zoom, and the pointer aims the searchlight. Bound once on the app
 * root (the map's HTML is replaced on every render). A drag swallows the click that follows it; a
 * tap on charted open seafloor selects the nearest open-trench spot (for relocation).
 */
export function bindSeaMap(root: HTMLElement, state: () => GameState, timeScale: () => number, seaHooks: SeaHooks) {
  getState = state; getScale = timeScale; hooks = seaHooks;
  const ui = (el: HTMLElement) => !!el.closest('.sea-hud');
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0, pinch = 0;

  /** Point the beam from the probe (centre of the view) towards the pointer. */
  const aim = (vp: HTMLElement, cx: number, cy: number) => {
    if (!beam.on) return;
    const r = vp.getBoundingClientRect(), dx = cx - r.left - vp.clientWidth / 2, dy = cy - r.top - vp.clientHeight / 2;
    if (Math.hypot(dx, dy) < 24) return;
    beam.ang = Math.atan2(dy, dx);
  };

  root.addEventListener('pointerdown', (e) => {
    const vp = (e.target as HTMLElement).closest<HTMLElement>('.seamap');
    if (!vp || ui(e.target as HTMLElement)) return;
    if (pts.size === 0) moved = 0;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    vp.classList.add('dragging');
    aim(vp, e.clientX, e.clientY);
  });
  // Hover aims the beam with a mouse.
  root.addEventListener('pointermove', (e) => {
    const vp = (e.target as HTMLElement).closest<HTMLElement>('.seamap');
    if (vp && !ui(e.target as HTMLElement) && pts.size < 2) aim(vp, e.clientX, e.clientY);
  });
  window.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    const vp = viewport(); if (!vp) return;
    if (pts.size === 1) {
      cam.x += e.clientX - prev.x; cam.y += e.clientY - prev.y;
      moved += Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      applyCam();
      aim(vp, e.clientX, e.clientY);
    } else if (pts.size === 2) {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), r = vp.getBoundingClientRect();
      if (pinch) zoomAt(d / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch = d; moved += 10;
    }
  });
  const end = (e: PointerEvent) => {
    pts.delete(e.pointerId); pinch = 0;
    if (!pts.size) viewport()?.classList.remove('dragging');
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);

  root.addEventListener('wheel', (e) => {
    const vp = (e.target as HTMLElement).closest<HTMLElement>('.seamap'); if (!vp) return;
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  // Capture phase: runs before the app's own click handler.
  root.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    const ctrl = el.closest<HTMLElement>('[data-sea]');
    if (ctrl) {
      e.stopPropagation();
      const vp = viewport(); if (!vp) return;
      const act = ctrl.dataset.sea;
      if (act === 'home') { const h = tilePos(homeTile(state().world)); focus(h.x, h.y); }
      else if (act === 'scan') void scan(vp);
      else if (act === 'sweep') void sweep(vp);
      else zoomAt(act === 'in' ? 1.3 : 1 / 1.3, vp.clientWidth / 2, vp.clientHeight / 2);
      return;
    }
    if (!el.closest('.seamap') || ui(el)) return;
    const vp0 = () => el.closest<HTMLElement>('.seamap')!;
    if (moved > 6) { e.stopPropagation(); e.preventDefault(); return; }
    const floor = el.closest<HTMLElement>('[data-act="seafloor"]');
    if (floor && !el.closest('[data-act="seltile"]')) {
      const r = floor.getBoundingClientRect();
      const wx = (e.clientX - r.left - cam.x) / cam.z, wy = (e.clientY - r.top - cam.y) / cam.z;
      let best: Tile | null = null, bd = Infinity;
      for (const t of state().world.tiles) {
        if (t.kind !== 'trench') continue;
        const p = tilePos(t), d = (p.x - wx) ** 2 + (p.y - wy) ** 2;
        if (d < bd) { bd = d; best = t; }
      }
      // Hand the app's click handler a regular tile selection (only on charted water).
      const visible = (beam.on && inCone(probePos(vp0()).x, probePos(vp0()).y, beam.ang, wx, wy)) || (fog && fog.light[fogCell(fog, wx, wy)] > 0.5) || (fog && seen(fog, wx, wy));
      if (best && bd < (CELL * 0.6) ** 2 && visible) { floor.dataset.act = 'seltile'; floor.dataset.v = best.id; }
      else e.stopPropagation();
    }
  }, true);

  window.addEventListener('resize', () => applyCam());
}
