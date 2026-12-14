/**
 * The pilot games: Abyssal Navigator and Leviathan Assault (rules in core/minigames/*). Each opens in its own
 * full-screen layer outside #app (the app re-renders its markup; a canvas game must not be torn down by that):
 * a lobby (tiers, records, runs left, controls), then the game on a canvas at the display's pixel ratio with a
 * 30 Hz fixed-step simulation and interpolated drawing, then the result as the rules scored it.
 *
 * Controls: Navigator — drag left and right anywhere to steer the dive. Assault — drag along the bottom strip to
 * steer; tap (or hold) above it to fire torpedoes at that point. Pause: the button, or leaving the app.
 */
import type { CommandResult } from '../core/commands';
import type { GameState } from '../core/state';
import type { Grant } from '../monetization/catalog';
import * as Nv from '../core/minigames/navigator';
import * as As from '../core/minigames/assault';
import * as Rx from '../core/minigames/reactor';
import * as Wk from '../core/minigames/wreck';
import * as Dc from '../core/minigames/discovery';
import * as Ru from '../core/minigames/ruins';
import * as Wh from '../core/wrath';
import { playMg, type MgCue } from '../platform/sfx';
import { esc, sprite } from './html';
import { rIcons } from './compact';
import { fmtNum, fmtTime } from '../core/format';
import { eraLock, eraOf } from '../core/eras';
import { THEME_MULT, themeEndsAt, themeOf } from '../core/themeweek';

export type MgGame = 'nav' | 'assault' | 'reactor' | 'wreck' | 'disc' | 'ruins';
export interface BoardRow { rank: number; name: string; value: number; you: boolean }
export interface MgDeps { state: () => GameState; exec: (t: string, ...a: unknown[]) => Promise<CommandResult>; toast: (m: string, bad?: boolean) => void; onClose: () => void; /** Online: a leaderboard's top rows and your own. */ board?: (id: string) => Promise<{ rows: BoardRow[]; you: BoardRow | null } | null> }

// ---------------- Depths cards ----------------
export function pilotDeck(s: GameState): string {
  const nr = Nv.navRunsLeft(s), ar = As.assaultRunsLeft(s), n = Nv.nav(s), a = As.assault(s);
  const th = themeOf(Date.now());
  const card = (g: MgGame, art: string, title: string, line: string, badge: number) => `<button class="to-card mg-card k-${g}${th.game === g ? ' featured' : ''}" data-act="mgopen" data-v="${g}"><span class="to-art" style="background-image:url('${sprite(art)}')"></span>
    <span class="to-txt"><b>${title}</b><small>${line}</small></span>${badge ? `<em class="to-badge">${badge}</em>` : ''}${th.game === g ? `<i class="mg-feat">${th.icon} ×${THEME_MULT}</i>` : ''}</button>`;
  const era = eraOf(Date.now());
  return `<h3 class="to-sect">Pilot's Deck <small class="mg-era" title="${esc(era.blurb)}">${esc(era.name)}</small></h3>
    <div class="mg-theme"><b>${th.icon} ${esc(th.name)}</b><small>${esc(th.blurb)} Ends in ${fmtTime((themeEndsAt(Date.now()) - Date.now()) / 1000)}.</small></div><div class="to-grid mg-deck">
    ${card('nav', 'subs/striker', 'Abyssal Navigator', `Tier ${Math.min(Nv.NAV_TIERS, n.cleared + 1)} · best ${fmtNum(n.best)}`, nr)}
    ${card('assault', 'map/kraken', 'Leviathan Assault', `Encounter ${Math.min(As.AS_LEVELS, a.cleared + 1)} · best ${fmtNum(a.best)}`, ar)}
    ${card('wreck', 'map_sub_salvage', 'Wreck Recovery', `Site ${Math.min(Wk.WR_SITES, Wk.wreck(s).cleared + 1)} · ${Wk.wreck(s).relics} relic${Wk.wreck(s).relics === 1 ? '' : 's'} raised`, Wk.wreckRunsLeft(s))}
    ${card('disc', 'beast_angler', 'Abyssal Discovery', `${Dc.catalogued(s)}/${Dc.SPECIES.length} species · +${fmtNum(Dc.discoveryBonus(s))}% production`, Dc.discRunsLeft(s))}
    ${card('ruins', 'temple_arch', 'Forgotten Civilizations', `Site ${Math.min(Ru.RU_SITES, Ru.ruins(s).cleared + 1)} · ${Ru.ruins(s).tech} ancient tech`, Ru.ruinsRunsLeft(s))}
    ${card('reactor', 'magmacore', 'Reactor Technician', `Grid ${Math.min(Rx.RX_LEVELS, Rx.reactor(s).cleared + 1)} · ${Rx.totalStars(s)}/${Rx.RX_LEVELS * 3} stars`, Rx.reactorRunsLeft(s))}</div>`;
}

// ---------------- the layer ----------------
let root: HTMLDivElement | null = null;
let stopGame: (() => void) | null = null;
let deps: MgDeps | null = null;
let pick: Record<MgGame, number> = { nav: 0, assault: 0, reactor: 0, wreck: 0, disc: 0, ruins: 0 };

export const minigameOpen = () => !!root;
export function closeMinigame() {
  stopGame?.(); stopGame = null;
  root?.remove(); root = null;
  document.documentElement.classList.remove('mg-on');
  deps?.onClose(); deps = null;
}
export function openMinigame(game: MgGame, d: MgDeps) {
  closeMinigame();
  deps = d;
  root = document.createElement('div');
  root.className = 'mg-root';
  document.body.appendChild(root);
  document.documentElement.classList.add('mg-on');
  root.addEventListener('click', onClick);
  lobby(game);
}
function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mg]');
  if (!el || !root) return;
  const act = el.dataset.mg, v = el.dataset.v ?? '';
  if (act === 'close') closeMinigame();
  else if (act === 'tier') { const [g, n] = v.split(':'); pick[g as MgGame] = Number(n); lobby(g as MgGame); }
  else if (act === 'play') void play(v as MgGame);
  else if (act === 'lobby') { stopGame?.(); stopGame = null; lobby(v as MgGame); }
}

const back = (g: MgGame) => { const th = themeOf(Date.now()); return `<button class="mg-x" data-mg="close" aria-label="Close">✕</button>${th.game === g ? `<div class="mg-themebar">${th.icon} <b>${esc(th.name)}</b> · rewarded runs pay ×${THEME_MULT} resources and manuals</div>` : ''}`; };
function lobby(g: MgGame) {
  if (!root || !deps) return;
  const s = deps.state();
  if (g === 'reactor') { reactorLobby(s); return; }
  if (g === 'wreck') { wreckLobby(s); return; }
  if (g === 'disc') { discLobby(s); return; }
  if (g === 'ruins') { ruinsLobby(s); return; }
  if (g === 'nav') {
    const n = Nv.nav(s), left = Nv.navRunsLeft(s), open = Math.min(Nv.NAV_TIERS, n.cleared + 1);
    const t = pick.nav >= 1 && pick.nav <= open ? pick.nav : open; pick.nav = t;
    const tiers = Array.from({ length: Nv.NAV_TIERS }, (_, i) => i + 1).map((k) => {
      const el = eraLock('nav', k, Date.now()), lock = k > open || !!el, best = n.bestByTier[k] ?? 0, clear = n.firstClears.includes(k);
      return `<button class="mg-tier${k === t ? ' on' : ''}${lock ? ' locked' : ''}${clear ? ' clear' : ''}" ${lock ? 'disabled' : `data-mg="tier" data-v="nav:${k}"`}><b>${k}</b><small>${el ? `day ${el.day || '—'}` : lock ? '🔒' : best ? fmtNum(best) : clear ? '✓' : 'new'}</small></button>`;
    }).join('');
    root.innerHTML = `<div class="mg-lobby mg-l-nav">${back(g)}
      <div class="mg-hero"><img src="${sprite('subs/striker')}" alt="" draggable="false"><div><h2>ABYSSAL NAVIGATOR</h2><p>Pilot by hand through a living trench.</p></div></div>
      <div class="mg-stats"><span><small>RUNS TODAY</small><b>${left}/${Nv.NAV_RUNS_PER_DAY}</b></span><span><small>BEST</small><b>${fmtNum(n.best)}</b></span><span><small>WRECKS FOUND</small><b>${n.wrecks}</b></span><span><small>RELICS</small><b>${n.relics}</b></span></div>
      <h3>DIVE TIER</h3><div class="mg-tiers">${tiers}</div>
      <ul class="mg-how"><li><b>Steer</b> by dragging left and right anywhere on the screen.</li><li>Walls, stalactites and drifting <b>mines</b> crack the hull (3 plates). Hull patches mend one.</li>
        <li>Where the channel <b>splits</b>, the deep side carries more crystals and relics, and more danger. One branch hides a <b>wreck</b>.</li>
        <li>Vent currents shove you sideways; red <b>pressure pockets</b> crush a hull that hugs the right wall.</li></ul>
      <div class="mg-reward"><small>${left ? 'Rewarded run' : 'Practice run (records only): new runs at 00:00 UTC'}</small>${n.firstClears.includes(t) ? '' : `<span>First clear of tier ${t}:</span>${rIcons(Nv.navRewards(t, 0, 0, true).slice(1))}`}</div>
      <button class="btn glow mg-play" data-mg="play" data-v="nav">DIVE · TIER ${t}</button>${boardBox('mg_nav')}</div>`;
    void loadBoard('mg_nav');
  } else {
    const a = As.assault(s), left = As.assaultRunsLeft(s), open = Math.min(As.AS_LEVELS, a.cleared + 1);
    const l = pick.assault >= 1 && pick.assault <= open ? pick.assault : open; pick.assault = l;
    const beast = As.beastOf(l);
    const lv = Array.from({ length: As.AS_LEVELS }, (_, i) => i + 1).map((k) => {
      const el = eraLock('assault', k, Date.now()), lock = k > open || !!el, best = a.bestByLevel[k] ?? 0, clear = a.firstClears.includes(k);
      return `<button class="mg-tier${k === l ? ' on' : ''}${lock ? ' locked' : ''}${clear ? ' clear' : ''}" ${lock ? 'disabled' : `data-mg="tier" data-v="assault:${k}"`}><b>${k}</b><small>${el ? `day ${el.day || '—'}` : lock ? '🔒' : best ? fmtNum(best) : clear ? '✓' : 'new'}</small></button>`;
    }).join('');
    root.innerHTML = `<div class="mg-lobby mg-l-as">${back(g)}
      <div class="mg-hero"><img src="${sprite(beast.sprite)}" alt="" draggable="false"><div><h2>LEVIATHAN ASSAULT</h2><p>${esc(beast.name)} · ${esc(beast.title)} · ${fmtNum(As.maxHp(l))} hull</p></div></div>
      <div class="mg-stats"><span><small>RUNS TODAY</small><b>${left}/${As.AS_RUNS_PER_DAY}</b></span><span><small>BEST</small><b>${fmtNum(a.best)}</b></span><span><small>BEASTS SLAIN</small><b>${a.kills}</b></span></div>
      <h3>ENCOUNTER</h3><div class="mg-tiers">${lv}</div>
      <ul class="mg-how"><li><b>Steer</b> by dragging along the bottom strip. <b>Tap or hold</b> above it to fire: a torpedo detonates where you aim, so lead a moving beast.</li>
        <li>Armour takes 20%. <b>Flanks</b> ×1, <b>eyes</b> ×2.5 while they glow, the <b>${esc(beast.heart)}</b> ×5 for a moment after every slam.</li>
        <li>Read the warnings: a <b>red column</b> before a slam, a flash at the maw before an <b>ink volley</b>, a lit <b>gap</b> before a tail sweep.</li>
        <li>At ⅔ and ⅓ hull the beast <b>roars</b> into a new phase: faster, with new attacks.</li></ul>
      <div class="mg-reward"><small>${left ? 'Rewarded run' : 'Practice run (records only): new runs at 00:00 UTC'}</small>${a.firstClears.includes(l) ? '' : `<span>First kill of encounter ${l}:</span>${rIcons(As.assaultRewards(l, 0, false, true).slice(1))}`}</div>
      <button class="btn glow mg-play" data-mg="play" data-v="assault">ENGAGE · ENCOUNTER ${l}</button>${boardBox('mg_assault')}</div>`;
    void loadBoard('mg_assault');
  }
}

/** The real leaderboard (online only; offline the personal records above are the whole story). */
const boardBox = (id: string) => (deps?.board ? `<div class="mg-board" data-board="${id}"><h3>TOP PILOTS</h3><p class="meta">Loading…</p></div>` : '');
async function loadBoard(id: string) {
  if (!deps?.board) return;
  const r = await deps.board(id);
  const box = root?.querySelector<HTMLDivElement>(`[data-board="${id}"]`);
  if (!box) return;
  if (!r) { box.innerHTML = '<h3>TOP PILOTS</h3><p class="meta">Leaderboard unavailable right now.</p>'; return; }
  const row = (x: BoardRow) => `<div class="mg-brow${x.you ? ' you' : ''}"><b>${x.rank}</b><span>${esc(x.name)}</span><em>${fmtNum(x.value)}</em></div>`;
  box.innerHTML = `<h3>TOP PILOTS</h3>${r.rows.slice(0, 10).map(row).join('') || '<p class="meta">No runs on the board yet: be the first.</p>'}${r.you && !r.rows.slice(0, 10).some((x) => x.you) ? row(r.you) : ''}`;
}
async function play(g: MgGame) {
  if (!root || !deps) return;
  const tier = pick[g];
  const r = await deps.exec(g === 'disc' ? 'discstart' : `${g === 'nav' ? 'nav' : g === 'assault' ? 'assault' : g}start`, g === 'disc' ? Dc.ZONES[Math.max(0, tier - 1)].id : tier);
  if (!r.ok || !r.run) { deps.toast(r.reason ?? 'Could not start', true); return; }
  const { seed } = r.run as { seed: number };
  if (g === 'nav') runNav(seed, tier); else if (g === 'assault') runAssault(seed, tier); else if (g === 'wreck') runWreck(seed, tier); else if (g === 'disc') runDisc(seed, Dc.ZONES[Math.max(0, tier - 1)].id, (r.run as { cond: Dc.Conditions }).cond); else if (g === 'ruins') runRuins(seed, tier); else runReactor(seed, tier);
}

// ---------------- the game frame (canvas, HUD, pause, loop) ----------------
interface Frame { cv: HTMLCanvasElement; cx: CanvasRenderingContext2D; hud: HTMLDivElement; w: number; h: number; dpr: number; paused: boolean; ended: boolean }
function makeFrame(cls: string): Frame {
  root!.innerHTML = `<div class="mg-game ${cls}"><canvas></canvas><div class="mg-hud"></div>
    <button class="mg-pause" aria-label="Pause">❚❚</button><div class="mg-overlay" hidden></div></div>`;
  const cv = root!.querySelector('canvas')!, cx = cv.getContext('2d')!;
  const f: Frame = { cv, cx, hud: root!.querySelector('.mg-hud')!, w: 0, h: 0, dpr: 1, paused: false, ended: false };
  const fit = () => { f.dpr = Math.min(2, window.devicePixelRatio || 1); f.w = cv.clientWidth; f.h = cv.clientHeight; cv.width = Math.round(f.w * f.dpr); cv.height = Math.round(f.h * f.dpr); };
  fit();
  window.addEventListener('resize', fit);
  return f;
}
function pauseMenu(f: Frame, _g: MgGame, on: boolean) {
  const ov = root?.querySelector<HTMLDivElement>('.mg-overlay');
  if (!ov || f.ended) return;
  f.paused = on;
  ov.hidden = !on;
  if (on) ov.innerHTML = `<div class="mg-panel"><h2>PAUSED</h2><p>The run waits for you.</p><button class="btn glow" data-mgp="resume">RESUME</button><button class="btn ghost" data-mgp="quit">ABANDON RUN</button><small>An abandoned run still counts toward today's runs.</small></div>`;
}
/** The fixed-step loop: steps the simulation at 30 Hz, draws every animation frame with the blend between steps. */
function loop(f: Frame, g: MgGame, step: () => boolean, draw: (alpha: number, now: number) => void, onEnd: () => void): () => void {
  let acc = 0, last = performance.now(), raf = 0, stopped = false, countdown = 3, cdAt = last;
  const STEP = 1000 / 30;
  const vis = () => { if (document.hidden) pauseMenu(f, g, true); };
  document.addEventListener('visibilitychange', vis);
  window.addEventListener('blur', vis);
  const pauseBtn = root!.querySelector<HTMLButtonElement>('.mg-pause')!;
  pauseBtn.onclick = () => pauseMenu(f, g, !f.paused);
  root!.querySelector<HTMLDivElement>('.mg-overlay')!.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mgp]'); if (!b) return;
    if (b.dataset.mgp === 'resume') { pauseMenu(f, g, false); last = performance.now(); }
    if (b.dataset.mgp === 'quit') { f.ended = true; stop(); lobby(g); }
  };
  playMg('count');
  const frame = (now: number) => {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(250, now - last); last = now;
    if (countdown > 0) {
      if (now - cdAt >= 700) { countdown--; cdAt = now; playMg(countdown ? 'count' : 'go'); }
      draw(1, now);
      drawCountdown(f, countdown);
      return;
    }
    if (!f.paused && !f.ended) {
      acc += dt;
      while (acc >= STEP && !f.ended) { acc -= STEP; if (step()) { f.ended = true; window.setTimeout(onEnd, 1100); } }
    }
    draw(f.paused ? 1 : Math.min(1, acc / STEP), now);
  };
  raf = requestAnimationFrame(frame);
  const stop = () => { stopped = true; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); window.removeEventListener('blur', vis); };
  return stop;
}
function drawCountdown(f: Frame, n: number) {
  const c = f.cx; c.save(); c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
  c.fillStyle = 'rgba(0,8,20,.45)'; c.fillRect(0, 0, f.w, f.h);
  c.fillStyle = '#e6f7ff'; c.font = `900 ${Math.round(f.w * 0.24)}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = '#38bdf8'; c.shadowBlur = 30; c.fillText(n > 0 ? String(n) : 'GO', f.w / 2, f.h * 0.42); c.restore();
}

// Shared drawing helpers.
const imgs: Record<string, HTMLImageElement> = {};
function img(key: string): HTMLImageElement { let i = imgs[key]; if (!i) { i = new Image(); i.src = sprite(key); imgs[key] = i; } return i; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; glow?: boolean; text?: string }
function burst(ps: Particle[], x: number, y: number, n: number, color: string, speed: number, size: number, life = 0.7) {
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random()); ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: size * (0.5 + Math.random()), color, glow: true }); }
}
/** The sub's headlight: a cone drawn small and scaled up, so its edges come out soft. */
let cone: HTMLCanvasElement | null = null;
function coneSprite(): HTMLCanvasElement | null {
  if (cone) return cone;
  const oc = document.createElement('canvas'); oc.width = 40; oc.height = 48;
  const g = oc.getContext('2d'); if (!g) return null;
  const gr = g.createRadialGradient(20, 0, 1, 20, 6, 46); gr.addColorStop(0, 'rgba(160,220,255,.32)'); gr.addColorStop(0.45, 'rgba(120,190,255,.1)'); gr.addColorStop(1, 'rgba(120,190,255,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(18, 0); g.lineTo(4, 48); g.lineTo(36, 48); g.lineTo(22, 0); g.closePath(); g.fill();
  // A second pass at a quarter size and back: a cheap blur.
  const sm = document.createElement('canvas'); sm.width = 10; sm.height = 12; sm.getContext('2d')!.drawImage(oc, 0, 0, 10, 12);
  g.clearRect(0, 0, 40, 48); g.imageSmoothingEnabled = true; g.drawImage(sm, 0, 0, 40, 48);
  cone = oc; return cone;
}
/** A seamless rock texture (speckle, pits and strata), drawn once. */
let rockPat: CanvasPattern | null = null;
function rockPattern(c: CanvasRenderingContext2D): CanvasPattern | null {
  if (rockPat) return rockPat;
  const oc = document.createElement('canvas'); oc.width = oc.height = 160;
  const g = oc.getContext('2d'); if (!g) return null;
  g.fillStyle = '#14304a'; g.fillRect(0, 0, 160, 160);
  for (let i = 0; i < 26; i++) { const y = Math.random() * 160, a = 0.05 + Math.random() * 0.08; g.strokeStyle = `rgba(4,14,26,${a * 3})`; g.lineWidth = 1 + Math.random() * 3; g.beginPath(); for (let x = -10; x <= 170; x += 10) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 6); g.stroke(); }
  for (let i = 0; i < 900; i++) { const x = Math.random() * 160, y = Math.random() * 160, r = Math.random() * 1.6; g.fillStyle = Math.random() < 0.5 ? `rgba(110,170,215,${Math.random() * 0.18})` : `rgba(2,10,20,${Math.random() * 0.35})`; for (const dx of [0, -160, 160]) for (const dy of [0, -160, 160]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); } }
  for (let i = 0; i < 14; i++) { const x = Math.random() * 160, y = Math.random() * 160, r = 3 + Math.random() * 7; const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r); gr.addColorStop(0, 'rgba(0,6,14,.55)'); gr.addColorStop(1, 'rgba(0,6,14,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  rockPat = c.createPattern(oc, 'repeat');
  return rockPat;
}
function floatText(ps: Particle[], x: number, y: number, text: string, color: string) { ps.push({ x, y, vx: 0, vy: -14, life: 1, max: 1, size: 1, color, text }); }

// ---------------- Abyssal Navigator ----------------
function runNav(seed: number, tier: number) {
  const f = makeFrame('mg-g-nav');
  const sim = new Nv.NavSim(seed, tier);
  const inputs: Nv.NavInputs = [];
  let target = sim.y, lastQ = -1, px = sim.x, py = sim.y, shake = 0, flash = 0, flashColor = '255,60,60';
  const ps: Particle[] = [];
  const snow = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7 }));
  // Steering: the finger's x across the screen is the depth across the trench.
  const steer = (e: PointerEvent) => { if (f.paused || f.ended) return; const r = f.cv.getBoundingClientRect(); target = ((e.clientX - r.left) / r.width) * Nv.H; };
  f.cv.addEventListener('pointerdown', (e) => { f.cv.setPointerCapture(e.pointerId); steer(e); });
  f.cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') steer(e); });
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') target = Math.max(0, target - 6); if (e.key === 'ArrowRight') target = Math.min(Nv.H, target + 6); if (e.key === 'Escape' || e.key === 'p') pauseMenu(f, 'nav', !f.paused); };
  window.addEventListener('keydown', keys);
  const cue = (k: MgCue) => playMg(k);

  const step = () => {
    px = sim.x; py = sim.y;
    const q = Math.round(Math.max(0, Math.min(Nv.H, target)) * 4);
    if (q !== lastQ) { inputs.push([sim.tick, q]); lastQ = q; }
    for (const e of sim.step(q / 4)) {
      if (e.kind === 'hit') { shake = 10; flash = 0.5; flashColor = '255,60,60'; burst(ps, e.x, e.y, 18, '#ffb36b', 30, 1.4); cue(sim.hull > 0 ? 'hit' : 'crash'); if (navigator.vibrate) navigator.vibrate(60); }
      if (e.kind === 'mine') burst(ps, e.x, e.y, 30, '#ff5a3c', 45, 2);
      if (e.kind === 'crystal') { burst(ps, e.x, e.y, 6, '#7df9ff', 18, 0.9, 0.5); floatText(ps, e.x, e.y, '+25', '#7df9ff'); cue('pickup'); }
      if (e.kind === 'relic') { burst(ps, e.x, e.y, 16, '#ffd27a', 26, 1.3); floatText(ps, e.x, e.y, 'RELIC +250', '#ffd27a'); cue('relic'); }
      if (e.kind === 'patch') { floatText(ps, e.x, e.y, 'HULL +1', '#6ee7b7'); flash = 0.25; flashColor = '60,255,170'; cue('patch'); }
      if (e.kind === 'wreck') { floatText(ps, e.x, e.y, 'WRECK FOUND +400', '#fbbf24'); cue('relic'); }
      if (e.kind === 'pressure') floatText(ps, e.x, e.y, 'HULL CRUSHED', '#ff6b6b');
      if (e.kind === 'finish') cue('win');
    }
    return !!sim.done;
  };

  const draw = (alpha: number, now: number) => {
    const c = f.cx, W = f.w, Hh = f.h, k = W / Nv.H, t = now / 1000;
    const sx = px + (sim.x - px) * alpha, sy = py + (sim.y - py) * alpha;
    const camX = sx - (Hh * 0.24) / k;
    // world (x along, y across) → screen: across → screen x, along → screen y
    const X = (y: number) => y * k, Y = (x: number) => (x - camX) * k;
    c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const sh = shake > 0 ? shake : 0; shake *= 0.85;
    c.save(); c.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    // Water: deeper and darker with the run.
    const depthF = Math.min(1, sx / sim.course.length);
    const bg = c.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, `rgb(${6 - depthF * 4},${30 - depthF * 16},${54 - depthF * 26})`); bg.addColorStop(1, '#010810');
    c.fillStyle = bg; c.fillRect(-20, -20, W + 40, Hh + 40);
    // Far rock (parallax silhouettes).
    c.fillStyle = 'rgba(8,24,40,.8)';
    for (const side of [0, 1]) {
      c.beginPath(); c.moveTo(side ? W : 0, -10);
      for (let sy2 = -10; sy2 <= Hh + 20; sy2 += 14) { const wx = camX * 0.55 + sy2 / k; const n = Nv.walls({ seed: sim.course.seed + 999, tier: 1 }, wx); c.lineTo(side ? W - (Nv.H - n.bot) * k * 0.9 - 6 : n.top * k * 0.9 + 6, sy2); }
      c.lineTo(side ? W : 0, Hh + 20); c.closePath(); c.fill();
    }
    // Caustic light from above, drifting.
    const ca = img('map/caustics');
    if (ca.complete && ca.naturalWidth) { c.globalAlpha = 0.07 * (1 - depthF * 0.7); const sz = 260; const ox = (t * 12) % sz, oy = (-camX * k * 0.3) % sz; for (let yy = -sz + oy; yy < Hh; yy += sz) for (let xx = -sz + ox; xx < W; xx += sz) c.drawImage(ca, xx, yy, sz, sz); c.globalAlpha = 1; }
    // Zones under the walls.
    for (const z of sim.course.zones) {
      const y0 = Y(z.x0), y1 = Y(z.x1); if (y1 < -20 || y0 > Hh + 20) continue;
      if (z.kind === 'pressure') {
        const g = c.createLinearGradient(W * 0.55, 0, W, 0); g.addColorStop(0, 'rgba(255,40,40,0)'); g.addColorStop(1, `rgba(255,40,40,${0.28 + 0.1 * Math.sin(t * 5)})`);
        c.fillStyle = g; c.fillRect(W * 0.55, y0, W * 0.45, y1 - y0);
        c.fillStyle = 'rgba(255,120,120,.8)'; c.font = '800 10px system-ui'; c.textAlign = 'right'; c.fillText('PRESSURE', W - 8, y0 + 14);
      } else {
        c.strokeStyle = 'rgba(94,234,212,.35)'; c.lineWidth = 2;
        for (let i = 0; i < 9; i++) { const yy = y0 + ((i * 37 + t * 60) % Math.max(1, y1 - y0)); const dir = Math.sign(z.push); const x0 = W * (0.15 + ((i * 0.29) % 0.7)); const off = ((t * 90 * dir + i * 23) % 40 + 40) % 40; c.beginPath(); c.moveTo(x0 + off * dir - 12 * dir, yy); c.lineTo(x0 + off * dir + 12 * dir, yy); c.lineTo(x0 + off * dir + 6 * dir, yy - 4); c.stroke(); }
      }
    }
    // Walls and branch islands.
    const rock = (side: 0 | 1) => {
      c.beginPath(); c.moveTo(side ? W + 20 : -20, -20);
      for (let yy = -20; yy <= Hh + 24; yy += 6) { const w = Nv.walls(sim.course, camX + yy / k); c.lineTo(side ? X(w.bot) : X(w.top), yy); }
      c.lineTo(side ? W + 20 : -20, Hh + 24); c.closePath();
      const pat = rockPattern(c);
      if (pat) { pat.setTransform(new DOMMatrix().translateSelf(side ? 40 : 0, -((camX * k) % 160))); c.fillStyle = pat; c.fill(); }
      const g = c.createLinearGradient(side ? W : 0, 0, side ? W * 0.55 : W * 0.45, 0); g.addColorStop(0, 'rgba(2,8,16,.85)'); g.addColorStop(0.65, 'rgba(10,30,50,.25)'); g.addColorStop(1, 'rgba(70,130,180,.35)');
      c.fillStyle = g; c.fill();
      c.save(); c.clip(); c.strokeStyle = 'rgba(120,200,255,.5)'; c.lineWidth = 2.5; c.shadowColor = '#38bdf8'; c.shadowBlur = 8;
      c.beginPath(); for (let yy = -20; yy <= Hh + 24; yy += 6) { const w = Nv.walls(sim.course, camX + yy / k); const xx = side ? X(w.bot) : X(w.top); if (yy === -20) c.moveTo(xx, yy); else c.lineTo(xx, yy); } c.stroke(); c.restore();
    };
    rock(0); rock(1);
    for (const b of sim.course.branches) {
      const y0 = Y(b.x0), y1 = Y(b.x1); if (y1 < -20 || y0 > Hh + 20) continue;
      c.beginPath(); let first = true;
      for (let x = b.x0; x <= b.x1; x += 3) { const is = Nv.islandAt(sim.course, x); const yy = Y(x); const xx = X(is ? is.top : b.mid); if (first) { c.moveTo(xx, yy); first = false; } else c.lineTo(xx, yy); }
      for (let x = b.x1; x >= b.x0; x -= 3) { const is = Nv.islandAt(sim.course, x); c.lineTo(X(is ? is.bot : b.mid), Y(x)); }
      c.closePath();
      const pat = rockPattern(c);
      if (pat) { pat.setTransform(new DOMMatrix().translateSelf(80, -((camX * k) % 160))); c.fillStyle = pat; c.fill(); }
      const g = c.createLinearGradient(X(b.mid - b.half), 0, X(b.mid + b.half), 0); g.addColorStop(0, 'rgba(70,130,180,.4)'); g.addColorStop(0.5, 'rgba(2,8,16,.6)'); g.addColorStop(1, 'rgba(70,130,180,.4)');
      c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(120,200,255,.45)'; c.lineWidth = 2; c.stroke();
      // The deep channel's marker.
      const dx = b.deep === 'top' ? X((Nv.walls(sim.course, b.x0).top + b.mid - b.half) / 2) : X((b.mid + b.half + Nv.walls(sim.course, b.x0).bot) / 2);
      if (y0 > 30) { c.fillStyle = 'rgba(251,191,36,.9)'; c.font = '800 10px system-ui'; c.textAlign = 'center'; c.fillText('DEEP ▼', dx, y0 - 6); }
    }
    // Obstacles and pickups.
    for (const o of sim.course.obs) {
      const yy = Y(o.x); if (yy < -40 || yy > Hh + 40 || sim.taken.has(o.id)) continue;
      if (o.kind === 'spikeTop' || o.kind === 'spikeBot') {
        const w = Nv.walls(sim.course, o.x), base = o.kind === 'spikeTop' ? X(w.top) - 2 : X(w.bot) + 2, tip = o.kind === 'spikeTop' ? X(w.top + o.h!) : X(w.bot - o.h!);
        c.beginPath(); c.moveTo(base, yy - o.r * k); c.lineTo(tip, yy); c.lineTo(base, yy + o.r * k); c.closePath();
        const g = c.createLinearGradient(base, 0, tip, 0); g.addColorStop(0, '#15304a'); g.addColorStop(1, '#5b8db5'); c.fillStyle = g; c.fill();
        c.strokeStyle = 'rgba(160,220,255,.55)'; c.lineWidth = 1.2; c.stroke();
      } else if (o.kind === 'mine') {
        const mx = X(Nv.mineY(o, sim.tick)), r = o.r * k, pulse = 0.5 + 0.5 * Math.sin(t * 6 + o.id);
        c.strokeStyle = '#3b4a5c'; c.lineWidth = 2.2;
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + t * 0.4; c.beginPath(); c.moveTo(mx + Math.cos(a) * r * 0.8, yy + Math.sin(a) * r * 0.8); c.lineTo(mx + Math.cos(a) * r * 1.45, yy + Math.sin(a) * r * 1.45); c.stroke(); }
        const g = c.createRadialGradient(mx - r * 0.3, yy - r * 0.3, 1, mx, yy, r); g.addColorStop(0, '#6b7c8f'); g.addColorStop(1, '#1b2430'); c.fillStyle = g; c.beginPath(); c.arc(mx, yy, r, 0, Math.PI * 2); c.fill();
        c.fillStyle = `rgba(255,${60 + pulse * 60},40,${0.6 + pulse * 0.4})`; c.shadowColor = '#ff3b30'; c.shadowBlur = 12 * pulse; c.beginPath(); c.arc(mx, yy, r * 0.28, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
        const d = Math.abs(o.x - sim.x); if (d < 30) { c.strokeStyle = `rgba(255,70,50,${(1 - d / 30) * 0.5})`; c.lineWidth = 1; c.beginPath(); c.arc(mx, yy, r * (2 + pulse), 0, Math.PI * 2); c.stroke(); }
      } else if (o.kind === 'crystal') {
        const cx2 = X(o.y), r = o.r * k * 1.1, bob = Math.sin(t * 3 + o.id) * 2;
        c.save(); c.translate(cx2, yy + bob); c.rotate(t * 0.8 + o.id);
        c.shadowColor = '#22d3ee'; c.shadowBlur = 12; c.fillStyle = '#7df9ff';
        c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.6, 0); c.lineTo(0, r); c.lineTo(-r * 0.6, 0); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.25, -r * 0.1); c.lineTo(0, r * 0.2); c.closePath(); c.fill(); c.restore();
      } else if (o.kind === 'relic') {
        const im = img('relicbeacon'), s2 = o.r * k * 3; c.shadowColor = '#fbbf24'; c.shadowBlur = 20 + 8 * Math.sin(t * 4);
        if (im.complete && im.naturalWidth) c.drawImage(im, X(o.y) - s2 / 2, yy - s2 * 0.62, s2, s2 * 1.25); c.shadowBlur = 0;
      } else if (o.kind === 'patch') {
        const r = o.r * k * 1.2, cx2 = X(o.y); c.shadowColor = '#34d399'; c.shadowBlur = 14; c.fillStyle = '#064e3b'; c.strokeStyle = '#6ee7b7'; c.lineWidth = 2;
        c.beginPath(); c.arc(cx2, yy, r, 0, Math.PI * 2); c.fill(); c.stroke(); c.shadowBlur = 0; c.fillStyle = '#6ee7b7'; c.fillRect(cx2 - r * 0.55, yy - r * 0.16, r * 1.1, r * 0.32); c.fillRect(cx2 - r * 0.16, yy - r * 0.55, r * 0.32, r * 1.1);
      } else if (o.kind === 'wreck') {
        const im = img('map_ruin'), s2 = o.r * k * 3.2; c.globalAlpha = 0.95;
        if (im.complete && im.naturalWidth) c.drawImage(im, X(o.y) - s2 / 2, yy - s2 / 2, s2, s2 * 0.83); c.globalAlpha = 1;
        if (!sim.wreck) { c.fillStyle = '#fbbf24'; c.font = '800 10px system-ui'; c.textAlign = 'center'; c.fillText('WRECK', X(o.y), yy - s2 * 0.55); }
      }
    }
    // Marine snow.
    c.fillStyle = 'rgba(200,230,255,.5)';
    for (const p of snow) { const yy = ((p.y * Hh - camX * k * p.z * 0.6) % Hh + Hh) % Hh; c.globalAlpha = p.z * 0.6; c.fillRect(p.x * W + Math.sin(t + p.y * 9) * 3, yy, 1.5 * p.z, 1.5 * p.z); }
    c.globalAlpha = 1;
    // The sub: nose down, a headlight cone ahead, a bubble trail behind.
    const subX = X(sy), subY = Y(sx), tilt = Math.max(-0.5, Math.min(0.5, (target - sy) * 0.03));
    // The headlight: a soft additive cone that fades with distance.
    const beam = coneSprite();
    if (beam) { c.save(); c.globalCompositeOperation = 'lighter'; c.translate(subX, subY + 22); c.rotate(tilt * 0.6); c.drawImage(beam, -100, 0, 200, 240); c.restore(); }
    if (Math.random() < 0.6) ps.push({ x: sx - 2.5, y: sy + (Math.random() - 0.5) * 1.5, vx: -6, vy: (Math.random() - 0.5) * 4, life: 0.8, max: 0.8, size: 0.6 + Math.random() * 0.6, color: 'rgba(200,240,255,.7)' });
    const sub = img('subs/striker');
    if (sub.complete && sub.naturalWidth && !(sim.invuln > 0 && Math.floor(t * 12) % 2)) {
      const L = 2.4 * k * 6.8, Wd = L * (sub.naturalHeight / sub.naturalWidth);
      c.save(); c.translate(subX, subY); c.rotate(Math.PI / 2 - tilt); c.drawImage(sub, -L / 2, -Wd / 2, L, Wd); c.restore();
    }
    // Particles (world coordinates; text in screen space).
    const dt = 1 / 60;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]; p.life -= dt; if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; const a = p.life / p.max;
      if (p.text) { c.globalAlpha = a; c.fillStyle = p.color; c.font = '900 13px system-ui'; c.textAlign = 'center'; c.shadowColor = '#000'; c.shadowBlur = 4; c.fillText(p.text, X(p.y) + 14, Y(p.x) - (1 - a) * 30); c.shadowBlur = 0; continue; }
      c.globalAlpha = a; c.fillStyle = p.color; if (p.glow) { c.shadowColor = p.color; c.shadowBlur = 8; }
      c.beginPath(); c.arc(X(p.y), Y(p.x), p.size * k * 0.5, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
    }
    c.globalAlpha = 1;
    c.restore();
    // Hit flash and the depth vignette.
    if (flash > 0) { c.fillStyle = `rgba(${flashColor},${flash * 0.5})`; c.fillRect(0, 0, W, Hh); flash = Math.max(0, flash - 0.03); }
    const vg = c.createRadialGradient(W / 2, Hh * 0.35, Hh * 0.25, W / 2, Hh * 0.5, Hh * 0.8); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,4,10,.65)'); c.fillStyle = vg; c.fillRect(0, 0, W, Hh);
    hudNav();
  };
  let hudKey = '';
  const hudNav = () => {
    const pct = Math.min(100, (sim.x / sim.course.length) * 100);
    const key = `${sim.hull}|${Math.round(pct)}|${sim.score}|${Math.round(sim.pressure / 5)}`;
    if (key === hudKey) return; hudKey = key;
    f.hud.innerHTML = `<div class="mg-hull">${Array.from({ length: Nv.HULL_MAX }, (_, i) => `<i class="${i < sim.hull ? 'on' : ''}"></i>`).join('')}</div>
      <div class="mg-score"><b>${fmtNum(sim.score)}</b><small>TIER ${tier} · ${sim.crystals}✦ ${sim.relics ? `· ${sim.relics} relic${sim.relics === 1 ? '' : 's'}` : ''}${sim.wreck ? ' · wreck' : ''}</small></div>
      <div class="mg-depth"><i style="height:${pct}%"></i>${sim.course.branches.map((b) => `<u style="top:${(b.x0 / sim.course.length) * 100}%"></u>`).join('')}</div>
      ${sim.pressure > 0 ? `<div class="mg-press"><small>PRESSURE</small><i style="width:${sim.pressure}%"></i></div>` : ''}`;
  };
  const end = async () => {
    window.removeEventListener('keydown', keys);
    if (!deps || !root) return;
    const r = await deps.exec('navrun', tier, inputs);
    const run = r.run as Nv.NavResult | undefined;
    if (!r.ok || !run) { results('nav', `<h2>RUN NOT FILED</h2><p>${esc(r.reason ?? 'The server could not confirm this run.')}</p>`); return; }
    const title = run.done === 'finish' ? 'TRENCH CLEARED' : run.done === 'wrecked' ? 'HULL BREACHED' : 'OUT OF TIME';
    results('nav', `<h2 class="${run.done === 'finish' ? 'won' : 'lost'}">${title}</h2>${run.record ? '<em class="mg-rec">NEW RECORD</em>' : ''}
      <div class="mg-big">${fmtNum(run.score)}</div>
      <div class="mg-rows"><span>Distance<b>${fmtNum(run.distance)} m</b></span><span>Crystals<b>${run.crystals}</b></span><span>Relics<b>${run.relics}</b></span><span>Wreck<b>${run.wreck ? 'Found' : '—'}</b></span><span>Hull left<b>${run.hull}/${Nv.HULL_MAX}</b></span></div>
      ${run.firstClear ? `<p class="mg-first">Tier ${tier} cleared for the first time${tier < Nv.NAV_TIERS ? ` · Tier ${tier + 1} unlocked` : ''}</p>` : ''}
      ${run.grants.length ? `<div class="mg-grants">${rIcons(run.grants, 8)}</div>` : '<p class="meta">Practice run: records kept, no rewards.</p>'}`);
  };
  stopGame = loop(f, 'nav', step, draw, () => void end());
}

// ---------------- Leviathan Assault ----------------
/** Wrath of the Kraken: a 90-second sortie against the Covenant's shared Kraken, at its current phase. */
export async function openWrathSortie(role: Wh.WrathRole, d: MgDeps) {
  closeMinigame(); deps = d;
  const r = await d.exec('wrathstart', role);
  if (!r.ok || !r.run) { d.toast(r.reason ?? 'Could not take off', true); deps = null; return; }
  root = document.createElement('div'); root.className = 'mg-root'; document.body.appendChild(root); document.documentElement.classList.add('mg-on'); root.addEventListener('click', onClick);
  const { seed, phase } = r.run as { seed: number; phase: number };
  runAssault(seed, 6, { phase, role });
}
function runAssault(seed: number, level: number, sortie?: { phase: number; role: Wh.WrathRole }) {
  const f = makeFrame('mg-g-as');
  const sim = new As.AssaultSim(seed, level, sortie ? { phase: sortie.phase, ticks: Wh.SORTIE_TICKS, beast: 'kraken' } : undefined);
  const inp: As.AssaultInputs = { move: [], fire: [] };
  let target = sim.x, lastQ = -1, aim: [number, number] | null = null, tap: [number, number] | null = null, holding = false, prevX = sim.x, prevBx = sim.bx, prevBy = sim.by;
  let shake = 0, flash = 0, hitFlash = 0;
  const ps: Particle[] = [];
  const snow = Array.from({ length: 50 }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7 }));
  // Layout: the battlefield (100 × 160) fits the width; the steering strip is its bottom.
  const geo = () => { const k = Math.min(f.w / As.AS_W, (f.h - 40) / As.AS_H); return { k, ox: (f.w - As.AS_W * k) / 2, oy: Math.max(40, (f.h - As.AS_H * k) / 2 + 10) }; };
  const toWorld = (e: PointerEvent) => { const r = f.cv.getBoundingClientRect(), g = geo(); return { x: (e.clientX - r.left - g.ox) / g.k, y: (e.clientY - r.top - g.oy) / g.k }; };
  const STRIP = As.SUB_Y - 14;
  const pointer = (e: PointerEvent, down: boolean) => {
    if (f.paused || f.ended) return;
    const p = toWorld(e);
    if (p.y >= STRIP) { target = p.x; if (down) holding = false; }
    else if (down) { tap = [p.x, p.y]; aim = [p.x, p.y]; holding = true; } // a tap fires on the next ready step, even if released at once
    else if (holding) aim = [p.x, p.y];
  };
  f.cv.addEventListener('pointerdown', (e) => { f.cv.setPointerCapture(e.pointerId); pointer(e, true); });
  f.cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') pointer(e, false); });
  const up = () => { holding = false; aim = null; };
  f.cv.addEventListener('pointerup', up); f.cv.addEventListener('pointercancel', up);
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') target = Math.max(6, target - 8); if (e.key === 'ArrowRight') target = Math.min(94, target + 8); if (e.key === 'Escape' || e.key === 'p') pauseMenu(f, 'assault', !f.paused); };
  window.addEventListener('keydown', keys);

  const step = () => {
    prevX = sim.x; prevBx = sim.bx; prevBy = sim.by;
    const t = sim.tick + 1;
    const q = Math.round(Math.max(6, Math.min(94, target)) * 4);
    if (q !== lastQ) { inp.move.push([t, q]); lastQ = q; }
    let shot: [number, number] | null = null;
    const want = tap ?? (holding ? aim : null);
    if (want && sim.cd <= 0 && sim.shots.length < 3) {
      const ax = Math.round(Math.max(0, Math.min(As.AS_W, want[0])) * 4), ay = Math.round(Math.max(0, Math.min(As.SUB_Y - 8, want[1])) * 4);
      inp.fire.push([t, ax, ay]); shot = [ax / 4, ay / 4]; tap = null;
    }
    for (const e of sim.step(q / 4, shot)) {
      if (e.kind === 'fire') { playMg('torpedo'); burst(ps, e.x, e.y, 5, '#ffe9a8', 25, 1); }
      if (e.kind === 'weak') { playMg('weak'); hitFlash = 1; burst(ps, e.x, e.y, 22, e.part === 'heart' ? '#ff7a2f' : e.part?.startsWith('eye') ? '#ffd27a' : '#7df9ff', 40, 1.8); floatText(ps, e.x, e.y, `${e.dmg}${e.part === 'heart' ? ' ×5' : e.part?.startsWith('eye') ? ' ×2.5' : ''}`, e.part === 'heart' ? '#ff9f5a' : '#fff3c4'); }
      if (e.kind === 'armor') { playMg('armor'); burst(ps, e.x, e.y, 6, '#94a3b8', 20, 1); floatText(ps, e.x, e.y, String(e.dmg), '#94a3b8'); }
      if (e.kind === 'miss') burst(ps, e.x, e.y, 8, 'rgba(180,220,255,.8)', 18, 1.2);
      if (e.kind === 'warn') playMg('warn');
      if (e.kind === 'slam') { playMg('slam'); shake = 14; burst(ps, e.x, As.SUB_Y + 6, 26, '#9ca3af', 40, 2); }
      if (e.kind === 'volley') playMg('armor');
      if (e.kind === 'sweep') shake = 6;
      if (e.kind === 'hurt') { playMg('hit'); flash = 0.6; shake = 12; burst(ps, e.x, e.y, 18, '#ffb36b', 35, 1.5); if (navigator.vibrate) navigator.vibrate(70); }
      if (e.kind === 'phase') { playMg('roar'); shake = 18; floatText(ps, sim.bx, sim.by - 30, `PHASE ${sim.phase}`, '#fca5a5'); }
      if (e.kind === 'win') { playMg('win'); burst(ps, sim.bx, sim.by, 70, '#ffb36b', 70, 3, 1.4); }
      if (e.kind === 'lose') playMg('lose');
    }
    return !!sim.done;
  };

  const draw = (alpha: number, now: number) => {
    const c = f.cx, { k, ox, oy } = geo(), t = now / 1000, W = f.w, Hh = f.h;
    const X = (x: number) => ox + x * k, Y = (y: number) => oy + y * k;
    c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const bg = c.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, '#04172b'); bg.addColorStop(0.6, '#021020'); bg.addColorStop(1, '#01070f');
    c.fillStyle = bg; c.fillRect(0, 0, W, Hh);
    c.save(); const sh = shake; shake *= 0.86; c.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    const ca = img('map/caustics');
    if (ca.complete && ca.naturalWidth) { c.globalAlpha = 0.08; const sz = 240, o2 = (t * 10) % sz; for (let yy = -sz + o2; yy < Hh; yy += sz) for (let xx = -sz + o2 * 0.5; xx < W; xx += sz) c.drawImage(ca, xx, yy, sz, sz); c.globalAlpha = 1; }
    // Seabed.
    c.fillStyle = '#0a1a2a'; c.beginPath(); c.moveTo(0, Y(As.SUB_Y + 8));
    for (let x = 0; x <= As.AS_W; x += 5) c.lineTo(X(x), Y(As.SUB_Y + 8 + 3 * Math.sin(x * 0.7) + 2 * Math.sin(x * 0.23)));
    c.lineTo(W, Hh); c.lineTo(0, Hh); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(56,189,248,.25)'; c.setLineDash([4, 6]); c.beginPath(); c.moveTo(X(0), Y(STRIP)); c.lineTo(X(As.AS_W), Y(STRIP)); c.stroke(); c.setLineDash([]);
    // Telegraphs (under the beast).
    for (const a of sim.attacks) {
      const tt = sim.tick, warn = tt < a.hitAt, prog = warn ? (tt - a.warnAt) / Math.max(1, a.hitAt - a.warnAt) : 1;
      if (a.kind === 'slam') {
        const x0 = X(a.x - 9), wd = 18 * k;
        if (warn) { c.fillStyle = `rgba(255,40,40,${0.12 + prog * 0.3 + 0.08 * Math.sin(t * 20)})`; c.fillRect(x0, Y(sim.by + 20), wd, Y(As.AS_H) - Y(sim.by + 20)); c.fillStyle = '#ff6b6b'; c.font = '900 18px system-ui'; c.textAlign = 'center'; c.fillText('!', X(a.x), Y(As.SUB_Y - 22)); }
        else { c.strokeStyle = '#3b1d4a'; c.lineWidth = wd * 0.55; c.lineCap = 'round'; c.beginPath(); c.moveTo(X(sim.bx + (a.x - sim.bx) * 0.3), Y(sim.by + 15)); c.quadraticCurveTo(X(a.x + 6), Y(90), X(a.x), Y(As.SUB_Y + 4)); c.stroke(); c.strokeStyle = '#6d3a86'; c.lineWidth = wd * 0.25; c.stroke(); c.lineCap = 'butt'; }
      }
      if (a.kind === 'sweep') {
        const yy = Y(As.SUB_Y - 9), hh = 18 * k;
        if (warn) { c.fillStyle = `rgba(255,40,40,${0.15 + prog * 0.25})`; c.fillRect(X(0), yy, As.AS_W * k, hh); c.fillStyle = `rgba(52,211,153,${0.35 + 0.15 * Math.sin(t * 12)})`; c.fillRect(X(a.gap! - 8), yy, 16 * k, hh); c.fillStyle = '#6ee7b7'; c.font = '800 11px system-ui'; c.textAlign = 'center'; c.fillText('SAFE', X(a.gap!), yy - 4); }
        else { const fr = (sim.tick - a.hitAt) / (a.endAt - a.hitAt), front = a.dir === 1 ? fr * As.AS_W : As.AS_W - fr * As.AS_W; const g = c.createLinearGradient(X(front - 14 * a.dir!), 0, X(front), 0); g.addColorStop(0, 'rgba(120,60,160,0)'); g.addColorStop(1, 'rgba(160,90,210,.85)'); c.fillStyle = g; c.fillRect(Math.min(X(front - 14 * a.dir!), X(front)), yy, 14 * k, hh); c.fillStyle = 'rgba(52,211,153,.3)'; c.fillRect(X(a.gap! - 8), yy, 16 * k, hh); }
      }
      if (a.kind === 'volley' && warn) { c.fillStyle = `rgba(190,120,255,${0.3 + prog * 0.5})`; c.shadowColor = '#c084fc'; c.shadowBlur = 30; c.beginPath(); c.arc(X(sim.bx), Y(sim.by + 14), (4 + prog * 6) * k, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0; }
    }
    // The beast.
    const bx = prevBx + (sim.bx - prevBx) * alpha, by = prevBy + (sim.by - prevBy) * alpha, beast = sim.beast;
    const bi = img(beast.sprite), roar = sim.tick < sim.roarUntil;
    if (bi.complete && bi.naturalWidth) {
      const bw = beast.w * k * 1.35, bh = bw * (bi.naturalHeight / bi.naturalWidth), sc = roar ? 1 + 0.04 * Math.sin(t * 30) : 1;
      c.save(); c.translate(X(bx), Y(by)); c.scale(sc, sc);
      c.shadowColor = sim.phase === 3 ? '#ff4d4d' : sim.phase === 2 ? '#c084fc' : '#38bdf8'; c.shadowBlur = 24 + (roar ? 30 : 0);
      c.drawImage(bi, -bw / 2, -bh / 2, bw, bh); c.shadowBlur = 0;
      if (hitFlash > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = hitFlash * 0.35; c.drawImage(bi, -bw / 2, -bh / 2, bw, bh); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; hitFlash = Math.max(0, hitFlash - 0.08); }
      c.restore();
    }
    // Weak points: glowing marks where the rules put them.
    for (const w of beast.weak) {
      const open = sim.isOpen(w), x = X(bx + w.dx), y = Y(by + w.dy), r = w.r * k;
      const col = w.id === 'heart' ? '255,120,40' : w.id.startsWith('eye') ? '255,210,120' : '125,249,255';
      const pulse = 0.6 + 0.4 * Math.sin(t * (w.id === 'heart' ? 10 : 4) + w.dx);
      if (!open) { if (w.id !== 'heart') { c.strokeStyle = 'rgba(148,163,184,.25)'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, r * 0.8, 0, Math.PI * 2); c.stroke(); } continue; }
      const g = c.createRadialGradient(x, y, 0, x, y, r * 1.4); g.addColorStop(0, `rgba(${col},${0.75 * pulse})`); g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 1.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = `rgba(${col},${0.9})`; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
      if (w.id === 'heart') { c.fillStyle = '#ffd1a8'; c.font = '900 10px system-ui'; c.textAlign = 'center'; c.fillText('EXPOSED ×5', x, y - r - 6); }
    }
    // Ink, torpedoes, the sub.
    for (const kk of sim.ink) { c.fillStyle = '#2b0f3d'; c.shadowColor = '#c084fc'; c.shadowBlur = 10; c.beginPath(); c.ellipse(X(kk.x), Y(kk.y), 2.2 * k, 3 * k, Math.atan2(kk.vy, kk.vx) - Math.PI / 2, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0; c.fillStyle = 'rgba(192,132,252,.7)'; c.beginPath(); c.arc(X(kk.x) - 0.6 * k, Y(kk.y) - 0.8 * k, 0.8 * k, 0, Math.PI * 2); c.fill(); }
    for (const s of sim.shots) {
      const x = X(s.x), y = Y(s.y), a = Math.atan2(s.vy, s.vx);
      c.strokeStyle = 'rgba(255,233,168,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.cos(a) * 26, y - Math.sin(a) * 26); c.stroke();
      c.fillStyle = '#fff3c4'; c.shadowColor = '#fde68a'; c.shadowBlur = 12; c.beginPath(); c.arc(x, y, 2.2, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
      c.strokeStyle = 'rgba(253,230,138,.35)'; c.beginPath(); c.arc(X(s.tx), Y(s.ty), 4, 0, Math.PI * 2); c.stroke();
    }
    const subX = X(prevX + (sim.x - prevX) * alpha), subY = Y(As.SUB_Y), sub = img('subs/striker');
    if (sub.complete && sub.naturalWidth && !(sim.iframes > 0 && Math.floor(t * 14) % 2)) { const L = 21 * k, Wd = L * (sub.naturalHeight / sub.naturalWidth); c.save(); c.translate(subX, subY); c.rotate(-Math.PI / 2); c.drawImage(sub, -L / 2, -Wd / 2, L, Wd); c.restore(); }
    if (aim) { const ax = X(aim[0]), ay = Y(aim[1]); c.strokeStyle = 'rgba(253,230,138,.85)'; c.lineWidth = 1.5; c.beginPath(); c.arc(ax, ay, 9, 0, Math.PI * 2); c.moveTo(ax - 14, ay); c.lineTo(ax - 5, ay); c.moveTo(ax + 5, ay); c.lineTo(ax + 14, ay); c.moveTo(ax, ay - 14); c.lineTo(ax, ay - 5); c.moveTo(ax, ay + 5); c.lineTo(ax, ay + 14); c.stroke(); }
    // Snow and particles.
    for (const p of snow) { c.globalAlpha = p.z * 0.5; c.fillStyle = '#cfe8ff'; c.fillRect(p.x * W + Math.sin(t + p.y * 7) * 4, ((p.y * Hh + t * 14 * p.z) % Hh), 1.5 * p.z, 1.5 * p.z); }
    c.globalAlpha = 1;
    const dt = 1 / 60;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]; p.life -= dt; if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; const a = p.life / p.max;
      c.globalAlpha = a;
      if (p.text) { c.fillStyle = p.color; c.font = '900 14px system-ui'; c.textAlign = 'center'; c.shadowColor = '#000'; c.shadowBlur = 4; c.fillText(p.text, X(p.x), Y(p.y) - (1 - a) * 26); c.shadowBlur = 0; continue; }
      c.fillStyle = p.color; c.shadowColor = p.color; c.shadowBlur = 8; c.beginPath(); c.arc(X(p.x), Y(p.y), p.size * k * 0.5, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
    }
    c.globalAlpha = 1; c.restore();
    if (flash > 0) { c.fillStyle = `rgba(255,50,50,${flash * 0.45})`; c.fillRect(0, 0, W, Hh); flash = Math.max(0, flash - 0.03); }
    hudAs();
  };
  let hudKey = '';
  const hudAs = () => {
    const key = `${sim.hp}|${sim.hull}|${sim.phase}|${Math.floor(sim.tick / 30)}`;
    if (key === hudKey) return; hudKey = key;
    const left = Math.max(0, (sortie ? Wh.SORTIE_TICKS : As.AS_MAX_TICKS) - sim.tick) / 30;
    f.hud.innerHTML = sortie ? `<div class="mg-boss"><div class="mg-bn"><b>WRATH OF THE KRAKEN · ${sortie.role === 'striker' ? '⚔ STRIKER' : '🛡 WARDEN'}</b><small>PHASE ${sim.phase}/3 · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</small></div>
      <div class="mg-sortie">Damage <b>${fmtNum(sim.dealt)}</b>${sortie.role === 'warden' ? ` · keep your hull: each plate drains ${Wh.WARDEN_DRAIN} Wrath` : ''}</div></div>`
      : `<div class="mg-boss"><div class="mg-bn"><b>${esc(sim.beast.name)}</b><small>PHASE ${sim.phase}/3 · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</small></div>
      <div class="mg-bhp"><i style="width:${(sim.hp / sim.hpMax) * 100}%"></i><u style="left:33.3%"></u><u style="left:66.6%"></u></div></div>
      <div class="mg-hull as">${Array.from({ length: As.HULL }, (_, i) => `<i class="${i < sim.hull ? 'on' : ''}"></i>`).join('')}</div>
      <div class="mg-score as"><b>${fmtNum(sim.score)}</b><small>ENCOUNTER ${level}</small></div>`;
  };
  const end = async () => {
    window.removeEventListener('keydown', keys);
    if (!deps || !root) return;
    if (sortie) {
      const wr = await deps.exec('wrathrun', inp);
      const out = wr.run as { dmg: number; hull: number; role: Wh.WrathRole; grants: Grant[] } | undefined;
      results('assault', wr.ok && out ? `<h2 class="won">SORTIE COMPLETE</h2><div class="mg-big">${fmtNum(out.dmg)}</div>
        <div class="mg-rows"><span>Role<b>${out.role === 'striker' ? '⚔ Striker' : '🛡 Warden'}</b></span><span>Damage on the Kraken<b>${fmtNum(out.role === 'warden' ? Math.round(out.dmg / 2) : out.dmg)}${out.role === 'striker' ? ' (half if it is enraged)' : ''}</b></span><span>${out.role === 'warden' ? 'Wrath drained' : 'Wrath stirred'}<b>${out.role === 'warden' ? `up to ${out.hull * Wh.WARDEN_DRAIN}` : `+${Wh.STRIKE_WRATH}`}</b></span><span>Hull kept<b>${out.hull}/${As.HULL}</b></span></div>
        <p class="meta">Your sortie goes on your Covenant's Kraken now.</p><div class="mg-grants">${rIcons(out.grants, 6)}</div>` : `<h2>SORTIE NOT FILED</h2><p>${esc(wr.reason ?? 'The server could not confirm this sortie.')}</p>`, true);
      return;
    }
    const r = await deps.exec('assaultrun', level, inp);
    const run = r.run as As.AssaultResult | undefined;
    if (!r.ok || !run) { results('assault', `<h2>RUN NOT FILED</h2><p>${esc(r.reason ?? 'The server could not confirm this run.')}</p>`); return; }
    const won = run.done === 'win';
    results('assault', `<h2 class="${won ? 'won' : 'lost'}">${won ? 'BEAST SLAIN' : run.done === 'time' ? 'IT SLIPPED AWAY' : 'SUB DISABLED'}</h2>${run.record ? '<em class="mg-rec">NEW RECORD</em>' : ''}
      <div class="mg-big">${fmtNum(run.score)}</div>
      <div class="mg-rows"><span>Damage<b>${fmtNum(run.dealt)} / ${fmtNum(run.hpMax)}</b></span><span>Weak-point hits<b>${run.weakHits}/${run.landed}</b></span><span>Torpedoes<b>${run.fired}</b></span><span>Time<b>${Math.floor(run.seconds / 60)}:${String(run.seconds % 60).padStart(2, '0')}</b></span><span>Hull left<b>${run.hull}/${As.HULL}</b></span></div>
      ${run.firstClear ? `<p class="mg-first">Encounter ${level} defeated for the first time${level < As.AS_LEVELS ? ` · Encounter ${level + 1} unlocked` : ''}</p>` : ''}
      ${run.grants.length ? `<div class="mg-grants">${rIcons(run.grants, 8)}</div>` : '<p class="meta">Practice run: records kept, no rewards.</p>'}`);
  };
  stopGame = loop(f, 'assault', step, draw, () => void end());
}

// ---------------- Wreck Recovery ----------------
function wreckLobby(s: GameState) {
  const w = Wk.wreck(s), left = Wk.wreckRunsLeft(s), open = Math.min(Wk.WR_SITES, w.cleared + 1);
  const l = pick.wreck >= 1 && pick.wreck <= open ? pick.wreck : open; pick.wreck = l;
  const lv = Array.from({ length: Wk.WR_SITES }, (_, i) => i + 1).map((k) => {
    const el = eraLock('wreck', k, Date.now()), lock = k > open || !!el, best = w.best[k] ?? 0, clear = w.firstClears.includes(k);
    return `<button class="mg-tier${k === l ? ' on' : ''}${lock ? ' locked' : ''}${clear ? ' clear' : ''}" ${lock ? 'disabled' : `data-mg="tier" data-v="wreck:${k}"`}><b>${k}</b><small>${el ? `day ${el.day || '—'}` : lock ? '🔒' : best ? fmtNum(best) : clear ? '✓' : 'new'}</small></button>`;
  }).join('');
  root!.innerHTML = `<div class="mg-lobby mg-l-wr">${back('wreck')}
    <div class="mg-hero"><img src="${sprite('map_sub_salvage')}" alt="" draggable="false"><div><h2>WRECK RECOVERY</h2><p>Work the claw. Raise the cargo. Mind the urns.</p></div></div>
    <div class="mg-stats"><span><small>RUNS TODAY</small><b>${left}/${Wk.WR_RUNS_PER_DAY}</b></span><span><small>SITES</small><b>${w.cleared}/${Wk.WR_SITES}</b></span><span><small>RELICS RAISED</small><b>${w.relics}</b></span></div>
    <h3>WRECK SITE</h3><div class="mg-tiers">${lv}</div>
    <ul class="mg-how"><li><b>Drag</b> left and right to move the salvage sub. <b>Tap</b> (or press DROP) to lower the claw: it closes on whatever it lands on and hauls it up.</li>
      <li>The claw <b>swings</b> on its cable: stop smoothly, let it settle, then drop. Currents sway the line at deeper sites.</li>
      <li><b>Amphorae</b> shatter if the claw strikes them hard or from the side (−${Wk.AMPHORA_PENALTY}); land gently on top to raise one. <b>Urchins</b> fray the cable: three frays end the dive.</li>
      <li>Raise finds back to back for a <b>chain bonus</b>. Clear the site for a time bonus.</li></ul>
    <div class="mg-reward"><small>${left ? 'Rewarded run' : 'Practice run (records only): new runs at 00:00 UTC'}</small>${w.firstClears.includes(l) ? '' : `<span>First recovery of site ${l}:</span>${rIcons(Wk.wreckRewards(l, 0, 0, true).slice(1))}`}</div>
    <button class="btn glow mg-play" data-mg="play" data-v="wreck">DIVE · SITE ${l}</button>${boardBox('mg_wreck')}</div>`;
  void loadBoard('mg_wreck');
}
function drawItem(c: CanvasRenderingContext2D, o: Wk.Item, x: number, y: number, k: number, t: number) {
  const r = o.r * k;
  if (o.kind === 'crate') {
    c.save(); c.translate(x, y); c.rotate(((o.id % 5) - 2) * 0.06);
    const g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#6b4a2b'); g.addColorStop(1, '#3b2614'); c.fillStyle = g; c.fillRect(-r, -r * 0.85, r * 2, r * 1.7);
    c.strokeStyle = '#1f1309'; c.lineWidth = 2; c.strokeRect(-r, -r * 0.85, r * 2, r * 1.7);
    c.fillStyle = '#4b6b86'; c.fillRect(-r, -r * 0.2, r * 2, r * 0.4); c.fillRect(-r * 0.2, -r * 0.85, r * 0.4, r * 1.7);
    c.restore();
  } else if (o.kind === 'gear' || o.kind === 'artifact' || o.kind === 'relic') {
    const key = o.kind === 'gear' ? `gear/${['harpoon', 'helm', 'rebreather', 'exosuit'][o.id % 4]}` : 'relicbeacon', im = img(key), sz = r * (o.kind === 'gear' ? 2.6 : 2.8);
    c.shadowColor = o.kind === 'relic' ? '#fbbf24' : o.kind === 'artifact' ? '#a78bfa' : '#38bdf8'; c.shadowBlur = o.kind === 'relic' ? 18 + 6 * Math.sin(t * 4) : 10;
    if (im.complete && im.naturalWidth) { if (o.kind === 'artifact') c.filter = 'hue-rotate(200deg) saturate(1.4)'; c.drawImage(im, x - sz / 2, y - sz / 2, sz, sz * (im.naturalHeight / im.naturalWidth)); c.filter = 'none'; }
    c.shadowBlur = 0;
  } else if (o.kind === 'amphora') {
    c.save(); c.translate(x, y);
    const g = c.createLinearGradient(-r, 0, r, 0); g.addColorStop(0, '#7c3a1d'); g.addColorStop(0.5, '#c2703d'); g.addColorStop(1, '#6b2f15'); c.fillStyle = g;
    c.beginPath(); c.moveTo(-r * 0.25, -r * 1.1); c.lineTo(r * 0.25, -r * 1.1); c.quadraticCurveTo(r * 0.3, -r * 0.6, r * 0.9, -r * 0.2); c.quadraticCurveTo(r * 1.05, r * 0.7, r * 0.2, r * 1.05); c.lineTo(-r * 0.2, r * 1.05); c.quadraticCurveTo(-r * 1.05, r * 0.7, -r * 0.9, -r * 0.2); c.quadraticCurveTo(-r * 0.3, -r * 0.6, -r * 0.25, -r * 1.1); c.fill();
    c.strokeStyle = 'rgba(30,10,4,.7)'; c.lineWidth = 1.2; c.stroke(); c.strokeStyle = 'rgba(250,210,160,.5)'; c.beginPath(); c.moveTo(-r * 0.7, 0); c.quadraticCurveTo(0, r * 0.2, r * 0.7, 0); c.stroke();
    c.restore();
  } else {
    c.save(); c.translate(x, y); c.strokeStyle = '#1e1b2e'; c.lineWidth = 1.6;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); c.lineTo(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5); c.stroke(); }
    const g = c.createRadialGradient(-r * 0.2, -r * 0.2, 0, 0, 0, r * 0.75); g.addColorStop(0, '#6d28d9'); g.addColorStop(1, '#140a24'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 0.75, 0, Math.PI * 2); c.fill();
    c.restore();
  }
}
function runWreck(seed: number, level: number) {
  const f = makeFrame('mg-g-wr');
  const sim = new Wk.WreckSim(seed, level), inp: Wk.WreckInputs = { move: [], drop: [] };
  let target = sim.subX, lastQ = -1, dropQueued = false, psx = sim.subX, pcx = sim.cx, pcy = sim.cy, shake = 0;
  const ps: Particle[] = [], pass = Wk.passMark(sim.site);
  const geo = () => { const k = Math.min(f.w / Wk.WR_W, (f.h - 120) / Wk.WR_H); return { k, ox: (f.w - Wk.WR_W * k) / 2, oy: 64 }; };
  let downAt = 0, downX = 0, moved = false;
  f.cv.addEventListener('pointerdown', (e) => { f.cv.setPointerCapture(e.pointerId); downAt = performance.now(); downX = e.clientX; moved = false; });
  f.cv.addEventListener('pointermove', (e) => {
    if (!(e.buttons || e.pointerType === 'touch') || f.paused || f.ended) return;
    if (Math.abs(e.clientX - downX) > 8) moved = true;
    if (moved) { const r = f.cv.getBoundingClientRect(), g = geo(); target = (e.clientX - r.left - g.ox) / g.k; }
  });
  f.cv.addEventListener('pointerup', () => { if (!moved && performance.now() - downAt < 350 && !f.paused && !f.ended) dropQueued = true; });
  const dropBtn = document.createElement('button'); dropBtn.className = 'wr-drop'; dropBtn.textContent = 'DROP'; dropBtn.onclick = () => { if (!f.paused && !f.ended) dropQueued = true; };
  root!.querySelector('.mg-game')!.appendChild(dropBtn);
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') target = Math.max(6, target - 5); if (e.key === 'ArrowRight') target = Math.min(94, target + 5); if (e.key === ' ' || e.key === 'ArrowDown') dropQueued = true; if (e.key === 'Escape' || e.key === 'p') pauseMenu(f, 'wreck', !f.paused); };
  window.addEventListener('keydown', keys);
  const step = () => {
    psx = sim.subX; pcx = sim.cx; pcy = sim.cy;
    const t = sim.tick + 1, q = Math.round(Math.max(6, Math.min(94, target)) * 4);
    if (q !== lastQ) { inp.move.push([t, q]); lastQ = q; }
    const drop = dropQueued && sim.mode === 'idle';
    if (drop) inp.drop.push(t);
    if (sim.mode === 'idle') dropQueued = false;
    for (const e of sim.step(q / 4, drop)) {
      if (e.kind === 'drop') playMg('count');
      if (e.kind === 'grab') playMg('armor');
      if (e.kind === 'miss') floatText(ps, e.x, e.y, 'EMPTY', '#94a3b8');
      if (e.kind === 'bank') { playMg(e.item === 'relic' ? 'relic' : 'pickup'); floatText(ps, e.x, e.y + 10, `+${e.value} ${Wk.ITEM[e.item!].label}`, e.item === 'relic' ? '#ffd27a' : '#7df9ff'); burst(ps, e.x, e.y + 4, 12, '#7df9ff', 25, 1); }
      if (e.kind === 'shatter') { playMg('hit'); shake = 8; burst(ps, e.x, e.y, 22, '#c2703d', 30, 1.4); floatText(ps, e.x, e.y, `SHATTERED −${Wk.AMPHORA_PENALTY}`, '#fca5a5'); }
      if (e.kind === 'fray') { playMg('hit'); shake = 10; burst(ps, e.x, e.y, 16, '#a78bfa', 28, 1.2); floatText(ps, e.x, e.y, 'CABLE FRAYED', '#fca5a5'); if (navigator.vibrate) navigator.vibrate(60); }
      if (e.kind === 'snap') playMg('crash');
      if (e.kind === 'end') playMg(sim.done === 'cleared' ? 'win' : sim.score >= pass ? 'win' : 'lose');
    }
    return !!sim.done;
  };
  const draw = (alpha: number, now: number) => {
    const c = f.cx, { k, ox, oy } = geo(), t = now / 1000, W = f.w, Hh = f.h, s = sim.site;
    const X = (x: number) => ox + x * k, Y = (y: number) => oy + y * k;
    c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const bg = c.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, '#0b4a6e'); bg.addColorStop(0.25, '#06304d'); bg.addColorStop(1, '#010c18');
    c.fillStyle = bg; c.fillRect(0, 0, W, Hh);
    c.save(); const sh = shake; shake *= 0.85; c.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    // Light shafts from the surface.
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) { const x0 = W * (0.1 + i * 0.2) + Math.sin(t * 0.3 + i) * 20; const g = c.createLinearGradient(0, Y(Wk.TOP_Y), 0, Hh * 0.8); g.addColorStop(0, 'rgba(140,210,255,.10)'); g.addColorStop(1, 'rgba(140,210,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x0 - 12, Y(Wk.TOP_Y)); c.lineTo(x0 + 12, Y(Wk.TOP_Y)); c.lineTo(x0 + 60, Hh * 0.8); c.lineTo(x0 - 30, Hh * 0.8); c.closePath(); c.fill(); }
    c.restore();
    // The wreck behind the finds.
    const hull = img('map_ruin'); if (hull.complete && hull.naturalWidth) { c.globalAlpha = 0.35; const hw = Wk.WR_W * k * 0.95; c.drawImage(hull, X(Wk.WR_W * 0.03), Y(s.floor[0] - 46), hw, hw * (hull.naturalHeight / hull.naturalWidth)); c.globalAlpha = 1; }
    // Seabed.
    c.beginPath(); c.moveTo(X(0), Hh); for (let i = 0; i < s.floor.length; i++) c.lineTo(X(i * 2), Y(s.floor[i])); c.lineTo(X(Wk.WR_W), Hh); c.closePath();
    const pat = rockPattern(c); if (pat) { pat.setTransform(new DOMMatrix()); c.fillStyle = pat; c.fill(); }
    const sg = c.createLinearGradient(0, Y(s.floor[0] - 10), 0, Hh); sg.addColorStop(0, 'rgba(194,160,110,.35)'); sg.addColorStop(1, 'rgba(0,0,0,.6)'); c.fillStyle = sg; c.fill();
    // Surface line.
    c.strokeStyle = 'rgba(180,230,255,.5)'; c.lineWidth = 2; c.beginPath(); for (let x = 0; x <= Wk.WR_W; x += 2) c.lineTo(X(x), Y(Wk.TOP_Y - 6) + Math.sin(x * 0.4 + t * 2) * 1.5); c.stroke();
    // Finds.
    for (const o of s.items) { if (o.gone && o !== sim.held) continue; if (o === sim.held) continue; drawItem(c, o, X(o.x), Y(o.y), k, t); }
    // Cable, claw and what it carries.
    const sx = psx + (sim.subX - psx) * alpha, cx = pcx + (sim.cx - pcx) * alpha, cy = pcy + (sim.cy - pcy) * alpha;
    c.strokeStyle = sim.frays ? `rgba(255,${200 - sim.frays * 50},${200 - sim.frays * 60},.9)` : 'rgba(210,230,240,.9)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(X(sx), Y(Wk.TOP_Y)); c.quadraticCurveTo(X((sx + cx) / 2 + (cx - sx) * 0.1), Y((Wk.TOP_Y + cy) / 2), X(cx), Y(cy)); c.stroke();
    if (sim.held) drawItem(c, sim.held, X(cx), Y(cy + Wk.CLAW_R + sim.held.r * 0.6), k, t);
    const open = sim.mode === 'grab' ? sim.grabT / 8 : sim.held ? 0 : 1, cr = Wk.CLAW_R * k * 1.5;
    c.save(); c.translate(X(cx), Y(cy)); c.strokeStyle = '#cbd5e1'; c.lineWidth = 2.6; c.lineCap = 'round';
    c.fillStyle = '#64748b'; c.beginPath(); c.arc(0, 0, cr * 0.45, 0, Math.PI * 2); c.fill();
    for (const side of [-1, 0, 1]) { const a = side * (0.35 + open * 0.55); c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(a) * cr * 1.1, Math.cos(a) * cr * 0.9); c.lineTo(Math.sin(a * 0.4) * cr * 0.7, Math.cos(a) * cr * 1.5); c.stroke(); }
    c.restore();
    if (sim.mode === 'idle') { c.strokeStyle = 'rgba(253,230,138,.35)'; c.setLineDash([3, 5]); c.beginPath(); c.moveTo(X(cx), Y(cy + 4)); c.lineTo(X(cx), Y(Wk.floorAt(s, cx))); c.stroke(); c.setLineDash([]); }
    // The salvage sub on the surface line.
    const sub = img('subs/scout'); if (sub.complete && sub.naturalWidth) { const L = 20 * k, Wd = L * (sub.naturalHeight / sub.naturalWidth); c.save(); c.translate(X(sx), Y(Wk.TOP_Y - 3)); if (sim.subV < -1) c.scale(-1, 1); c.drawImage(sub, -L / 2, -Wd / 2, L, Wd); c.restore(); }
    // Particles.
    const dt = 1 / 60;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]; p.life -= dt; if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; const a = p.life / p.max; c.globalAlpha = a;
      if (p.text) { c.fillStyle = p.color; c.font = '900 13px system-ui'; c.textAlign = 'center'; c.shadowColor = '#000'; c.shadowBlur = 4; c.fillText(p.text, X(p.x), Y(p.y) - (1 - a) * 24); c.shadowBlur = 0; continue; }
      c.fillStyle = p.color; c.beginPath(); c.arc(X(p.x), Y(p.y), p.size * k * 0.5, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1; c.restore();
    hudWr();
  };
  let hudKey = '';
  const hudWr = () => {
    const key = `${sim.score}|${Math.ceil(sim.timeLeft)}|${sim.frays}|${sim.combo}`;
    if (key === hudKey) return; hudKey = key;
    f.hud.innerHTML = `<div class="mg-score"><b>${fmtNum(sim.score)}</b><small>SITE ${level} · ${Math.floor(sim.timeLeft / 60)}:${String(Math.ceil(sim.timeLeft % 60) % 60).padStart(2, '0')}${sim.combo > 1 ? ` · CHAIN ×${sim.combo}` : ''}</small></div>
      <div class="wr-cable">${Array.from({ length: Wk.FRAYS }, (_, i) => `<i class="${i < Wk.FRAYS - sim.frays ? 'on' : ''}"></i>`).join('')}<small>CABLE</small></div>
      <div class="wr-pass"><small>RECOVERY TARGET ${fmtNum(pass)}</small><i style="width:${Math.min(100, (sim.score / pass) * 100)}%"></i></div>`;
  };
  const end = async () => {
    window.removeEventListener('keydown', keys);
    if (!deps || !root) return;
    const r = await deps.exec('wreckrun', level, inp);
    const run = r.run as Wk.WreckResult | undefined;
    if (!r.ok || !run) { results('wreck', `<h2>RUN NOT FILED</h2><p>${esc(r.reason ?? 'The server could not confirm this run.')}</p>`); return; }
    const b = run.banked;
    results('wreck', `<h2 class="${run.passed ? 'won' : 'lost'}">${run.done === 'snap' ? 'CABLE SNAPPED' : run.passed ? (run.done === 'cleared' ? 'SITE CLEARED' : 'SITE RECOVERED') : 'TARGET MISSED'}</h2>${run.record ? '<em class="mg-rec">NEW RECORD</em>' : ''}
      <div class="mg-big">${fmtNum(run.score)}</div>
      <div class="mg-rows"><span>Crates · equipment<b>${b.crate} · ${b.gear}</b></span><span>Artifacts · relics<b>${b.artifact} · ${b.relic}</b></span><span>Amphorae raised · shattered<b>${b.amphora} · ${run.shattered}</b></span><span>Recovery target<b>${fmtNum(run.pass)}</b></span></div>
      ${run.firstClear ? `<p class="mg-first">Site ${level} recovered for the first time${level < Wk.WR_SITES ? ` · Site ${level + 1} unlocked` : ''}</p>` : ''}
      ${run.grants.length ? `<div class="mg-grants">${rIcons(run.grants, 8)}</div>` : '<p class="meta">Practice run: records kept, no rewards.</p>'}`);
  };
  stopGame = loop(f, 'wreck', step, draw, () => void end());
}

// ---------------- Abyssal Discovery ----------------
const RARITY_COL: Record<Dc.Rarity, string> = { common: '#94a3b8', uncommon: '#34d399', rare: '#60a5fa', legendary: '#f59e0b' };
function discLobby(s: GameState) {
  const d = Dc.disc(s), left = Dc.discRunsLeft(s), n = Dc.catalogued(s), cond = Dc.conditionsOf(s);
  const open = Dc.ZONES.filter((z, i) => Dc.zoneOpen(s, z.id) && !eraLock('disc', i + 1, Date.now())).length;
  const zi = pick.disc >= 1 && pick.disc <= open ? pick.disc : open; pick.disc = zi;
  const zones = Dc.ZONES.map((z, i) => { const el = eraLock('disc', i + 1, Date.now()), ok = Dc.zoneOpen(s, z.id) && !el; return `<button class="mg-zone${i + 1 === zi ? ' on' : ''}${ok ? '' : ' locked'}" ${ok ? `data-mg="tier" data-v="disc:${i + 1}"` : 'disabled'}><b>${esc(z.name)}</b><small>${ok ? `${fmtNum(z.depth)} m` : el ? `🔒 Trench day ${el.day}` : `🔒 ${z.open} species`}</small></button>`; }).join('');
  const cat = Dc.SPECIES.map((x) => { const st = d.best[x.id] ?? 0, seen = (d.seen[x.id] ?? 0) > 0;
    return `<div class="dc-entry${st ? ' got' : ''}" title="${esc(st ? x.lore : seen ? 'Glimpsed, but no good photo yet' : 'Undiscovered')}"><span class="dc-ph"><img src="${sprite(x.sprite)}" alt="" draggable="false" class="${st ? '' : 'sil'}"></span>
      <b>${st || seen ? esc(x.name) : '???'}</b><small style="color:${RARITY_COL[x.rarity]}">${x.rarity}${x.when !== 'any' ? ` · ${x.when === 'night' ? '🌙 night' : '🌀 storm'}` : ''}</small><em>${st ? '★'.repeat(st) : ''}</em></div>`; }).join('');
  const next = Dc.MILESTONES.find((m) => !d.milestones.includes(m.at));
  root!.innerHTML = `<div class="mg-lobby mg-l-dc">${back('disc')}
    <div class="mg-hero"><img src="${sprite('beast_angler')}" alt="" draggable="false"><div><h2>ABYSSAL DISCOVERY</h2><p>Photograph the deep. Fill the Observation Catalogue.</p></div></div>
    <div class="mg-stats"><span><small>RUNS TODAY</small><b>${left}/${Dc.DC_RUNS_PER_DAY}</b></span><span><small>CATALOGUED</small><b>${n}/${Dc.SPECIES.length}</b></span><span><small>PRODUCTION</small><b>+${fmtNum(Dc.discoveryBonus(s))}%</b></span></div>
    <div class="dc-cond"><span class="${cond.night ? 'on' : ''}">🌙 ${cond.night ? 'Night: night species are out' : 'Day (night is 00:00–06:00 UTC)'}</span><span class="${cond.storm ? 'on' : ''}">🌀 ${cond.storm ? 'Pressure Storm: storm species stir' : 'No storm'}</span></div>
    <h3>DIVE ZONE</h3><div class="mg-zones">${zones}</div>
    <ul class="mg-how"><li><b>Drag</b> to aim the flashlight camera; <b>SNAP</b> to take a photo. ${Dc.DC_SHOTS} shots, ${Dc.DC_SECONDS} seconds.</li>
      <li>Centre the creature, fill the frame, and catch it still for ★★★. Each species photographed adds <b>+${Dc.BONUS_PER_SPECIES}% production</b> for good.</li></ul>
    ${next ? `<div class="mg-reward"><span>Next milestone at ${next.at} species:</span>${rIcons(next.grants)}</div>` : ''}
    <button class="btn glow mg-play" data-mg="play" data-v="disc">DIVE · ${esc(Dc.ZONES[zi - 1].name.toUpperCase())}</button>
    <h3>OBSERVATION CATALOGUE</h3><div class="dc-cat">${cat}</div></div>`;
}
function runDisc(seed: number, zone: Dc.Zone, cond: Dc.Conditions) {
  const f = makeFrame('mg-g-dc');
  const passes = Dc.buildDive(seed, zone, cond), inp: Dc.DiscInputs = { aim: [], snap: [] }, photos: Dc.Photo[] = [];
  let tick = 0, vx = Dc.DC_W / 2, vy = Dc.DC_H / 2, tx = vx, ty = vy, lastAim = '', snapQ = false, flash = 0, toast2: { text: string; at: number } | null = null;
  const dark = document.createElement('canvas');
  const geo = () => { const k = Math.min(f.w / Dc.DC_W, (f.h - 60) / Dc.DC_H); return { k, ox: (f.w - Dc.DC_W * k) / 2, oy: (f.h - Dc.DC_H * k) / 2 + 10 }; };
  const aimAt = (e: PointerEvent) => { if (f.paused || f.ended) return; const r = f.cv.getBoundingClientRect(), g = geo(); tx = (e.clientX - r.left - g.ox) / g.k; ty = (e.clientY - r.top - g.oy) / g.k - 12; };
  f.cv.addEventListener('pointerdown', (e) => { f.cv.setPointerCapture(e.pointerId); aimAt(e); });
  f.cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') aimAt(e); });
  const snapBtn = document.createElement('button'); snapBtn.className = 'dc-snap'; snapBtn.innerHTML = '<span>SNAP</span>'; snapBtn.onclick = () => { if (!f.paused && !f.ended) snapQ = true; };
  root!.querySelector('.mg-game')!.appendChild(snapBtn);
  const keys = (e: KeyboardEvent) => { if (e.key === ' ') snapQ = true; if (e.key === 'Escape' || e.key === 'p') pauseMenu(f, 'disc', !f.paused); };
  window.addEventListener('keydown', keys);
  const step = () => {
    tick++;
    // The camera eases toward the finger (inputs are the eased position, so the server judges what was shown).
    vx += (Math.max(0, Math.min(Dc.DC_W, tx)) - vx) * 0.35; vy += (Math.max(0, Math.min(Dc.DC_H, ty)) - vy) * 0.35;
    const qx = Math.round(vx * 4), qy = Math.round(vy * 4), key = `${qx},${qy}`;
    if (key !== lastAim) { inp.aim.push([tick, qx, qy]); lastAim = key; }
    if (snapQ && photos.length < Dc.DC_SHOTS) {
      snapQ = false; inp.snap.push(tick);
      const ph = Dc.judge(passes, tick, qx / 4, qy / 4); photos.push(ph); flash = 1;
      playMg(ph.stars >= 3 ? 'relic' : ph.stars ? 'pickup' : 'armor');
      toast2 = { text: ph.species ? `${Dc.SPECIES_BY_ID[ph.species].name} ${'★'.repeat(ph.stars) || '· blurry'}` : 'Nothing in frame', at: performance.now() };
    }
    snapQ = false;
    return tick >= Dc.DC_SECONDS * Dc.DC_HZ || photos.length >= Dc.DC_SHOTS;
  };
  const draw = (alpha: number, now: number) => {
    const c = f.cx, { k, ox, oy } = geo(), t = now / 1000, W = f.w, Hh = f.h;
    const X = (x: number) => ox + x * k, Y = (y: number) => oy + y * k;
    c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const zd = Dc.ZONES.findIndex((z) => z.id === zone) / 3;
    const bg = c.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, `rgb(${8 - zd * 6},${40 - zd * 30},${62 - zd * 44})`); bg.addColorStop(1, '#010509'); c.fillStyle = bg; c.fillRect(0, 0, W, Hh);
    // Visitors.
    const tt = tick + alpha;
    for (const p of passes) {
      const at = Dc.posOf(p, Math.floor(tt)); if (!at) continue;
      const sp = Dc.SPECIES_BY_ID[p.species], im = img(sp.sprite);
      if (!im.complete || !im.naturalWidth) continue;
      const w2 = at.r * 2 * k, h2 = w2 * (im.naturalHeight / im.naturalWidth);
      c.save(); c.translate(X(at.x), Y(at.y)); if (p.dir === -1) c.scale(-1, 1); c.drawImage(im, -w2 / 2, -h2 / 2, w2, h2); c.restore();
    }
    // Darkness with the flashlight's hole.
    if (dark.width !== Math.round(W) || dark.height !== Math.round(Hh)) { dark.width = Math.round(W); dark.height = Math.round(Hh); }
    const dc = dark.getContext('2d')!;
    dc.globalCompositeOperation = 'source-over'; dc.clearRect(0, 0, W, Hh); dc.fillStyle = `rgba(0,4,10,${0.9 + zd * 0.06})`; dc.fillRect(0, 0, W, Hh);
    dc.globalCompositeOperation = 'destination-out';
    const R = Dc.VF_R * k, hole = dc.createRadialGradient(X(vx), Y(vy), R * 0.6, X(vx), Y(vy), R * 1.9); hole.addColorStop(0, 'rgba(0,0,0,1)'); hole.addColorStop(1, 'rgba(0,0,0,0)');
    dc.fillStyle = hole; dc.beginPath(); dc.arc(X(vx), Y(vy), R * 1.9, 0, Math.PI * 2); dc.fill();
    // A faint glimmer of bioluminescence elsewhere.
    for (const p of passes) { const at = Dc.posOf(p, Math.floor(tt)); if (!at) continue; const g2 = dc.createRadialGradient(X(at.x), Y(at.y), 0, X(at.x), Y(at.y), at.r * k * 0.5); g2.addColorStop(0, 'rgba(0,0,0,.35)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); dc.fillStyle = g2; dc.beginPath(); dc.arc(X(at.x), Y(at.y), at.r * k * 0.5, 0, Math.PI * 2); dc.fill(); }
    c.drawImage(dark, 0, 0, W, Hh);
    // The flashlight's own glow in the water.
    c.save(); c.globalCompositeOperation = 'lighter';
    const beam = c.createRadialGradient(X(vx), Y(vy), 0, X(vx), Y(vy), R * 1.7); beam.addColorStop(0, 'rgba(170,220,255,.16)'); beam.addColorStop(0.6, 'rgba(120,190,255,.06)'); beam.addColorStop(1, 'rgba(120,190,255,0)');
    c.fillStyle = beam; c.beginPath(); c.arc(X(vx), Y(vy), R * 1.7, 0, Math.PI * 2); c.fill(); c.restore();
    // Viewfinder.
    c.strokeStyle = 'rgba(230,247,255,.85)'; c.lineWidth = 1.5;
    const vxs = X(vx), vys = Y(vy);
    for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.moveTo(vxs + ax * R, vys + ay * R * 0.55); c.lineTo(vxs + ax * R, vys + ay * R); c.lineTo(vxs + ax * R * 0.55, vys + ay * R); c.stroke(); }
    c.beginPath(); c.moveTo(vxs - 5, vys); c.lineTo(vxs + 5, vys); c.moveTo(vxs, vys - 5); c.lineTo(vxs, vys + 5); c.stroke();
    // Snow.
    c.fillStyle = 'rgba(200,230,255,.35)'; for (let i = 0; i < 40; i++) { const sx = (i * 73.3 + t * 6) % W, sy = (i * 131.7 + t * (10 + i % 7)) % Hh; c.fillRect(sx, sy, 1.4, 1.4); }
    if (flash > 0) { c.fillStyle = `rgba(255,255,255,${flash * 0.7})`; c.fillRect(0, 0, W, Hh); flash = Math.max(0, flash - 0.08); }
    if (toast2 && now - toast2.at < 1400) { c.globalAlpha = 1 - (now - toast2.at) / 1400; c.fillStyle = '#e6f7ff'; c.font = '900 15px system-ui'; c.textAlign = 'center'; c.shadowColor = '#000'; c.shadowBlur = 6; c.fillText(toast2.text, W / 2, Hh * 0.2); c.shadowBlur = 0; c.globalAlpha = 1; }
    hudDc();
  };
  let hudKey = '';
  const hudDc = () => {
    const left = Math.max(0, Dc.DC_SECONDS - tick / Dc.DC_HZ), key = `${photos.length}|${Math.ceil(left)}`;
    if (key === hudKey) return; hudKey = key;
    f.hud.innerHTML = `<div class="mg-score"><b>${Math.ceil(left)}s</b><small>${esc(Dc.ZONES.find((z) => z.id === zone)!.name.toUpperCase())}${cond.night ? ' · 🌙' : ''}${cond.storm ? ' · 🌀' : ''}</small></div>
      <div class="dc-film">${Array.from({ length: Dc.DC_SHOTS }, (_, i) => `<i class="${i < photos.length ? 'used' : ''}"></i>`).join('')}</div>`;
  };
  const end = async () => {
    window.removeEventListener('keydown', keys);
    if (!deps || !root) return;
    const r = await deps.exec('discrun', inp);
    const run = r.run as Dc.DiscResult | undefined;
    if (!r.ok || !run) { results('disc', `<h2>DIVE NOT FILED</h2><p>${esc(r.reason ?? 'The server could not confirm this dive.')}</p>`); return; }
    const roll = run.photos.map((p) => { const sp = p.species ? Dc.SPECIES_BY_ID[p.species] : null; return `<div class="dc-shot${sp && run.discoveries.includes(sp.id) ? ' new' : ''}">${sp ? `<img src="${sprite(sp.sprite)}" alt="" draggable="false">` : '<span>—</span>'}<small>${sp ? esc(sp.name) : 'Empty water'}</small><em>${'★'.repeat(p.stars) || (sp ? 'blurry' : '')}</em></div>`; }).join('');
    results('disc', `<h2 class="won">DIVE LOGGED</h2>
      <div class="dc-roll">${roll || '<p class="meta">No photos taken.</p>'}</div>
      ${run.discoveries.length ? `<p class="mg-first">New species: ${run.discoveries.map((id) => esc(Dc.SPECIES_BY_ID[id].name)).join(', ')} · +${fmtNum(run.discoveries.length * Dc.BONUS_PER_SPECIES)}% production for good</p>` : ''}
      ${run.milestones.length ? `<p class="mg-first">Catalogue milestone: ${run.milestones.join(', ')} species</p>` : ''}
      ${run.grants.length ? `<div class="mg-grants">${rIcons(run.grants, 8)}</div>` : ''}`);
  };
  stopGame = loop(f, 'disc', step, draw, () => void end());
}

// ---------------- Forgotten Civilizations ----------------
/** The eight glyphs of the drowned temples (stroke drawings, 24-unit box). */
const GLYPH_D = [
  'M3 12c3-5 15-5 18 0-3 5-15 5-18 0zM12 9.5a2.5 2.5 0 1 0 .01 0',
  'M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0',
  'M12 21V6M7 4v5c0 2 2 3 5 3s5-1 5-3V4M12 3v3',
  'M12 12m-1 0a1 1 0 1 1 2 0a3 3 0 1 1-6 0a5 5 0 1 1 10 0a7 7 0 1 1-14 0',
  'M12 8a4 4 0 1 0 .01 0M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  'M3 12c4-6 11-6 15 0-4 6-11 6-15 0zM18 12l3-3v6zM8 11v.5',
  'M12 3l9 17H3zM12 14a1.5 1.5 0 1 0 .01 0',
  'M15 3a9 9 0 1 0 0 18 7 7 0 1 1 0-18z',
];
/** The painted glyph stones (Art Batch 24): gold symbols carved in dark stone, one picture per glyph. */
const glyphArt = (i: number) => sprite(`ruins/glyph_${(i % GLYPH_D.length) + 1}.webp`);
const glyph = (i: number, cls = '') => `<img class="ru-g ru-gi ${cls}" src="${glyphArt(i)}" alt="" draggable="false">`;
/** The temple's three painted chambers: the entrance hall first, the carved glyph hall between, the vault last. */
const ruinRoom = (at: number, of: number) => sprite(`ruins/${at === 0 ? 'antechamber' : at >= of - 1 ? 'vault' : 'glyphhall'}.webp`);
function ruinsLobby(s: GameState) {
  const r = Ru.ruins(s), left = Ru.ruinsRunsLeft(s), open = Math.min(Ru.RU_SITES, r.cleared + 1);
  const l = pick.ruins >= 1 && pick.ruins <= open ? pick.ruins : open; pick.ruins = l;
  const lv = Array.from({ length: Ru.RU_SITES }, (_, i) => i + 1).map((k) => {
    const el = eraLock('ruins', k, Date.now()), lock = k > open || !!el, best = r.best[k] ?? 0, clear = r.firstClears.includes(k);
    return `<button class="mg-tier${k === l ? ' on' : ''}${lock ? ' locked' : ''}${clear ? ' clear' : ''}" ${lock ? 'disabled' : `data-mg="tier" data-v="ruins:${k}"`}><b>${k}</b><small>${el ? `day ${el.day || '—'}` : lock ? '🔒' : best ? fmtNum(best) : clear ? '✓' : 'new'}</small></button>`;
  }).join('');
  root!.innerHTML = `<div class="mg-lobby mg-l-ru" style="--bg:url('${sprite('ruins/antechamber.webp')}')">${back('ruins')}
    <div class="mg-hero"><img src="${sprite('temple_arch')}" alt="" draggable="false"><div><h2>FORGOTTEN CIVILIZATIONS</h2><p>Open the drowned temples. Recover their technology.</p></div></div>
    <div class="mg-stats"><span><small>RUNS TODAY</small><b>${left}/${Ru.RU_RUNS_PER_DAY}</b></span><span><small>SITES</small><b>${r.cleared}/${Ru.RU_SITES}</b></span><span><small>ANCIENT TECH</small><b>${r.tech}</b></span></div>
    <div class="ru-glyphs">${Array.from({ length: 8 }, (_, i) => glyph(i)).join('')}</div>
    <h3>TEMPLE SITE · ${Math.min(5, 3 + Math.floor((l - 1) / 4))} CHAMBERS</h3><div class="mg-tiers">${lv}</div>
    <ul class="mg-how"><li><b>Glyph Rings:</b> turn the rings until the door's key reads down the lit slot, outermost ring first. ⚙ marks rings geared to the next one. Open it within <b>par</b> to find a <b>hidden chamber</b> with ancient technology.</li>
      <li><b>Glyph Memory:</b> watch the stones light, then touch them back in order. A wrong stone gutters one of your <b>three torches</b>.</li></ul>
    <div class="mg-reward"><small>${left ? 'Rewarded run' : 'Practice run (records only): new runs at 00:00 UTC'}</small>${r.firstClears.includes(l) ? '' : `<span>First delve into site ${l}:</span>${rIcons(Ru.ruinsRewards(l, 0, 0, true))}`}</div>
    <button class="btn glow mg-play" data-mg="play" data-v="ruins">DELVE · SITE ${l}</button></div>`;
}
function runRuins(seed: number, level: number) {
  const e = Ru.newDelve(seed, level), actions: Ru.RuAction[] = [];
  let busy = false, watching = false;
  root!.innerHTML = `<div class="mg-game mg-g-ru" style="--bg:url('${ruinRoom(0, e.site.chambers.length)}')"><div class="ru-head"></div><div class="ru-stage"></div><div class="ru-note"></div><div class="mg-overlay" hidden></div></div>`;
  const head = root!.querySelector<HTMLDivElement>('.ru-head')!, stage = root!.querySelector<HTMLDivElement>('.ru-stage')!, note = root!.querySelector<HTMLDivElement>('.ru-note')!;
  const header = () => {
    const c = e.site.chambers[e.at];
    head.innerHTML = `<div><b>CHAMBER ${Math.min(e.at + 1, e.site.chambers.length)}/${e.site.chambers.length}</b><small>Site ${level}${c?.kind === 'rings' ? ` · moves ${e.moves}/${c.par} par` : ''}</small></div>
      <div class="ru-torch">${Array.from({ length: Ru.RU_TORCHES }, (_, i) => `<i class="${i < e.torches ? 'lit' : ''}">🔥</i>`).join('')}</div><button class="mg-pause ru-q" aria-label="Retreat">✕</button>`;
    head.querySelector<HTMLButtonElement>('.ru-q')!.onclick = () => { if (!e.done) void finish(); };
  };
  const paintRings = (c: Ru.RingsChamber) => {
    const n = c.rings.length, R0 = 46, step = 34 / n;
    const rings = c.rings.map((g, i) => {
      const rad = R0 - i * step, ok = Ru.slotGlyph(c, i) === c.key[i];
      const glyphs = g.map((gl, k) => { const a = ((k / Ru.SLOTS) * 360 - 90) * Math.PI / 180, sz = Math.max(6, step * 0.85); return `<g transform="translate(${50 + Math.cos(a) * (rad - step / 2)} ${50 + Math.sin(a) * (rad - step / 2)}) rotate(${(k / Ru.SLOTS) * 360}) translate(${-sz / 2} ${-sz / 2}) scale(${sz / 24})">${ok && ((k + c.offset[i]) % Ru.SLOTS === 0) ? '<circle class="ru-gok" cx="12" cy="12" r="14"/>' : ''}<image href="${glyphArt(gl)}" x="-1" y="-1" width="26" height="26"/></g>`; }).join('');
      return `<g class="ru-ring" style="transform:rotate(${c.offset[i] * 45}deg)"><circle cx="50" cy="50" r="${rad - step / 2}" class="ru-band" stroke-width="${step - 1}"/>${glyphs}</g>`;
    }).join('');
    stage.innerHTML = `<div class="ru-door">${c.key.map((k, i) => glyph(k, Ru.slotGlyph(c, i) === k ? 'ok' : '')).join('')}<small>THE KEY · outer → inner</small></div>
      <svg class="ru-lock" viewBox="0 0 100 100" style="--mech:url('${sprite('ruins/mechanism.webp')}')"><circle cx="50" cy="50" r="49" class="ru-rim"/>${rings}<rect x="44" y="1" width="12" height="46" rx="5" class="ru-slot"/><circle cx="50" cy="50" r="${50 - 46 + 2}" class="ru-hub"/></svg>
      <div class="ru-ctl">${c.rings.map((_, i) => `<div class="ru-rc"><button data-ru="t" data-i="${i}" data-d="-1" aria-label="Turn ring ${i + 1} left">⟲</button><b>${['I', 'II', 'III', 'IV', 'V'][i]}${c.links[i] ? ' ⚙' : ''}</b><button data-ru="t" data-i="${i}" data-d="1" aria-label="Turn ring ${i + 1} right">⟳</button></div>`).join('')}</div>`;
    note.textContent = c.links.some(Boolean) ? '⚙ A geared ring turns the next ring the other way.' : 'Turn each ring until its glyph in the slot matches the key.';
  };
  const paintMemory = (c: Ru.MemoryChamber, lit = -1) => {
    stage.innerHTML = `<div class="ru-wall">${Array.from({ length: Ru.STONES }, (_, i) => `<button class="ru-stone${lit === i ? ' lit' : ''}" data-ru="s" data-i="${i}" ${watching ? 'disabled' : ''}>${glyph(i)}</button>`).join('')}</div>
      <div class="ru-prog">${c.seq.map((_, i) => `<i class="${i < e.recall ? 'on' : ''}"></i>`).join('')}</div>`;
    note.textContent = watching ? 'Watch the stones…' : 'Touch the stones in the order they lit.';
  };
  const show = async () => {
    header();
    if (e.done) { void finish(); return; }
    const c = e.site.chambers[e.at];
    root?.querySelector<HTMLElement>('.mg-g-ru')?.style.setProperty('--bg', `url('${ruinRoom(e.at, e.site.chambers.length)}')`);
    if (c.kind === 'rings') { paintRings(c); return; }
    // Memory: play the sequence, then the pilot's turn.
    watching = true; paintMemory(c);
    await wait(600);
    for (const st of c.seq) { if (!root) return; paintMemory(c, st); playMg('count'); await wait(Math.max(320, 620 - level * 25)); paintMemory(c); await wait(140); }
    watching = false; paintMemory(c);
  };
  const wait = (ms: number) => new Promise<void>((res) => window.setTimeout(res, ms));
  stage.onclick = async (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-ru]'); if (!b || busy || watching || e.done) return;
    const a: Ru.RuAction = b.dataset.ru === 't' ? ['t', Number(b.dataset.i), Number(b.dataset.d) as 1 | -1] : ['s', Number(b.dataset.i)];
    const out = Ru.act(e, a); if (out === null) return;
    actions.push(a);
    if (out === 'turn') { playMg('armor'); header(); paintRings(e.site.chambers[e.at] as Ru.RingsChamber); return; }
    if (out === 'good') { playMg('pickup'); b.classList.add('lit'); window.setTimeout(() => b.classList.remove('lit'), 200); header(); stage.querySelectorAll('.ru-prog i').forEach((el, i) => el.classList.toggle('on', i < e.recall)); return; }
    if (out === 'wrong') { playMg('hit'); header(); busy = true; note.textContent = 'The torch gutters… the stones light again.'; await wait(900); busy = false; void show(); return; }
    busy = true;
    if (out === 'hidden') { playMg('relic'); flashLine('HIDDEN CHAMBER · ANCIENT TECHNOLOGY RECOVERED'); }
    else if (out === 'open' || out === 'sealed') { playMg('win'); flashLine('THE DOOR GRINDS OPEN'); }
    else if (out === 'retreat') { playMg('lose'); flashLine('THE LAST TORCH GOES OUT'); }
    await wait(1300); busy = false; void show();
  };
  const flashLine = (t: string) => { const d = document.createElement('div'); d.className = 'ru-flash'; d.textContent = t; root!.querySelector('.mg-game')!.appendChild(d); window.setTimeout(() => d.remove(), 1300); };
  let filed = false;
  const finish = async () => {
    if (filed || !deps || !root) return; filed = true;
    const r = await deps.exec('ruinsrun', level, actions);
    const run = r.run as Ru.RuinsResult | undefined;
    if (!r.ok || !run) { results('ruins', `<h2>DELVE NOT FILED</h2><p>${esc(r.reason ?? 'The server could not confirm this delve.')}</p>`); return; }
    results('ruins', `<h2 class="${run.done === 'cleared' ? 'won' : 'lost'}">${run.done === 'cleared' ? 'TEMPLE OPENED' : 'THE DELVE RETREATS'}</h2>${run.record ? '<em class="mg-rec">NEW RECORD</em>' : ''}
      <div class="mg-big">${fmtNum(run.score)}</div>
      <div class="mg-rows"><span>Chambers opened<b>${run.opened}/${run.chambers}</b></span><span>Hidden chambers<b>${run.hidden}</b></span><span>Torches left<b>${run.torches}/${Ru.RU_TORCHES}</b></span></div>
      ${run.firstClear ? `<p class="mg-first">Site ${level} opened for the first time${level < Ru.RU_SITES ? ` · Site ${level + 1} unlocked` : ''}</p>` : ''}
      ${run.grants.length ? `<div class="mg-grants">${rIcons(run.grants, 8)}</div>` : '<p class="meta">No rewards this time.</p>'}`);
  };
  stopGame = () => { e.done = e.done ?? 'retreat'; };
  void show();
}

// ---------------- Reactor Technician ----------------
const MOD_ICON: Record<Rx.ModuleKind, string> = { sonar: '📡', hydro: '🌿', drydock: '⚓', vent: '♨', lab: '⚗', armory: '🛡' };
const MOD_NAME: Record<Rx.ModuleKind, string> = { sonar: 'Sonar', hydro: 'Hydroponics', drydock: 'Drydock', vent: 'Vent Rig', lab: 'Naval Lab', armory: 'Armoury' };
function reactorLobby(s: GameState) {
  const r = Rx.reactor(s), left = Rx.reactorRunsLeft(s), open = Math.min(Rx.RX_LEVELS, r.cleared + 1);
  const l = pick.reactor >= 1 && pick.reactor <= open ? pick.reactor : open; pick.reactor = l;
  const lv = Array.from({ length: Rx.RX_LEVELS }, (_, i) => i + 1).map((k) => {
    const el = eraLock('reactor', k, Date.now()), lock = k > open || !!el, st = r.stars[k] ?? 0;
    return `<button class="mg-tier${k === l ? ' on' : ''}${lock ? ' locked' : ''}${st ? ' clear' : ''}" ${lock ? 'disabled' : `data-mg="tier" data-v="reactor:${k}"`}><b>${k}</b><small>${el ? `day ${el.day || '—'}` : lock ? '🔒' : st ? '★'.repeat(st) : 'new'}</small></button>`;
  }).join('');
  const n = Rx.sizeOf(l);
  root!.innerHTML = `<div class="mg-lobby mg-l-rx">${back('reactor')}
    <div class="mg-hero"><img src="${sprite('magmacore')}" alt="" draggable="false"><div><h2>REACTOR TECHNICIAN</h2><p>Restore power to every module of the Dome.</p></div></div>
    <div class="mg-stats"><span><small>RUNS TODAY</small><b>${left}/${Rx.RX_RUNS_PER_DAY}</b></span><span><small>STARS</small><b>${Rx.totalStars(s)}/${Rx.RX_LEVELS * 3}</b></span><span><small>GRIDS</small><b>${r.cleared}/${Rx.RX_LEVELS}</b></span></div>
    <h3>GRID · ${n}×${n}</h3><div class="mg-tiers">${lv}</div>
    <ul class="mg-how"><li><b>Tap</b> a conduit to turn it a quarter. Route the Magma Reactor's power to <b>every module</b>, with no live conduit open to the water.</li>
      <li><b>Cracked</b> conduits (red) need a repair tap first. <b>Shielded</b> conduits (bolted) cannot turn.</li>
      <li>Finish in the grid's <b>par</b> of moves for three stars.</li></ul>
    <div class="mg-reward"><small>${left ? 'Rewarded run' : 'Practice run (records only): new runs at 00:00 UTC'}</small>${l > r.cleared ? `<span>First restore of grid ${l}:</span>${rIcons(Rx.reactorRewards(l, 0, true, 3).slice(1))}` : ''}</div>
    <button class="btn glow mg-play" data-mg="play" data-v="reactor">REPAIR · GRID ${l}</button></div>`;
}
/** One conduit as SVG: arms toward its connections, a hub, a crack or bolts, the module or the reactor on top. */
function conduitSvg(c: Rx.Cell, on: boolean): string {
  const m = Rx.maskOf(c), col = c.cracked ? '#ef4444' : on ? '#ffb45a' : '#4b6b86', glow = on && !c.cracked;
  const arm = (b: number, d: string) => (m & b ? `<path d="${d}" stroke="${col}" stroke-width="18" stroke-linecap="round"/>${glow ? `<path class="rx-flow" d="${d}" stroke="#fff3c4" stroke-width="5" stroke-linecap="round"/>` : ''}` : '');
  const body = `${arm(Rx.N, 'M50 50V0')}${arm(Rx.E, 'M50 50H100')}${arm(Rx.S, 'M50 50V100')}${arm(Rx.W, 'M50 50H0')}<circle cx="50" cy="50" r="13" fill="${col}"/>`;
  const extra = c.core ? `<circle cx="50" cy="50" r="30" fill="#7c2d12" stroke="#ffb45a" stroke-width="4"/><circle class="rx-core" cx="50" cy="50" r="18" fill="#ff7a2f"/>`
    : c.module ? `<circle cx="50" cy="50" r="26" fill="${on ? '#0f3a2e' : '#0b1c2c'}" stroke="${on ? '#6ee7b7' : '#4b6b86'}" stroke-width="4"/><text x="50" y="60" text-anchor="middle" font-size="28">${MOD_ICON[c.module]}</text>`
    : c.cracked ? '<path d="M38 30l10 14-6 8 12 18" stroke="#fff" stroke-width="3" fill="none"/>' : c.locked ? '<circle cx="22" cy="22" r="5" fill="#94a3b8"/><circle cx="78" cy="22" r="5" fill="#94a3b8"/><circle cx="22" cy="78" r="5" fill="#94a3b8"/><circle cx="78" cy="78" r="5" fill="#94a3b8"/>' : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${body}${extra}</svg>`;
}
/** A settlement event's reactor fault: the same conduit puzzle, filed as a crew repair. */
export function openReactorFix(eventId: string, seed: number, level: number, d: MgDeps) {
  closeMinigame(); deps = d;
  root = document.createElement('div'); root.className = 'mg-root'; document.body.appendChild(root); document.documentElement.classList.add('mg-on'); root.addEventListener('click', onClick);
  runReactor(seed, level, eventId);
}
function runReactor(seed: number, level: number, fixId?: string) {
  const g = Rx.buildGrid(seed, level), moves: [number, number][] = [];
  let done = false;
  root!.innerHTML = `<div class="mg-game mg-g-rx"><div class="rx-head"><div><b>GRID ${level}</b><small>${g.w}×${g.h} · par ${g.par}</small></div><div class="rx-moves"><small>MOVES</small><b>0</b></div><button class="mg-pause rx-q" aria-label="Abandon">✕</button></div>
    <div class="rx-board" style="--n:${g.w}"></div><div class="rx-legend"></div><div class="mg-overlay" hidden></div></div>`;
  const board = root!.querySelector<HTMLDivElement>('.rx-board')!, mv = root!.querySelector<HTMLElement>('.rx-moves b')!, legend = root!.querySelector<HTMLDivElement>('.rx-legend')!;
  const paint = () => {
    const p = Rx.powered(g);
    board.innerHTML = g.cells.map((c, i) => `<button class="rx-cell${p.on[i] ? ' on' : ''}${c.locked ? ' locked' : ''}${c.cracked ? ' cracked' : ''}${c.core ? ' core' : ''}" data-i="${i}" style="--r:${c.rot * 90}deg">${conduitSvg({ ...c, rot: 0, mask: Rx.maskOf(c) }, p.on[i])}</button>`).join('');
    mv.textContent = String(moves.length);
    mv.parentElement!.classList.toggle('over', moves.length > g.par);
    const mods = g.cells.filter((c) => c.module), lit = g.cells.filter((c, i) => c.module && p.on[i] && !c.cracked).length;
    legend.innerHTML = `<span>${lit}/${mods.length} modules powered</span>${p.leaks ? `<span class="rx-leak">${p.leaks} open conduit${p.leaks === 1 ? '' : 's'}</span>` : ''}<span>${mods.map((c) => `<i title="${MOD_NAME[c.module!]}">${MOD_ICON[c.module!]}</i>`).join('')}</span>`;
    return p.complete;
  };
  paint();
  board.onclick = (e) => {
    if (done) return;
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (!b) return;
    const i = Number(b.dataset.i), c = g.cells[i];
    const kind = c.cracked ? 1 : 0;
    if (!Rx.applyMove(g, [i, kind])) { playMg('armor'); b.classList.add('nope'); window.setTimeout(() => b.classList.remove('nope'), 300); return; }
    moves.push([i, kind]);
    playMg(kind ? 'patch' : 'count');
    if (paint()) { done = true; playMg('win'); window.setTimeout(() => void finish(), 700); }
  };
  root!.querySelector<HTMLButtonElement>('.rx-q')!.onclick = () => { if (fixId) { closeMinigame(); return; } if (!done) { done = true; void finish(true); } };
  const finish = async (abandon = false) => {
    if (!deps || !root) return;
    if (fixId) {
      // A crew repair: the server replays the moves on the event's grid and pays the event's reward.
      const fr = await deps.exec('crewreactor', fixId, moves);
      const fg = (fr.run as { grants?: Grant[] } | undefined)?.grants ?? [];
      results('reactor', fr.ok ? `<h2 class="won">POWER STABILISED</h2><p class="meta">The Magma Core hums steady again. The crew’s spirits lift.</p>${fg.length ? `<div class="mg-grants">${rIcons(fg, 8)}</div>` : ''}` : `<h2 class="lost">STILL UNSTABLE</h2><p class="meta">${esc(fr.reason ?? 'The conduits are not all live.')}</p>`, true);
      return;
    }
    const r = await deps.exec('reactorrun', level, moves);
    const run = r.run as Rx.ReactorResult | undefined;
    if (!r.ok || !run) { results('reactor', `<h2>RUN NOT FILED</h2><p>${esc(r.reason ?? 'The server could not confirm this run.')}</p>`); return; }
    if (!run.solved) { results('reactor', `<h2 class="lost">${abandon ? 'REPAIR ABANDONED' : 'GRID STILL DARK'}</h2><p class="meta">The run counts toward today's runs.</p>`); return; }
    results('reactor', `<h2 class="won">POWER RESTORED</h2>${run.record ? '<em class="mg-rec">NEW RECORD</em>' : ''}
      <div class="mg-big rx-stars">${'★'.repeat(run.stars)}<span>${'★'.repeat(3 - run.stars)}</span></div>
      <div class="mg-rows"><span>Moves<b>${run.moves}</b></span><span>Par<b>${run.par}</b></span></div>
      ${run.firstClear ? `<p class="mg-first">Grid ${level} restored for the first time${level < Rx.RX_LEVELS ? ` · Grid ${level + 1} unlocked` : ''}</p>` : ''}
      ${run.grants.length ? `<div class="mg-grants">${rIcons(run.grants, 8)}</div>` : '<p class="meta">Practice run: records kept, no rewards.</p>'}`);
  };
  stopGame = () => { done = true; };
}

function results(g: MgGame, body: string, closeOnly = false) {
  const ov = root?.querySelector<HTMLDivElement>('.mg-overlay');
  if (!ov) return;
  root!.querySelector('.mg-pause')?.remove();
  ov.hidden = false;
  ov.innerHTML = `<div class="mg-panel mg-result">${body}<div class="mg-btns"><button class="btn glow" data-mg="${closeOnly ? 'close' : 'lobby'}" data-v="${g}">CONTINUE</button></div></div>`;
}
