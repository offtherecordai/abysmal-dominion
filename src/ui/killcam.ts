/**
 * Kill Cam: the replay viewer in the Battle Log. Tap a row of the Tactical Timeline and the viewer plays that
 * moment of the fight: a sonar contact, a hero's skill, a torpedo volley, the enemy's counter-attack.
 *
 * HOW IT IS PUT TOGETHER
 *  - Timeline: `timelineOf(report)` turns the battle the core already resolved into a flat list of events. Each one
 *    carries everything the screen needs to show it: the row's text, both HP gauges before and after, your subs
 *    afloat, and what the clip looks like. Nothing is stored in the save; the list is derived on demand.
 *  - Store: one module-level record (`kc`) is the single source of truth: which battle is bound, the selected
 *    event, the playback status (idle → loading → playing → ended), the source on screen (canvas or video), a
 *    request token, and the "live" values the gauges show while a clip runs.
 *  - View: the Battle Log's markup is a pure function of the store (`killCamHtml`, `hangarHtml`, `timelineHtml`).
 *    The app rebuilds its whole DOM on every render, so the viewer's canvas and <video> live in one persistent
 *    element that `mountKillCam` moves into the fresh markup after each render (as the Trench Map does). A re-render
 *    therefore never restarts or blanks a clip.
 *  - Updates between renders: selecting an event does not re-render the app. `sync()` patches just the parts that
 *    changed (selected row, caption, gauges, fleet rings, hangar pads), using the same fragment builders the view
 *    uses, so a patched screen and a freshly rendered one are identical.
 *  - Sources: every event has a clip drawn on a canvas (./killcamfx). If public/killcam/clips.json names an .mp4
 *    for that kind of event, the video plays instead; a missing, broken or slow file falls back to the canvas.
 *  - Stale work: every selection takes a new token. Anything asynchronous (the manifest, a video loading, a clip
 *    ending, the Play all timer) checks its token first, so a late result can never overwrite a newer selection.
 */
import { HERO_BY_ID } from '../data/heroes';
import { TROOPS, TROOP_CLASSES, squadSize, type Squad } from '../data/troops';
import { fmtCompact, fmtNum } from '../core/format';
import type { CombatReport } from '../core/reports';
import type { GameState } from '../core/state';
import { play } from '../platform/audio';
import { CLASS_COLOR, CLASS_ICON, heroPortrait, heroShort, subSvg } from './art';
import { battleOpen, sceneOf } from './battlestate';
import { esc } from './html';
import type { ClipSpec, KcKind, KcModel, KcScene } from './killcamfx';

// ---------------- Timeline ----------------
export interface KcEvent {
  i: number;
  /** 0 for the opening sonar contact. */
  round: number;
  kind: KcKind;
  actor: 'fleet' | 'hero' | 'foe';
  icon: 'sonar' | 'torpedo' | 'skill' | 'strike' | 'shield';
  action: string; target: string; result: string;
  /** How the result reads: damage dealt, damage taken, a buff, or neutral. */
  tone: 'out' | 'in' | 'buff' | 'info';
  hero?: string;
  /** Enemy HP and your fleet's HP before and after this event, and your subs afloat (class by class) either side. */
  foe: [number, number]; you: [number, number]; left: [Squad, Squad];
  /** This event destroys the target (a volley) or your fleet (a counter-attack); it does no damage at all. */
  kill: boolean; blocked: boolean;
  /** The result as it is burned into the clip. */
  label: string;
}
export interface KcTimeline { model: KcModel; target: string; gauge: string; gaugeLabel: string; foeMax: number; youMax: number; heavy: boolean; seed: number; events: KcEvent[] }

/** As the battle scene counts it: every sub is worth this much on a health bar. */
const HP_PER_SUB = 100;
const COUNTER: Record<KcModel, string> = { kraken: 'Tentacle Lash', beast: 'Leviathan Strike', pack: 'Swarm Strike', dome: 'Turret Barrage', fleet: 'Counter Volley' };
const GAUGE: Record<KcModel, [string, string]> = { kraken: ['Kraken', 'Boss HP'], beast: ['Beast', 'HP'], pack: ['Pack', 'HP'], dome: ['Dome', 'Hull'], fleet: ['Rival', 'Fleet HP'] };

function modelOf(r: CombatReport): KcModel {
  const sc = sceneOf(r);
  if (r.kind === 'arena') return 'fleet';
  if (sc.mode === 'siege') return 'dome';
  if (sc.kraken || sc.mode === 'boss') return 'kraken';
  if (sc.mode === 'beacon') return 'pack';
  if (sc.mode === 'expedition') return sc.boss ? 'beast' : 'pack';
  return 'beast';
}

const timelines = new WeakMap<CombatReport, KcTimeline>();
/** The battle as a list of moments, in the order they are shown. Pure: the same report always gives the same list. */
export function timelineOf(r: CombatReport): KcTimeline {
  const cached = timelines.get(r);
  if (cached) return cached;
  const b = r.battle, model = modelOf(r), target = sceneOf(r).name || 'Enemy';
  const foeMax = squadSize(b.defenderStart) * HP_PER_SUB, youMax = squadSize(b.attackerStart) * HP_PER_SUB;
  const events: KcEvent[] = [];
  let foe = foeMax, you = youMax, left: Squad = b.attackerStart;
  const add = (e: Omit<KcEvent, 'i' | 'foe' | 'you' | 'left' | 'kill' | 'blocked'> & { foeAfter?: number; youAfter?: number; leftAfter?: Squad; kill?: boolean; blocked?: boolean }) => {
    const { foeAfter = foe, youAfter = you, leftAfter = left, ...row } = e;
    events.push({ ...row, i: events.length, foe: [foe, foeAfter], you: [you, youAfter], left: [left, leftAfter], kill: !!e.kill, blocked: !!e.blocked });
    foe = foeAfter; you = youAfter; left = leftAfter;
  };
  add({ round: 0, kind: 'contact', actor: 'fleet', icon: 'sonar', action: 'Sonar Ping', target, result: 'Contact', tone: 'info', label: 'CONTACT' });
  for (const rd of b.rounds) {
    const foeAfter = Math.min(foe, squadSize(rd.defenderLeft) * HP_PER_SUB), youAfter = Math.min(you, squadSize(rd.attackerLeft) * HP_PER_SUB);
    const out = foe - foeAfter, taken = you - youAfter, foeDead = foeAfter <= 0, youDead = youAfter <= 0;
    for (const u of (b.bursts ?? []).filter((x) => x.round === rd.round)) {
      add({ round: rd.round, kind: 'skill', actor: 'hero', icon: 'skill', action: u.skill, hero: u.hero, target, result: `+${u.pct}% dmg`, tone: 'buff', label: `+${u.pct}% DMG` });
    }
    const volley = () => add({
      round: rd.round, kind: 'volley', actor: 'fleet', icon: 'torpedo', action: 'Torpedo Volley', target, tone: 'out',
      result: out > 0 ? `−${fmtNum(out)} HP` : 'No damage', label: out > 0 ? `−${fmtNum(out)} HP` : 'NO DAMAGE', foeAfter, kill: foeDead, blocked: out <= 0,
    });
    const counter = () => {
      if (taken > 0) add({ round: rd.round, kind: 'counter', actor: 'foe', icon: 'strike', action: COUNTER[model], target: 'Your fleet', tone: 'in', result: `−${fmtNum(taken)} HP`, label: `−${fmtNum(taken)} HP`, youAfter, leftAfter: rd.attackerLeft, kill: youDead });
      else if (!foeDead) add({ round: rd.round, kind: 'counter', actor: 'fleet', icon: 'shield', action: 'Defense Matrix', target: COUNTER[model], tone: 'info', result: 'Blocked', label: 'BLOCKED', blocked: true });
    };
    // Both sides fire in the same instant, so the blow that ends the fight is told last.
    if (foeDead && !youDead) { counter(); volley(); } else { volley(); counter(); }
  }
  let seed = 0;
  for (let i = 0; i < r.id.length; i++) seed = (seed * 31 + r.id.charCodeAt(i)) >>> 0;
  const tl: KcTimeline = { model, target, gauge: GAUGE[model][0], gaugeLabel: GAUGE[model][1], foeMax, youMax, heavy: model === 'kraken', seed: (seed % 9973) + 1, events };
  timelines.set(r, tl);
  return tl;
}

// ---------------- Store ----------------
type KcStatus = 'idle' | 'loading' | 'playing' | 'ended';
type KcSource = 'canvas' | 'video';
interface Live { foe: number; you: number; left: Squad; lit: number; hit: boolean }
interface KcState {
  /** The battle the viewer is bound to (null while no Battle Log is open). */
  report: CombatReport | null; tl: KcTimeline | null;
  sel: number; status: KcStatus; source: KcSource;
  /** Bumped by every selection; asynchronous work compares it before touching the store or the stage. */
  token: number;
  /** Play all: move on to the next event when a clip ends. */
  auto: boolean;
  /** What the gauges, fleet rings and hangar pads show right now (they change mid-clip, when the hit lands). */
  live: Live;
}
const before = (ev: KcEvent): Live => ({ foe: ev.foe[0], you: ev.you[0], left: ev.left[0], lit: -1, hit: false });
const kc: KcState = { report: null, tl: null, sel: 0, status: 'idle', source: 'canvas', token: 0, auto: false, live: { foe: 0, you: 0, left: { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 }, lit: -1, hit: false } };
const folded = new Set<string>();
export const kcFolded = (key: string) => folded.has(key);
export function kcFold(key: string) { if (!folded.delete(key)) folded.add(key); }

/** What the view should draw for a report: the live store when the viewer is bound to it, else its opening state. */
function viewOf(r: CombatReport, tl: KcTimeline): Pick<KcState, 'sel' | 'status' | 'source' | 'auto' | 'live'> {
  if (kc.report?.id === r.id) return kc;
  return { sel: 0, status: 'idle', source: 'canvas', auto: false, live: before(tl.events[0]) };
}

// ---------------- Stage (persistent across renders) ----------------
let stage: HTMLElement | null = null, canvas: HTMLCanvasElement, video: HTMLVideoElement, heroTag: HTMLElement, scene: KcScene;
let raf = 0, lastFrame = 0, autoTimer = 0, videoGuard = 0;
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let fx: typeof import('./killcamfx') | null = null, fxWanted = false, fxState: GameState | null = null;
function ensureStage() {
  if (stage) return;
  stage = document.createElement('span');
  stage.className = 'kc-stage';
  stage.innerHTML = '<canvas class="kc-canvas" role="img" aria-label="Kill Cam replay"></canvas><video class="kc-video" muted playsinline preload="auto" disablepictureinpicture tabindex="-1"></video><span class="kc-hero"></span><i class="kc-scan"></i>';
  canvas = stage.querySelector('canvas')!; video = stage.querySelector('video')!; heroTag = stage.querySelector<HTMLElement>('.kc-hero')!;
  scene = fx!.kcScene(canvas);
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => scene.resize()).observe(stage);
}

/** Called after every app render: binds the viewer to the open Battle Log and moves the stage into the new markup. */
export function mountKillCam(s: GameState) {
  const slot = document.querySelector<HTMLElement>('[data-killcam]');
  const r = slot ? (s.reports ?? []).find((x) => x.id === slot.dataset.killcam) : undefined;
  if (!slot || !r) { unmount(); return; }
  // The replay renderer is its own chunk, fetched the first time a Battle Log is opened.
  if (!fx) {
    fxState = s;
    if (!fxWanted) { fxWanted = true; void import('./killcamfx').then((m) => { fx = m; if (fxState) mountKillCam(fxState); }).catch(() => { fxWanted = false; }); }
    return;
  }
  ensureStage();
  const fresh = kc.report?.id !== r.id;
  kc.report = r; kc.tl = timelineOf(r);
  if (stage!.parentElement !== slot) slot.prepend(stage!);
  scene.resize();
  if (fresh) { kc.auto = false; begin(0); } else sync(true);
  if (!raf) { lastFrame = performance.now(); raf = requestAnimationFrame(loop); }
}

function unmount() {
  if (!kc.report && !raf) return;
  kc.token++; kc.report = null; kc.tl = null; kc.auto = false; kc.status = 'idle';
  clearTimeout(autoTimer); stopVideo();
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  stage?.remove();
}

function loop(now: number) {
  raf = 0;
  if (!stage?.isConnected) return;
  const dt = Math.min(50, now - lastFrame);
  lastFrame = now;
  // The full-screen battle scene covers the log: hold the clip (and its sounds) until it closes.
  // Reduced motion: the clip's last frame is already drawn, and nothing moves while it idles.
  if (!battleOpen() && kc.source === 'canvas' && kc.status !== 'loading' && !calm()) {
    const running = scene.frame(dt);
    if (kc.status === 'playing' && !running) ended(kc.token);
  }
  raf = requestAnimationFrame(loop);
}

// ---------------- Actions ----------------
/** Select a timeline event and play it. */
export function kcSelect(i: number) { kc.auto = false; clearTimeout(autoTimer); begin(i); }
/** Play the selected event again. */
export function kcReplay() { begin(kc.sel); }
/** Step to the previous or next event. */
export function kcStep(d: number) { kc.auto = false; clearTimeout(autoTimer); begin(kc.sel + (d < 0 ? -1 : 1), true); }
/** Play all: run the timeline from here (or from the top, at the end) without stopping. */
export function kcAuto() {
  const n = kc.tl?.events.length ?? 0;
  kc.auto = !kc.auto; clearTimeout(autoTimer);
  if (kc.auto) begin(kc.status === 'playing' ? kc.sel : kc.sel >= n - 1 ? 0 : kc.sel + (kc.status === 'ended' ? 1 : 0), true);
  else sync();
}

function begin(i: number, follow = false) {
  const tl = kc.tl, ev = tl?.events[i];
  if (!tl || !ev) return;
  const token = ++kc.token;
  kc.sel = i; kc.status = 'loading'; kc.source = 'canvas'; kc.live = before(ev);
  stopVideo();
  const hero = ev.hero ?? kc.report?.battle.heroes?.find((id) => HERO_BY_ID[id]);
  heroTag.innerHTML = hero ? `${heroPortrait(hero, 'kc-timg')}<b>${esc(heroShort(hero))}</b>` : '';
  canvas.setAttribute('aria-label', `${ev.action}, ${ev.target}: ${ev.result}`);
  sync();
  if (follow) followRow(i);
  void clipFor(tl, ev).then((clip) => {
    if (token !== kc.token) return;              // a newer selection has replaced this one
    if (clip && !calm()) playVideo(clip, ev, token); else playCanvas(tl, ev, token);
  });
}

function playCanvas(tl: KcTimeline, ev: KcEvent, token: number) {
  kc.source = 'canvas'; kc.status = 'playing';
  const spec: ClipSpec = {
    kind: ev.kind, model: tl.model, seed: tl.seed, label: ev.label,
    heavy: tl.heavy, kill: ev.kill, blocked: ev.blocked, escorts: Math.min(2, squadSize(ev.left[0]) - 1),
  };
  scene.play(spec, {
    launch: (n) => { if (token === kc.token) { kc.live.lit = n; sync(); } },
    impact: () => { if (token === kc.token) land(ev); },
    sfx: (cue) => { if (token === kc.token && stage?.isConnected && !battleOpen()) play(cue); },
  });
  if (calm()) { scene.finish(); ended(token); } else sync();
}

/** The hit lands: the gauges, fleet rings and hangar pads move to the event's after-state. */
function land(ev: KcEvent) {
  kc.live = { foe: ev.foe[1], you: ev.you[1], left: ev.left[1], lit: -1, hit: ev.actor === 'foe' && !ev.blocked };
  sync();
}

function ended(token: number) {
  const tl = kc.tl, ev = tl?.events[kc.sel];
  if (token !== kc.token || !tl || !ev) return;
  kc.status = 'ended';
  kc.live = { foe: ev.foe[1], you: ev.you[1], left: ev.left[1], lit: -1, hit: false };
  if (kc.auto && kc.sel >= tl.events.length - 1) kc.auto = false;
  sync();
  if (kc.auto) autoTimer = window.setTimeout(() => { if (token === kc.token && kc.auto) begin(kc.sel + 1, true); }, calm() ? 1300 : 520);
}

// ---------------- Video clips ----------------
type ClipDef = string | { src?: unknown; impact?: unknown };
interface Clip { src: string; impact?: number }
const CLIP_DIR = `${import.meta.env.BASE_URL}killcam/`;
let manifest: Promise<Record<string, ClipDef>> | null = null;
/** Files that failed to play this session: their events use the canvas from then on. */
const broken = new Set<string>();

/** public/killcam/clips.json, read once per session. No file (or a host that answers with a page) means no clips. */
function loadManifest(): Promise<Record<string, ClipDef>> {
  return (manifest ??= fetch(`${CLIP_DIR}clips.json`, { cache: 'no-cache' })
    .then((res) => (res.ok && /json/.test(res.headers.get('content-type') ?? '') ? res.json() : {}))
    .then((j: unknown) => (j && typeof j === 'object' ? (j as Record<string, ClipDef>) : {}))
    .catch(() => ({})));
}

/** The .mp4 for an event, if one is listed: the most specific key wins ("kraken.volley.kill", "kraken.volley", "*.volley"). */
async function clipFor(tl: KcTimeline, ev: KcEvent): Promise<Clip | null> {
  const m = await loadManifest();
  for (const key of [`${tl.model}.${ev.kind}${ev.kill ? '.kill' : ''}`, `${tl.model}.${ev.kind}`, `*.${ev.kind}`]) {
    const d = m[key], def = typeof d === 'string' ? { src: d } : d;
    const src = def && typeof def.src === 'string' ? def.src : '';
    // File names only, inside the clips folder: nothing absolute, no parent paths, no other origins.
    if (!/^[\w-][\w./-]*\.(mp4|webm)$/.test(src) || src.includes('..') || broken.has(src)) continue;
    return { src, impact: typeof def!.impact === 'number' ? def!.impact : undefined };
  }
  return null;
}

function playVideo(clip: Clip, ev: KcEvent, token: number) {
  const tl = kc.tl!;
  let landed = false;
  kc.source = 'video'; kc.status = 'loading';
  sync();
  const fallBack = (bad: boolean) => {
    if (token !== kc.token) return;
    if (bad) broken.add(clip.src);
    stopVideo(); playCanvas(tl, ev, token);
  };
  videoGuard = window.setTimeout(() => fallBack(false), 4000);     // a slow connection gets the drawn clip instead of a spinner
  video.onloadeddata = () => {
    if (token !== kc.token) return;
    clearTimeout(videoGuard);
    kc.status = 'playing'; sync();
    void video.play().catch(() => fallBack(false));
  };
  video.ontimeupdate = () => {
    if (token !== kc.token || landed || !video.duration) return;
    if (video.currentTime >= (clip.impact ?? video.duration * 0.55)) { landed = true; land(ev); }
  };
  video.onended = () => ended(token);
  video.onerror = () => fallBack(true);
  video.src = CLIP_DIR + clip.src;
  video.load();
}

function stopVideo() {
  clearTimeout(videoGuard);
  if (!stage) return;
  video.onloadeddata = video.ontimeupdate = video.onended = video.onerror = null;
  if (video.getAttribute('src')) { video.pause(); video.removeAttribute('src'); video.load(); }
}

// ---------------- View ----------------
const ICON: Record<string, string> = {
  sonar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 17a12 12 0 0 1 17 0M7 13.5a7 7 0 0 1 10 0"/><circle cx="12" cy="18" r="1.7"/></svg>',
  torpedo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h11l5-3v6l-5-3M3 9v6M21 12h1"/></svg>',
  skill: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/></svg>',
  strike: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4c3 5 3 11 0 16M12 4c3 5 3 11 0 16M18 4c3 5 3 11 0 16"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14M19 5l-9 7 9 7z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 5v14M5 5l9 7-9 7z"/></svg>',
  replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/></svg>',
  all: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5l8 7-8 7zM13 5l8 7-8 7z"/></svg>',
  chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
};
const pct = (v: number, max: number) => (max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0);
const roundTag = (ev: KcEvent) => (ev.round ? `Round ${ev.round}` : 'Contact');

const tagHtml = (ev: KcEvent) => `<b>${ev.round ? `R${ev.round}` : 'SCAN'}</b>${esc(ev.action)}`;
const capHtml = (ev: KcEvent) => `<b>${roundTag(ev)}</b><span>${esc(ev.action)}${ev.hero ? ` · ${esc(heroShort(ev.hero))}` : ''}</span><i aria-hidden="true">→</i><span>${esc(ev.target)}</span><em class="${ev.tone}">${esc(ev.result)}</em>`;
const hpHtml = (v: number, max: number) => `<b>${fmtCompact(v)}</b>/ ${fmtCompact(max)}`;
function fleetHtml(r: CombatReport, left: Squad): string {
  const start = r.battle.attackerStart;
  const rings = TROOP_CLASSES.filter((c) => (start[c] ?? 0) > 0).map((c) => {
    const p = Math.round(pct(left[c] ?? 0, start[c]));
    return `<span class="kc-ring${p ? '' : ' out'}" style="--sc:${CLASS_COLOR[c]};--p:${p}" title="${esc(TROOPS[c].short)}">${CLASS_ICON[c]}</span>`;
  }).join('');
  return `<b class="kc-ft">Subs</b>${rings}<small><b>${fmtCompact(squadSize(left))}</b>/ ${fmtCompact(squadSize(start))}<br>active</small>`;
}
function padsHtml(r: CombatReport, ev: KcEvent, live: Live): string {
  const start = r.battle.attackerStart, hero = ev.hero ?? r.battle.heroes?.find((id) => HERO_BY_ID[id]);
  const holo = hero ? `<div class="kc-holo${ev.kind === 'skill' ? ' on' : ''}">${heroPortrait(hero, 'kc-himg')}<b>${esc(heroShort(hero))}</b><small>${ev.kind === 'skill' ? 'Skill' : 'Lead'}</small></div>` : '';
  return holo + TROOP_CLASSES.filter((c) => (start[c] ?? 0) > 0).map((c, j) => {
    const left = live.left[c] ?? 0, state = left <= 0 ? 'lost' : left < start[c] ? 'hurt' : 'full';
    return `<div class="kc-pad ${state}${live.lit >= 0 && j <= live.lit ? ' fire' : ''}${live.hit ? ' hit' : ''}" style="--sc:${CLASS_COLOR[c]}">${subSvg(c, 'kc-sub')}<b>${esc(TROOPS[c].short)}</b><small>${fmtNum(left)} / ${fmtNum(start[c])}</small><em>${state === 'full' ? 'Full hull integrity' : state === 'hurt' ? `${fmtNum(start[c] - left)} down` : 'All lost'}</em></div>`;
  }).join('');
}

/** The viewer block: fleet status, the Kill Cam itself, the target's gauge, the caption and the transport buttons. */
export function killCamHtml(r: CombatReport, watch: string): string {
  const tl = timelineOf(r), v = viewOf(r, tl), ev = tl.events[v.sel], n = tl.events.length;
  return `<section class="kc-root" data-status="${v.status}" data-source="${v.source}">
    <header class="kc-head"><b>Kill Cam</b><span>Replay Viewer</span>${watch}</header>
    <div class="kc-row">
      <div class="kc-fleet" data-kc="fleet">${fleetHtml(r, v.live.left)}</div>
      <button type="button" class="kc-view" data-killcam="${r.id}" data-act="kcreplay" aria-label="Replay this event">
        <span class="kc-tag" data-kc="tag">${tagHtml(ev)}</span><span class="kc-src"><i></i></span>
        <span class="kc-load" aria-hidden="true"></span><span class="kc-again" aria-hidden="true">${ICON.replay}</span>
      </button>
      <div class="kc-gauge" data-kc="gauge" style="--hp:${pct(v.live.foe, tl.foeMax).toFixed(1)}%">
        <b class="kc-gt">${esc(tl.gauge)}</b><span class="kc-bar"><i></i></span><small class="kc-gl">${esc(tl.gaugeLabel)}</small><small class="kc-gn" data-kc="hp">${hpHtml(v.live.foe, tl.foeMax)}</small>
      </div>
    </div>
    <div class="kc-cap" data-kc="cap" aria-live="polite">${capHtml(ev)}</div>
    <div class="kc-ctl">
      <button class="kc-btn" data-act="kcstep" data-v="-1" data-kc-btn="prev" aria-label="Previous event"${v.sel <= 0 ? ' disabled' : ''}>${ICON.prev}</button>
      <button class="kc-btn wide" data-act="kcreplay" aria-label="Replay this event">${ICON.replay}<span>Replay</span></button>
      <button class="kc-btn" data-act="kcstep" data-v="1" data-kc-btn="next" aria-label="Next event"${v.sel >= n - 1 ? ' disabled' : ''}>${ICON.next}</button>
      <button class="kc-btn wide${v.auto ? ' on' : ''}" data-act="kcauto" data-kc-btn="auto" aria-pressed="${v.auto}">${ICON.all}<span>Play all</span></button>
      <span class="kc-count" data-kc="count">${v.sel + 1} / ${n}</span>
    </div></section>`;
}

const section = (key: string, title: string, note: string, body: string) => `<section class="kc-sec${folded.has(key) ? ' shut' : ''}">
  <button class="kc-sech" data-act="kcfold" data-v="${key}" aria-expanded="${!folded.has(key)}"><b>${title}</b><small>${note}</small>${ICON.chev}</button>${folded.has(key) ? '' : body}</section>`;

/** Hangar Bay: the lead hero and each class of sub on its pad, as they stand at the selected moment. */
export function hangarHtml(r: CombatReport): string {
  const tl = timelineOf(r), v = viewOf(r, tl), start = squadSize(r.battle.attackerStart);
  return section('hangar', 'Hangar Bay', `${fmtNum(start)} subs sent`, `<div class="kc-hangar" data-kc="hangar">${padsHtml(r, tl.events[v.sel], v.live)}</div>`);
}

/** Tactical Timeline: one row per moment. Tapping a row plays it in the Kill Cam. */
export function timelineHtml(r: CombatReport): string {
  const tl = timelineOf(r), v = viewOf(r, tl);
  const rows = tl.events.map((ev) => `<button class="kc-tr a-${ev.actor}${ev.i === v.sel ? ' sel' : ''}" role="option" aria-selected="${ev.i === v.sel}" data-act="kcselect" data-v="${ev.i}" data-kc-row="${ev.i}">
    <span class="r">${ev.round || '–'}</span><span class="a">${ICON[ev.icon]}<span><b>${esc(ev.action)}</b>${ev.hero ? `<small>${esc(heroShort(ev.hero))}</small>` : ''}</span></span>
    <span class="t">${esc(ev.target)}</span><span class="kc-res ${ev.tone}">${esc(ev.result)}${ev.kill ? '<i class="kc-kill">Kill</i>' : ''}</span></button>`).join('');
  return section('timeline', 'Tactical Timeline', `${tl.events.length} events · tap to replay`, `<div class="kc-tl" role="listbox" aria-label="Tactical Timeline">
    <div class="kc-th" aria-hidden="true"><span>Round</span><span>Action</span><span>Target</span><span>Result</span></div>${rows}</div>`);
}

// ---------------- Patching the live DOM ----------------
const wrote = new WeakMap<Element, string>();
/**
 * Bring the Battle Log on screen in step with the store without re-rendering the app. With `prime` the markup has
 * just been rendered from this same store, so the fragments are only remembered, not written again.
 */
function sync(prime = false) {
  const root = document.querySelector<HTMLElement>('.kc-root'), log = root?.parentElement, r = kc.report, tl = kc.tl, ev = tl?.events[kc.sel];
  if (!root || !log || !r || !tl || !ev) return;
  const put = (key: string, html: string) => {
    const el = log.querySelector<HTMLElement>(`[data-kc="${key}"]`);
    if (!el || wrote.get(el) === html) return;
    wrote.set(el, html);
    if (!prime) el.innerHTML = html;
  };
  put('tag', tagHtml(ev)); put('cap', capHtml(ev)); put('fleet', fleetHtml(r, kc.live.left)); put('hp', hpHtml(kc.live.foe, tl.foeMax));
  put('hangar', padsHtml(r, ev, kc.live)); put('count', `${kc.sel + 1} / ${tl.events.length}`);
  if (prime) return;
  root.dataset.status = kc.status; root.dataset.source = kc.source;
  log.querySelector<HTMLElement>('[data-kc="gauge"]')?.style.setProperty('--hp', `${pct(kc.live.foe, tl.foeMax).toFixed(1)}%`);
  log.querySelectorAll<HTMLElement>('[data-kc-row]').forEach((row) => {
    const on = Number(row.dataset.kcRow) === kc.sel;
    row.classList.toggle('sel', on); row.setAttribute('aria-selected', String(on));
  });
  const btn = (key: string) => log.querySelector<HTMLButtonElement>(`[data-kc-btn="${key}"]`);
  const prev = btn('prev'), next = btn('next'), auto = btn('auto');
  if (prev) prev.disabled = kc.sel <= 0;
  if (next) next.disabled = kc.sel >= tl.events.length - 1;
  if (auto) { auto.classList.toggle('on', kc.auto); auto.setAttribute('aria-pressed', String(kc.auto)); }
}

/** Keep the selected row in view below the pinned viewer, when the timeline is on screen at all. */
function followRow(i: number) {
  const row = document.querySelector<HTMLElement>(`[data-kc-row="${i}"]`), box = row?.closest<HTMLElement>('.modal'), pin = document.querySelector<HTMLElement>('.kc-root');
  if (!row || !box || !pin) return;
  const view = box.getBoundingClientRect(), at = row.getBoundingClientRect(), list = row.parentElement!.getBoundingClientRect();
  if (list.top > view.bottom - 48) return;
  const top = pin.getBoundingClientRect().bottom + 6, bottom = view.bottom - 10;
  if (at.top < top) box.scrollTop -= top - at.top; else if (at.bottom > bottom) box.scrollTop += at.bottom - bottom;
}
