/**
 * Animated battle scene: every combat encounter plays out here (solo hunts, dome sieges, rally bosses,
 * Sub-Level strata and Distress Beacon ambushes), driven by the battle report the game core already resolved.
 *
 * It lives in its own layer on <body>, outside the app's render cycle, so the animation never restarts when the
 * game re-renders underneath. One battle clock drives everything (torpedoes, numbers, heralds), so 1x / 2x
 * and Skip apply instantly and consistently. Strictly cool colours: cyan, emerald and violet on cobalt.
 *
 * The crucible itself (seabed, caustic light, particles) is in ./crucible: a painted backdrop when one has been added at
 * public/images/battle_crucible_bg.png, else a seabed drawn on a canvas. Torpedo wakes, muzzle flashes and shockwaves are
 * particles on a second canvas; numbers, heralds and hero call-outs stay crisp DOM text above them.
 *
 * Modes (pacing, layout and effects differ):
 *  - SOLO HUNT: one Leviathan. The fleet glides in, trades at least five volleys, and the beast goes down (or slips
 *    away) before the result card: 3-5 seconds at 1x, 2x remembered once picked, Skip always on.
 *  - DOME SIEGE: a fortified dome behind a shield barrier, turret counter-volleys; once the shield is breached the
 *    core starts venting violet / cyan plasma (thermal breach) harder as the hull fails. Outposts use the same siege.
 *  - RALLY BOSS: a large boss with an armoured, phased health bar (slam, abyssal beam, frenzy) and heavy impacts.
 *  - SUBLEVEL: the sector's atmosphere, two or three escalating waves, the vanguard's hero bonus shown.
 *  - DISTRESS BEACON: scavengers ambush the fleet round a downed pod; ward them off and the pod is lifted out.
 */
import { playBattleCue } from '../platform/sfx';
import { HAPTIC, vibrate } from '../platform/haptics';
import { SEA_MONSTERS } from '../data/content';
import { SUB_ABILITY, type SubAbilityId } from '../data/submarines';
import { TROOP_CLASSES, squadSize, type Squad, type TroopClass } from '../data/troops';
import type { BattleMode, BattleScene, CombatReport } from '../core/reports';
import type { SiegeLevel } from '../core/siege';
import { fmtNum } from '../core/format';
import { setBattleAudio } from '../platform/audio';
import { CRUCIBLE_BG, LIGHT_POOLS, crucibleFx, crucibleImage, cruciblePainted, causticUrl, paintSeabed } from './crucible';
import { KRAKEN_ART, hasArt, heroPortrait, heroShort, monsterArt, subSvg } from './art';
import { esc, sprite } from './html';
import { thermalBreach } from './thermal';
import { chips } from './common';
import { battleOpen, closeBattle, scene, sceneOf, watchable } from './battlestate';

export interface BattleHooks {
  /** Close the scene (and show the Trench Map, when the battle was opened from it). */
  toMap(): void;
  /** Label for that button: the scene closes in place when it was opened from another screen. */
  closeLabel?: string;
  /** Sub-Level Push: fight the next stage (only offered after a win). */
  next?(): void;
  /** Open the full written report. */
  report(id: string): void;
  /** Called whenever the scene closes. */
  closed?(): void;
}

const LABEL: Record<BattleMode, string> = { hunt: 'Solo Hunt', siege: 'Dome Siege', boss: 'Rally Boss', sublevel: 'Sub-Level Push', beacon: 'Distress Beacon', contest: 'Pocket Contest' };
/** Battle-clock milliseconds per round at 1x. */
const ROUND_MS: Record<BattleMode, number> = { hunt: 780, siege: 1050, boss: 1320, sublevel: 860, beacon: 820, contest: 820 };
const HP_PER_SUB = 100;
/** v2: every mode now opens at 1x (a stored 2x from the old Solo Hunt default is ignored); 2x is remembered once picked. */
const SPEED_KEY = 'abysmal-dominion.battle-speed.v2';
/** Every fight shows at least this many exchanges, however few rounds the core needed to settle it. */
const MIN_BEATS = 5;
const SECTOR_HUE = [186, 196, 218, 262, 232, 276, 204, 248]; // teal, cyan, cobalt, violet, indigo, amethyst, azure, deep violet

export { battleOpen, closeBattle, sceneOf, watchable };

// ---------------- Art ----------------
const EX_POOL = ['beast_eel', 'map/beast_crab.png', 'map/beast_angler.png', 'map/beast_wyrm.png', 'beast_leviathan'];
function foeArt(sc: BattleScene): string {
  const def = sc.monster ? SEA_MONSTERS.find((m) => m.id === sc.monster) : undefined;
  if (sc.kraken) return hasArt(KRAKEN_ART) ? KRAKEN_ART : 'guardian_colossus';
  if (def) return monsterArt(def);
  if (sc.mode === 'boss') return 'guardian_sentinel';
  return 'beast_angler';
}
const siegeArt = (sc: BattleScene) => (sc.tile === 'vent' ? 'map_vent' : sc.tile === 'ruin' ? 'map_ruin' : sc.tile === 'citadel' ? 'map/citadel.webp' : 'map_dome_rival');

/** A target's picture. */
const pic = (key: string) => `<img src="${sprite(key)}" alt="" draggable="false">`;
/** What a unit rests on: its shadow on the silt and, for targets, the pool of light it sits in. */
const GROUND = '<i class="bt-pool"></i><i class="bt-shadow"></i>';

/** The energy shield over a besieged dome: a hex-latticed bubble with a bright rim and arcs crawling round its foot. */
const SHIELD_DOME = `<i class="bt-shield"><svg viewBox="0 0 200 150" preserveAspectRatio="none" aria-hidden="true">
  <defs><radialGradient id="btShG" cx=".5" cy=".64" r=".66"><stop offset="0" stop-color="#67e8f9" stop-opacity="0"/><stop offset=".6" stop-color="#22d3ee" stop-opacity=".07"/><stop offset=".88" stop-color="#67e8f9" stop-opacity=".26"/><stop offset="1" stop-color="#a5f3fc" stop-opacity=".5"/></radialGradient>
    <pattern id="btHex" width="17.32" height="30" patternUnits="userSpaceOnUse" patternTransform="scale(.66)"><path d="M8.66 0L17.32 5V15L8.66 20L0 15V5ZM8.66 20V30" fill="none" stroke="#a5f3fc" stroke-width="1"/></pattern>
    <linearGradient id="btShF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".55" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity=".95"/></linearGradient>
    <mask id="btShM"><path d="M6 128C6 50 52 6 100 6s94 44 94 122a94 20 0 0 1-188 0Z" fill="url(#btShF)"/></mask></defs>
  <path class="sh-back" d="M6 128a94 20 0 0 1 188 0"/>
  <path class="sh-body" d="M6 128C6 50 52 6 100 6s94 44 94 122a94 20 0 0 1-188 0Z" fill="url(#btShG)"/>
  <rect class="sh-hex" width="200" height="150" fill="url(#btHex)" mask="url(#btShM)"/>
  <path class="sh-rim" d="M6 128C6 50 52 6 100 6s94 44 94 122a94 20 0 0 1-188 0Z"/>
  <path class="sh-spec" d="M34 62C48 32 74 16 100 14"/>
  <path class="sh-arc a1" d="M14 134l9-8 8 10 10-12 9 12 10-10 9 11 11-13 10 12 10-10 9 11 11-12 9 10 10-9 8 10 9-9 8 8 9-7"/>
  <path class="sh-arc a2" d="M20 139l10-6 9 8 11-9 10 9 12-8 10 9 12-10 11 9 11-8 10 8 11-9 10 7 10-6 9 6 8-5"/></svg></i>`;

/** The crucible behind the fight: the seabed (painted file or drawn canvas), drifting caustic light, motes and bubbles. */
function backdrop(mode: BattleMode, hue: number, storm = false): string {
  // Storm bosses fight inside the storm: a swirling electrical vortex overhead and a field of tumbling debris.
  const vortex = storm ? `<div class="bt-vortex" aria-hidden="true"><i class="v1"></i><i class="v2"></i><i class="v3"></i><i class="bolt b1"></i><i class="bolt b2"></i></div><div class="bt-debris" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 41 + 7) % 100}%;--y:${8 + ((i * 59) % 80)}%;--s:${5 + (i % 4) * 4}px;--d:${(7 + (i % 5) * 2.3).toFixed(1)}s;--dl:-${(i * 1.1).toFixed(1)}s;--r:${(i * 67) % 360}deg"></i>`).join('')}</div>` : '';
  const pools = LIGHT_POOLS.map(([x, y, rx, ry]) => `radial-gradient(ellipse ${Math.round(rx * 78)}% ${Math.round(ry * 78)}% at ${Math.round(x * 100)}% ${Math.round(y * 100)}%, #000 0, #0009 45%, transparent 100%)`).join(', ');
  const motes = Array.from({ length: 24 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--y:${14 + ((i * 53) % 84)}%;--s:${1 + (i % 3)}px;--dx:${((i * 29) % 70) - 35}px;--dy:${-18 - ((i * 17) % 54)}px;--d:${9 + ((i * 7) % 10)}s;--dl:-${(i * 1.3).toFixed(1)}s"></i>`).join('');
  const VENTS = [[13, 79], [30, 92], [87, 75], [69, 21], [8, 33], [93, 49], [52, 18]]; // rising from the fissures and the stonework
  const bubs = Array.from({ length: 16 }, (_, i) => { const [x, y] = VENTS[i % VENTS.length]; return `<i style="--x:${x + ((i * 7) % 5) - 2}%;--y:${y}%;--s:${3 + ((i * 5) % 5)}px;--sw:${((i % 2) * 2 - 1) * (4 + (i % 3) * 3)}px;--d:${(4.6 + ((i * 1.7) % 4)).toFixed(1)}s;--dl:-${(i * 0.83).toFixed(2)}s"></i>`; }).join('');
  return `<div class="bt-bg m-${mode}${storm ? ' storm' : ''}" style="--hue:${storm ? 262 : hue}">
    <canvas class="bt-floor" aria-hidden="true"></canvas>
    <div class="bt-caus" style="-webkit-mask-image:${pools};mask-image:${pools}"><i class="c1"></i><i class="c2"></i></div>
    <i class="bt-glow g1"></i><i class="bt-glow g2"></i>
    ${vortex}<div class="bt-motes">${motes}</div><div class="bt-bubs">${bubs}</div><i class="bt-vig"></i></div>`;
}

// ---------------- Scene ----------------
export function openBattle(r: CombatReport, hooks: BattleHooks) {
  scene.open?.stop();
  const sc = sceneOf(r), mode = sc.mode, b = r.battle;
  const rounds = b.rounds, n = Math.max(1, rounds.length);
  const youStart = squadSize(b.attackerStart) * HP_PER_SUB, foeStart = squadSize(b.defenderStart) * HP_PER_SUB;
  const left = (i: number, side: 'a' | 'd') => (i <= 0 ? (side === 'a' ? b.attackerStart : b.defenderStart) : side === 'a' ? rounds[i - 1].attackerLeft : rounds[i - 1].defenderLeft);
  const hpAt = (i: number, side: 'a' | 'd') => Math.round(squadSize(left(Math.min(i, rounds.length), side)) * HP_PER_SUB);
  /** Health part-way through round i (f from 0 to 1): a short fight is split into several visible exchanges. */
  const hpMid = (i: number, f: number, side: 'a' | 'd') => Math.round(hpAt(i - 1, side) + (hpAt(i, side) - hpAt(i - 1, side)) * f);
  const outpost = !!sc.outpost;
  const waves = mode === 'sublevel' ? (sc.boss ? 3 : 2) : 1;
  const waveOf = (round: number) => Math.min(waves - 1, Math.floor(((round - 1) * waves) / n));
  const hue = mode === 'sublevel' ? SECTOR_HUE[(Math.floor(((sc.stage ?? 1) - 1) / 10)) % SECTOR_HUE.length] : mode === 'siege' ? 250 : mode === 'boss' ? 270 : mode === 'beacon' ? 168 : mode === 'contest' ? 204 : 196;
  let speed = 1;
  try { speed = Number(localStorage.getItem(`${SPEED_KEY}.${mode}`)) === 2 ? 2 : 1; } catch { /* private mode */ }

  // Fleet: one sub per class you sent (lead hero tagged), plus ghost subs for rally members.
  const classes = TROOP_CLASSES.filter((c) => (b.attackerStart[c] ?? 0) >= 0.5).slice(0, 4);
  const SLOTS = [[26, 42], [13, 56], [30, 68], [12, 29]];
  const heroes = b.heroes ?? [];
  const fleet = classes.map((c, i) => `<div class="bt-unit bt-sub c-${c}" data-cls="${c}" style="--x:${SLOTS[i][0]}%;--y:${SLOTS[i][1]}%;--dl:-${(i * 0.6).toFixed(1)}s"><i class="bt-shadow"></i><i class="bt-lamp"></i><span class="bt-wake"><i></i><i></i><i></i></span>${subSvg(c, 'bt-subart')}
      ${i === 0 && heroes[0] ? `<span class="bt-hero">${heroPortrait(heroes[0], 'bt-himg')}<b>${esc(heroShort(heroes[0]))}</b></span>` : ''}</div>`).join('');
  const allies = Math.min(4, r.allies ?? 0);
  const ghosts = Array.from({ length: allies }, (_, i) => `<div class="bt-unit bt-ghost" style="--x:${(6 + i * 7)}%;--y:${(20 + (i % 2) * 56)}%"><i class="bt-shadow"></i>${subSvg(classes[0] ?? 'rifleman', 'bt-subart')}</div>`).join('');

  // Target side, per mode.
  let foe = '';
  if (mode === 'siege') {
    foe = `<div class="bt-unit bt-foe bt-dome${outpost ? ' outpost' : ''}" style="--x:70%;--y:51%">${GROUND}${pic(siegeArt(sc))}<span class="bt-breach"></span>${SHIELD_DOME}
      <i class="bt-turret t1"></i><i class="bt-turret t2"></i>${outpost ? '' : '<i class="bt-turret t3"></i>'}</div>`;
  } else if (mode === 'boss') {
    foe = `<div class="bt-unit bt-foe bt-boss" style="--x:73%;--y:47%">${GROUND}${pic(foeArt(sc))}<i class="bt-aura"></i></div>`;
  } else if (mode === 'sublevel') {
    const stage = sc.stage ?? 1;
    foe = Array.from({ length: waves }, (_, w) => {
      const last = w === waves - 1 && sc.boss;
      const units = last ? `<div class="bt-unit bt-foe big" style="--x:73%;--y:47%">${GROUND}${pic(stage % 10 === 0 ? 'guardian_colossus' : 'guardian_sentinel')}</div>`
        : [[70, 31], [83, 48], [68, 65]].map(([x, y], k) => `<div class="bt-unit bt-foe" style="--x:${x}%;--y:${y}%;--dl:-${(k * 0.5).toFixed(1)}s">${GROUND}${pic(EX_POOL[(stage + w * 2 + k) % EX_POOL.length])}</div>`).join('');
      return `<div class="bt-wave${w === 0 ? ' on' : ''}" data-w="${w}">${units}</div>`;
    }).join('');
  } else if (mode === 'beacon') {
    foe = `<div class="bt-unit bt-pod" style="--x:70%;--y:52%">${GROUND}<i class="bt-ping"></i><i class="bt-ping p2"></i>${pic('map/distress_beacon.png')}<i class="bt-tractor"></i></div>
      ${[[58, 28], [86, 36], [84, 72]].map(([x, y], k) => `<div class="bt-unit bt-foe bt-amb" data-k="${k}" style="--x:${x}%;--y:${y}%;--dl:-${(k * 0.7).toFixed(1)}s"><i class="bt-shadow"></i>${pic(['beast_eel', 'map/beast_crab.png', 'map/beast_angler.png'][k])}</div>`).join('')}`;
  } else if (mode === 'contest') {
    // The rival captain's squad: one submarine per class they brought, mirrored to face your fleet.
    const theirs = TROOP_CLASSES.filter((c) => (b.defenderStart[c] ?? 0) >= 0.5).slice(0, 3);
    const SPOTS = [[72, 42], [86, 56], [70, 66]];
    foe = (theirs.length ? theirs : ['rifleman' as TroopClass]).map((c, i) => `<div class="bt-unit bt-foe bt-esub c-${c}" style="--x:${SPOTS[i][0]}%;--y:${SPOTS[i][1]}%;--dl:-${(i * 0.5).toFixed(1)}s"><i class="bt-shadow"></i><i class="bt-lamp"></i>${subSvg(c, 'bt-subart')}</div>`).join('');
  } else {
    foe = `<div class="bt-unit bt-foe solo" style="--x:73%;--y:48%">${GROUND}${pic(foeArt(sc))}</div>`;
  }

  const sub = mode === 'sublevel' ? `Stage ${sc.stage ?? ''}${sc.boss ? ' · Boss' : ''}${sc.heroBonus ? ` · Vanguard +${sc.heroBonus}%` : ''}`
    : `${sc.level ? `Lv ${sc.level} ` : ''}${esc(sc.name)}${r.allies ? ` · ${r.allies} rally members` : ''}`;
  const foeLabel = mode === 'sublevel' ? esc(sc.name) : mode === 'beacon' ? 'Scavenger ambush' : esc(sc.name);
  const root = document.createElement('div');
  root.className = `bt m-${mode}`;
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', `${LABEL[mode]} battle`);
  root.innerHTML = `${backdrop(mode, hue, !!(sc.monster && SEA_MONSTERS.find((m) => m.id === sc.monster)?.storm))}
    <div class="bt-top">
      <div class="bt-row1"><span class="bt-badge">${mode === 'siege' && outpost ? 'Outpost Siege' : LABEL[mode]}</span><span class="bt-sub-t">${sub}</span>
        <span class="bt-ctrl"><button class="bt-speed" data-bt="speed" aria-label="Battle speed">${speed}x</button><button class="bt-skip" data-bt="skip">Skip ⏭</button></span></div>
      <div class="bt-bars">
        <div class="bt-hp you"><small>Your Fleet</small><span class="bt-bar"><i class="bt-fill"></i><i class="bt-lag"></i></span><b class="bt-num"></b></div>
        <div class="bt-hp foe${mode === 'boss' ? ' boss' : ''}${mode === 'siege' ? ' siege' : ''}"><small>${foeLabel}${mode === 'sublevel' ? ` · <em class="bt-wavelbl">Wave 1/${waves}</em>` : ''}</small>
          ${mode === 'siege' ? '<span class="bt-bar shield"><i class="bt-fill"></i></span>' : ''}
          <span class="bt-bar"><i class="bt-fill"></i><i class="bt-lag"></i>${mode === 'boss' ? '<i class="bt-ph p1"></i><i class="bt-ph p2"></i>' : ''}</span><b class="bt-num"></b></div>
      </div>
    </div>
    <div class="bt-stage">${ghosts}${fleet}${foe}<canvas class="bt-fxc" aria-hidden="true"></canvas><div class="bt-fx"></div><div class="bt-herald"></div><div class="bt-burst"></div></div>
    <div class="bt-result" hidden></div>`;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const stage = $('.bt-stage'), fxl = $('.bt-fx');

  // ---- Battle clock ----
  let clock = 0, last = performance.now(), raf = 0, ended = false, alive = true;
  const events: { at: number; run: () => void }[] = [];
  interface Fx { t0: number; dur: number; step: (k: number) => void; end?: () => void }
  let fx: Fx[] = [];
  const at = (t: number, run: () => void) => events.push({ at: t, run });
  const anim = (dur: number, step: (k: number) => void, end?: () => void) => fx.push({ t0: clock, dur, step, end });

  // ---- Crucible: the seabed behind the fight and the particle layer over it ----
  const bg = $('.bt-bg'), pfx = crucibleFx($<HTMLCanvasElement>('.bt-fxc'));
  const seed = { hunt: 11, siege: 23, boss: 37, sublevel: 41, beacon: 59, contest: 67 }[mode] + (mode === 'sublevel' ? Math.floor(((sc.stage ?? 1) - 1) / 10) : 0);
  const usePainting = () => { bg.classList.add('painted'); bg.style.backgroundImage = `url("${CRUCIBLE_BG}")`; };
  const layout = () => { if (!bg.classList.contains('painted')) paintSeabed($<HTMLCanvasElement>('.bt-floor'), root.clientWidth, root.clientHeight, hue, seed); pfx.resize(); };
  if (cruciblePainted()) usePainting(); else void crucibleImage().then((ok) => { if (ok && alive) usePainting(); });
  layout();
  const caus = causticUrl(); if (caus) bg.style.setProperty('--caus', `url("${caus}")`);
  let relayout = 0;
  const onResize = () => { window.clearTimeout(relayout); relayout = window.setTimeout(() => { if (alive) layout(); }, 160); };
  window.addEventListener('resize', onResize);

  // ---- Positions ----
  const pos = (el: Element) => { const a = el.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { x: a.left - s.left + a.width / 2, y: a.top - s.top + a.height / 2, w: a.width, h: a.height }; };
  const subs = () => [...root.querySelectorAll<HTMLElement>('.bt-sub:not(.sunk), .bt-ghost')];
  const foes = () => {
    if (mode === 'sublevel') return [...root.querySelectorAll<HTMLElement>('.bt-wave.on .bt-foe')];
    if (mode === 'beacon') return [...root.querySelectorAll<HTMLElement>('.bt-amb:not(.gone)')];
    return [...root.querySelectorAll<HTMLElement>('.bt-foe')];
  };

  // ---- Squadron abilities (Art Batch 24): an eight-frame effect strip played on the battle clock ----
  const ABILITY_BY_ID = Object.fromEntries(Object.values(SUB_ABILITY).map((a) => [a.id, a])) as Record<SubAbilityId, (typeof SUB_ABILITY)['scout']>;
  const called = new Set<SubAbilityId>();
  function subAbility(id: SubAbilityId) {
    const a = ABILITY_BY_ID[id]; if (!a) return;
    const onFoe = id === 'salvo' || id === 'flare';
    const list = onFoe ? foes() : subs(); if (!list.length) return;
    const ps = list.map(pos), cx = ps.reduce((t, p) => t + p.x, 0) / ps.length, cy = ps.reduce((t, p) => t + p.y, 0) / ps.length;
    // The whole group: its bounding box (a fleet stacked down the left side is far taller than one sub).
    const bw = Math.max(...ps.map((p) => p.x + p.w / 2)) - Math.min(...ps.map((p) => p.x - p.w / 2));
    const bh = Math.max(...ps.map((p) => p.y + p.h / 2)) - Math.min(...ps.map((p) => p.y - p.h / 2));
    const size = Math.round(Math.min(stage.clientWidth * 0.7, Math.max(130, Math.max(bw, bh) * (onFoe ? 1.3 : 1.2))));
    const e = el(`bt-subfx fx-${id}`, cx, cy, ''); e.style.width = e.style.height = `${size}px`;
    e.style.backgroundImage = `url("${sprite(`fx/${id}.webp`)}")`;
    if (!called.has(id)) burstCallout(`◈ ${a.name}${a.damagePct ? ` +${a.damagePct}%` : a.exposePct ? ` −${a.exposePct}% defence` : a.shieldPct ? ` ${a.shieldPct}% shield` : ''}`);
    called.add(id);
    anim(id === 'beacon' ? 1100 : 820, (k) => { e.style.backgroundPosition = `${(Math.min(7, Math.floor(k * 8)) / 7) * 100}% 0`; }, () => e.remove());
  }

  // ---- Effects ----
  function el(cls: string, x: number, y: number, html = '') {
    const e = document.createElement('div'); e.className = cls; e.style.left = `${x}px`; e.style.top = `${y}px`; e.innerHTML = html; fxl.appendChild(e); return e;
  }
  /** A torpedo, bolt or bio-shot: a launch flash, a glowing head riding its wake, then the detonation. `edge` stops it on the shield. */
  function shot(from: Element, to: Element, color: string, dur: number, opts: { cls?: string; arc?: number; edge?: boolean; onHit?: () => void } = {}) {
    const a = pos(from), t = pos(to), sx = a.x + a.w * 0.34 * (Math.sign(t.x - a.x) || 1), sy = a.y;
    let tx = t.x + (Math.random() - 0.5) * t.w * 0.3, ty = t.y + (Math.random() - 0.5) * t.h * 0.3;
    if (opts.edge) { const g = Math.atan2(sy - t.y, sx - t.x) + (Math.random() - 0.5) * 0.9; tx = t.x + Math.cos(g) * t.w * 0.58; ty = t.y - t.h * 0.06 + Math.sin(g) * t.h * 0.56; }
    const p = el(`bt-shot ${opts.cls ?? ''}`, sx, sy); p.style.setProperty('--c', color);
    const arc = opts.arc ?? 0, heavy = opts.cls === 'heavy', slim = opts.cls === 'bolt' || opts.cls === 'bio';
    const wake = heavy ? 17 : opts.cls === 'burst' ? 14 : opts.cls === 'bolt' ? 7 : opts.cls === 'bio' ? 9 : 11;
    pfx.muzzle(sx, sy, Math.atan2(ty - sy - arc, tx - sx), color, heavy ? 1.4 : slim ? 0.65 : 1);
    let lx = sx, ly = sy;
    anim(dur, (k) => {
      const x = sx + (tx - sx) * k, y = sy + (ty - sy) * k - Math.sin(k * Math.PI) * arc;
      if (k > 0) { p.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(y - ly, x - lx) * (180 / Math.PI)}deg)`; pfx.trail(lx, ly, x, y, color, wake); }
      p.style.left = `${x}px`; p.style.top = `${y}px`; lx = x; ly = y;
    }, () => { p.remove(); hit(tx, ty, color, heavy ? 1.7 : slim ? 0.8 : 1); opts.onHit?.(); });
  }
  function hit(x: number, y: number, color: string, scale = 1) {
    const f = el('bt-hit', x, y); f.style.setProperty('--c', color);
    pfx.impact(x, y, color, scale);
    anim(300, (k) => { f.style.transform = `translate(-50%, -50%) scale(${(0.3 + k * 1.4) * scale})`; f.style.opacity = `${1 - k}`; }, () => f.remove());
  }
  let numLane = 0;
  /** A floating damage number. Successive numbers take turns across four lanes so a volley never stacks into one blur. */
  function num(x: number, y: number, v: number, cls: string) {
    const lane = numLane++ % 4, taken = cls.startsWith('in'), dx = (lane - 1.5) * (taken ? 6 : 14);
    const nx = Math.max(30, Math.min(stage.clientWidth - 30, x + (lane - 1.5) * (taken ? 14 : 38) + (Math.random() - 0.5) * 10));
    const d = el(`bt-dmg ${cls}`, nx, y + (lane % 2 ? -22 : 4) * (taken ? 0.4 : 1) + (Math.random() - 0.5) * 8, `-${fmtNum(Math.max(1, Math.round(v)))}`);
    anim(900, (k) => { d.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% - ${k * 46}px)) scale(${k < 0.15 ? 0.6 + k * 4 : 1.2 - k * 0.2})`; d.style.opacity = `${k < 0.7 ? 1 : (1 - k) / 0.3}`; }, () => d.remove());
  }
  function shake(target: HTMLElement, cls = 'bt-shake') { target.classList.remove(cls); void target.offsetWidth; target.classList.add(cls); }
  function recoil(u: HTMLElement, dir: number) { anim(220, (k) => { u.style.translate = `${Math.sin(k * Math.PI) * -7 * dir}px 0`; }, () => { u.style.translate = ''; }); }
  function herald(text: string, cls = '') {
    const bn = $('.bt-herald'); bn.textContent = text; bn.className = `bt-herald on ${cls}`;
    anim(1100, () => {}, () => { bn.className = 'bt-herald'; });
  }
  function burstCallout(text: string) {
    const bx = $('.bt-burst'); const s = document.createElement('span'); s.textContent = text; bx.appendChild(s);
    anim(1400, (k) => { s.style.opacity = `${k < 0.8 ? 1 : (1 - k) * 5}`; s.style.transform = `translateY(${-k * 10}px)`; }, () => s.remove());
  }

  // ---- HP bars ----
  let youHp = youStart, foeHp = foeStart, shieldBroken = false, phase = 1, wave = 0, siegeLvl: SiegeLevel = 0;
  const SHIELD = 0.35;
  function setBars(lagOnly = false) {
    const y = $('.bt-hp.you'), f = $('.bt-hp.foe');
    const yp = (youHp / Math.max(1, youStart)) * 100;
    y.querySelector<HTMLElement>('.bt-fill')!.style.width = `${yp}%`;
    if (!lagOnly) window.setTimeout(() => { y.querySelector<HTMLElement>('.bt-lag')!.style.width = `${yp}%`; }, 260 / speed);
    y.querySelector('.bt-num')!.textContent = `${fmtNum(youHp)} / ${fmtNum(youStart)}`;
    y.classList.toggle('low', yp < 30);
    let fp = (foeHp / Math.max(1, foeStart)) * 100;
    if (mode === 'siege') {
      const sh = Math.max(0, foeHp - foeStart * (1 - SHIELD)) / (foeStart * SHIELD);
      f.querySelector<HTMLElement>('.bt-bar.shield .bt-fill')!.style.width = `${sh * 100}%`;
      fp = (Math.min(foeHp, foeStart * (1 - SHIELD)) / (foeStart * (1 - SHIELD))) * 100;
    }
    const main = f.querySelector<HTMLElement>('.bt-bar:not(.shield)')!;
    main.querySelector<HTMLElement>('.bt-fill')!.style.width = `${fp}%`;
    if (!lagOnly) window.setTimeout(() => { main.querySelector<HTMLElement>('.bt-lag')!.style.width = `${fp}%`; }, 260 / speed);
    f.querySelector('.bt-num')!.textContent = mode === 'siege' && !shieldBroken ? `Barrier ${fmtNum(Math.max(0, foeHp - Math.round(foeStart * (1 - SHIELD))))}` : `${fmtNum(foeHp)} / ${fmtNum(foeStart)}`;
  }
  /** Mode reactions to the target's health: shield breach, boss phases, waves, ambushers driven off, thermal venting. */
  function foeState(quiet = false) {
    const frac = foeHp / Math.max(1, foeStart);
    if (mode === 'siege') {
      if (!shieldBroken && frac <= 1 - SHIELD) {
        shieldBroken = true; root.querySelector('.bt-dome')?.classList.add('breached');
        if (!quiet) {
          herald(outpost ? 'Defences down' : 'Barrier breached', 'violet');           const dm = root.querySelector('.bt-dome');
          if (dm) { const p = pos(dm); pfx.ring(p.x, p.y, '#a5f3fc', p.w * 0.42, p.w * 0.98, 720, { w: 4 }); pfx.ring(p.x, p.y, '#a78bfa', p.w * 0.3, p.w * 0.86, 820, { w: 2.4, delay: 90 }); pfx.impact(p.x, p.y - p.h * 0.2, '#67e8f9', 1.5); }
        }
      }
      const hull = Math.min(1, frac / (1 - SHIELD));
      const lvl: SiegeLevel = !shieldBroken ? 0 : hull > 0.66 ? 1 : hull > 0.33 ? 2 : 3;
      if (lvl !== siegeLvl) {
        siegeLvl = lvl;
        const slot = root.querySelector('.bt-breach'); if (slot) slot.innerHTML = thermalBreach(lvl, 'bt-tb');
              }
    }
    if (mode === 'boss') {
      const p = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
      if (p !== phase) { phase = p; root.querySelector('.bt-boss')?.setAttribute('data-phase', String(p)); if (!quiet) { herald(p === 2 ? 'Phase 2 · Abyssal Beam' : 'Phase 3 · Frenzy', 'boss'); } }
    }
    if (mode === 'beacon') root.querySelectorAll<HTMLElement>('.bt-amb').forEach((a) => {
      const k = Number(a.dataset.k), gone = frac <= (2 - k) / 3 + 0.0001 && frac < 1;
      if (gone && !a.classList.contains('gone')) { a.classList.add('gone'); if (!quiet) { const p = pos(a); hit(p.x, p.y, '#34d399', 1.8); } }
    });
  }
  function sinkLosses(i: number) {
    const lft = left(i, 'a');
    root.querySelectorAll<HTMLElement>('.bt-sub').forEach((u) => { if ((lft[u.dataset.cls as TroopClass] ?? 0) < 0.5) u.classList.add('sunk'); });
  }
  function setWave(w: number, quiet = false) {
    if (mode !== 'sublevel' || w === wave) return;
    wave = w;
    root.querySelectorAll<HTMLElement>('.bt-wave').forEach((x) => x.classList.toggle('on', Number(x.dataset.w) === w));
    const l = root.querySelector('.bt-wavelbl'); if (l) l.textContent = `Wave ${w + 1}/${waves}`;
    if (!quiet) { herald(sc.boss && w === waves - 1 ? `Boss wave · ${sc.name}` : `Wave ${w + 1} / ${waves}`, 'wave'); }
  }

  // ---- Volleys per mode ----
  const COL = { you: '#67e8f9', burst: '#c4b5fd', foe: '#a78bfa', boss: '#c084fc', ambush: '#34d399', turret: '#818cf8', rival: '#f87171' };
  function yourVolley(t: number, dmg: number, burst: boolean, D: number) {
    const shooters = subs(); const targets = foes();
    if (!shooters.length || !targets.length) return;
    const shots = mode === 'hunt' ? 2 : mode === 'boss' ? 4 : 3, travel = D * 0.34;
    for (let k = 0; k < shots; k++) at(t + k * D * 0.05, () => {
      const s = shooters[k % shooters.length], tg = targets[k % targets.length];
      if (!s.isConnected || !tg.isConnected) return;
      recoil(s, 1);       shot(s, tg, burst ? COL.burst : COL.you, travel, {
        cls: burst ? 'burst' : '', arc: 14 + k * 6, edge: mode === 'siege' && !shieldBroken,
        onHit: () => {
          const p = pos(tg);
          if (mode === 'siege' && !shieldBroken) { const sh = root.querySelector<HTMLElement>('.bt-shield'); if (sh) shake(sh, 'bt-ripple'); }
          num(p.x, p.y - p.h * 0.25, dmg / shots, burst ? 'crit' : 'out');
          shake(tg);         },
      });
    });
  }
  function foeVolley(t: number, dmg: number, D: number) {
    const tgs = subs(); if (!tgs.length) return;
    const pick = (k: number) => tgs[k % tgs.length];
    const hitSub = (s: HTMLElement, v: number, cls = 'in') => { const p = pos(s); num(p.x + p.w * 0.12, p.y + p.h * 0.34, v, cls); shake(s); pfx.ring(p.x, p.y, COL.you, p.w * 0.3, p.w * 0.66, 320, { w: 2.2, sq: 0.5, a: 0.7 }); };
    if (mode === 'siege') {
      const turrets = [...root.querySelectorAll<HTMLElement>('.bt-turret')];
      turrets.forEach((tu, k) => at(t + k * D * 0.06, () => { shot(tu, pick(k), COL.turret, D * 0.26, { cls: 'bolt', arc: 6, onHit: () => hitSub(pick(k), dmg / turrets.length) }); }));
      return;
    }
    if (mode === 'boss') {
      const boss = root.querySelector<HTMLElement>('.bt-boss')!;
      if (phase === 1) { // Tentacle slam: one heavy blow across the whole fleet
        at(t, () => { boss.classList.remove('lunge'); void boss.offsetWidth; boss.classList.add('lunge'); });
        at(t + D * 0.22, () => { shake(stage, 'bt-quake'); const s = subs(); s.forEach((u) => { const p = pos(u); hit(p.x, p.y, COL.boss, 1.6); }); s.forEach((u) => hitSub(u, dmg / s.length, 'in heavy')); });
      } else if (phase === 2) { // Abyssal beam sweeping the lane
        at(t, () => {
          const a = pos(boss), s = subs(); if (!s.length) return;
          const tg = pos(s[0]), beam = el('bt-beam', a.x - a.w * 0.2, a.y);
          const len = Math.hypot(a.x - a.w * 0.2 - tg.x, a.y - tg.y), ang = Math.atan2(tg.y - a.y, tg.x - (a.x - a.w * 0.2)) * (180 / Math.PI);
                    anim(D * 0.4, (k) => { beam.style.width = `${len * Math.min(1, k * 2.2)}px`; beam.style.transform = `translateY(-50%) rotate(${ang + Math.sin(k * 6) * 6}deg)`; beam.style.opacity = `${k < 0.8 ? 1 : (1 - k) * 5}`; }, () => beam.remove());
        });
        at(t + D * 0.28, () => { shake(stage, 'bt-quake'); const s = subs(); s.forEach((u) => hitSub(u, dmg / s.length, 'in heavy')); });
      } else { // Frenzy: three quick strikes
        for (let k = 0; k < 3; k++) at(t + k * D * 0.1, () => { boss.classList.remove('lunge'); void boss.offsetWidth; boss.classList.add('lunge'); shot(boss, pick(k), COL.boss, D * 0.14, { cls: 'heavy', onHit: () => { hitSub(pick(k), dmg / 3, 'in heavy'); } }); });
      }
      return;
    }
    const attackers = foes(); if (!attackers.length) return;
    if (mode === 'contest') {
      attackers.forEach((a, k) => at(t + k * D * 0.07, () => { if (!a.isConnected) return; recoil(a, -1); shot(a, pick(k), COL.rival, D * 0.26, { cls: 'bolt', arc: 12 + k * 5, onHit: () => hitSub(pick(k), dmg / attackers.length) }); }));
      return;
    }
    const shots = mode === 'beacon' ? attackers.length : Math.min(2, attackers.length);
    for (let k = 0; k < shots; k++) at(t + k * D * 0.07, () => {
      const a = attackers[k % attackers.length]; if (!a.isConnected) return;
      a.classList.remove('lunge'); void a.offsetWidth; a.classList.add('lunge');
      shot(a, pick(k), mode === 'beacon' ? COL.ambush : COL.foe, D * 0.24, { cls: 'bio', arc: 10, onHit: () => { hitSub(pick(k), dmg / shots); } });
    });
  }

  // ---- Script the whole fight on the battle clock ----
  // Hunts and bosses open with the fleet gliding in from the left edge, so the first volley is a visible approach,
  // not a cut.
  const glide = mode === 'hunt' || mode === 'boss' || mode === 'beacon' || mode === 'contest';
  const OPEN = glide ? 1350 : 900;
  let T = OPEN;
  const D = ROUND_MS[mode];
  if (glide) {
    const units = [...root.querySelectorAll<HTMLElement>('.bt-sub, .bt-ghost')], far = -stage.clientWidth * 0.32;
    units.forEach((u) => { u.style.translate = `${far}px 0`; });
    anim(1100, (k) => { const e = 1 - (1 - k) ** 3; units.forEach((u) => { u.style.translate = `${far * (1 - e)}px 0`; }); }, () => units.forEach((u) => { u.style.translate = ''; }));
  }
  at(glide ? 700 : 160, () => { // the flagship pings the field
    const lead = subs()[0]; if (!lead) return;
    const p = pos(lead), reach = stage.clientWidth * 0.62;
    for (let k = 0; k < 3; k++) pfx.ring(p.x, p.y, COL.you, 12, reach, 1500, { w: 1.6, sq: 0.52, a: 0.5, delay: k * 230 });
  });
  at(80, () => {
    herald(mode === 'boss' ? `${sc.name}` : mode === 'siege' ? (outpost ? 'Assault the outpost' : 'Breach the dome') : mode === 'beacon' ? 'Ambush! Defend the pod' : mode === 'sublevel' ? `Wave 1 / ${waves}` : 'Contact · Weapons free', mode === 'boss' ? 'boss' : '');
  });
  // A fight settled in one or two rounds still plays at least MIN_BEATS exchanges: each round is split into equal
  // beats, damage and health interpolated across them, so the bars still land exactly on the report's numbers.
  const per = Math.max(1, Math.ceil(MIN_BEATS / n));
  // Long fights are compressed so the exchange itself stays within about 4.5 seconds at 1x (Skip and 2x still apply).
  const beatD = Math.max(380, Math.min(per > 1 ? Math.max(D * 0.82, 560) : D, 4500 / (n * per)));
  for (let i = 1; i <= rounds.length; i++) {
    const rd = rounds[i - 1], dOut = squadSize(rd.defenderLosses) * HP_PER_SUB, dIn = squadSize(rd.attackerLosses) * HP_PER_SUB;
    const bursts = (b.bursts ?? []).filter((u) => u.round === i);
    for (let j = 0; j < per; j++) {
      const t0 = T, f = (j + 1) / per, first = j === 0, bd = first && bursts.length ? beatD * 0.12 : 0;
      if (mode === 'sublevel' && first) { const w = waveOf(i); at(t0, () => setWave(w)); }
      if (first && bursts.length) at(t0, () => { bursts.forEach((u) => burstCallout(`✦ ${heroShort(u.hero)} · ${u.skill} +${u.pct}%`)); });
      if (first) for (const u of (b.subFx ?? []).filter((x) => x.round === i)) at(t0 + beatD * 0.05, () => subAbility(u.id));
      yourVolley(t0 + bd, dOut / per, first && bursts.length > 0, beatD);
      at(t0 + beatD * 0.42 + bd, () => { foeHp = hpMid(i, f, 'd'); setBars(); foeState(); });
      foeVolley(t0 + beatD * 0.5 + bd, dIn / per, beatD);
      at(t0 + beatD * 0.88 + bd, () => { youHp = hpMid(i, f, 'a'); setBars(); if (j === per - 1) sinkLosses(i); });
      T += beatD + bd;
    }
  }
  // Finale: the beast goes down (or the fleet breaks off) on screen before the result card covers the field.
  const FINALE = mode === 'hunt' || mode === 'boss' || mode === 'contest' ? 1150 : 500;
  at(T + 120, () => finale());
  at(T + FINALE, () => finish());

  function finale() {
    const tgs = [...root.querySelectorAll<HTMLElement>('.bt-foe:not(.bt-amb)')];
    if (r.won) {
      tgs.forEach((t, k) => at(clock + k * 90, () => {
        const p = pos(t);
        pfx.impact(p.x, p.y, '#a5f3fc', 2.2); pfx.ring(p.x, p.y, '#67e8f9', p.w * 0.2, p.w * 1.1, 760, { w: 3.4, sq: 0.6 });
        pfx.ring(p.x, p.y, '#a78bfa', p.w * 0.1, p.w * 0.8, 860, { w: 2, sq: 0.6, delay: 120 });
        t.classList.add('down');
      }));
      shake(stage, 'bt-quake');
      if (mode === 'hunt' || mode === 'boss') herald(mode === 'boss' ? 'Boss slain' : `${sc.name} slain`, 'win');
      else if (mode === 'contest') herald('Rival squad retreats', 'win');
    } else {
      // The beast lands a last blow and the fleet breaks off toward the left edge.
      tgs.forEach((t) => { t.classList.remove('lunge'); void t.offsetWidth; t.classList.add('lunge'); });
      const units = subs(), far = -stage.clientWidth * 0.18;
      anim(900, (k) => { units.forEach((u) => { u.style.translate = `${far * k * k}px 0`; u.style.opacity = `${1 - k * 0.5}`; }); });
      if (mode === 'hunt' || mode === 'boss' || mode === 'contest') herald(mode === 'contest' ? 'Squad retreating' : 'Fleet breaking off', 'lose');
    }
  }

  // ---- Result ----
  function finish() {
    if (ended) return;
    ended = true; events.length = 0;
    for (let pass = 0; pass < 4 && fx.length; pass++) { const running = fx; fx = []; for (const f of running) { f.step(1); f.end?.(); } } // ends spawn more: flush those too
    fx = []; fxl.replaceChildren(); pfx.clear();
    youHp = hpAt(rounds.length, 'a'); foeHp = hpAt(rounds.length, 'd'); setBars(); foeState(true); sinkLosses(rounds.length);
    if (mode === 'sublevel') setWave(waveOf(rounds.length), true);
    root.querySelector('.bt-skip')?.setAttribute('disabled', '');
    root.classList.add(r.won ? 'won' : 'lost');
    if (r.won) root.querySelectorAll('.bt-foe:not(.bt-amb)').forEach((f) => f.classList.add('down'));
        const dealt = foeStart - foeHp, taken = youStart - youHp;
    const subtitle = r.won
      ? { hunt: 'Leviathan slain', siege: outpost ? 'Outpost taken' : 'Dome breached', boss: 'Boss slain', sublevel: 'Stratum breached', beacon: 'Beacon recovered', contest: 'The Strata Pocket is yours' }[mode]
      : { hunt: 'The Leviathan escaped', siege: 'Assault repelled', boss: 'The boss holds the deep', sublevel: 'The vanguard fell back', beacon: 'Beacon lost: still on the radar', contest: 'Your squad retreats to the Home Dome' }[mode];
    const lostSubs = squadSize(r.lost), dmgSubs = squadSize(r.damaged);
    const res = $('.bt-result');
    res.hidden = false;
    res.innerHTML = `<div class="bt-card ${r.won ? 'win' : 'loss'}">
      <span class="bt-badge">${LABEL[mode]}</span>
      <h2>${r.won ? 'Victory' : 'Defeat'}</h2><p class="bt-subtitle">${subtitle}</p>
      <dl class="bt-stats"><div><dt>Damage dealt</dt><dd>${fmtNum(dealt)}</dd></div><div><dt>Damage taken</dt><dd>${fmtNum(taken)}</dd></div>
        <div><dt>Rounds</dt><dd>${rounds.length}</dd></div><div><dt>${r.noLosses ? 'Subs lost' : 'Subs to Medbay'}</dt><dd>${r.noLosses ? 'None' : `${fmtNum(dmgSubs)}${lostSubs ? ` · ${fmtNum(lostSubs)} sunk` : ''}`}</dd></div></dl>
      ${r.loot.length ? `<div class="bt-loot"><small>${mode === 'beacon' ? 'Beacon reward (claim on the Sonar Radar)' : mode === 'siege' ? 'Raid haul' : mode === 'boss' ? 'Boss loot' : 'Rewards'}</small>${chips(r.loot)}</div>` : r.won ? '' : '<p class="bt-tip">Level heroes, enhance gear and commission more subs, then try again.</p>'}
      <div class="bt-acts"><button class="bt-btn ghost" data-bt="report">Full report</button>
        ${mode === 'sublevel' ? (r.won && hooks.next ? '<button class="bt-btn ghost" data-bt="close">Back to the Depths</button><button class="bt-btn" data-bt="next">Next Stage ▸</button>' : '<button class="bt-btn" data-bt="close">Back to the Depths</button>') : `<button class="bt-btn" data-bt="map">${hooks.closeLabel ?? 'Return to Trench Map'}</button>`}</div></div>`;
    res.querySelector<HTMLElement>('.bt-acts .bt-btn:last-child')?.focus();
  }

  // ---- Loop & controls ----
  function frame(now: number) {
    if (!alive) return;
    const dt = Math.min(64, now - last); last = now;
    if (!ended) {
      clock += dt * speed;
      events.sort((a, c) => a.at - c.at);
      while (events.length && events[0].at <= clock) events.shift()!.run();
    } else clock += dt;
    // An effect's end often starts others (a torpedo landing spawns its flash and its damage number), so the list is
    // swapped out first: anything added while stepping lands in the new list instead of being dropped.
    const running = fx; fx = [];
    for (const f of running) { const k = Math.min(1, (clock - f.t0) / f.dur); f.step(k); if (k >= 1) f.end?.(); else fx.push(f); }
    pfx.step(dt * (ended ? 1 : speed));
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!alive) return;
    alive = false; cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); window.clearTimeout(relayout); root.remove();
    if (scene.open?.root === root) { scene.open = null; setBattleAudio(false); }
    hooks.closed?.();
  }
  function onKey(e: KeyboardEvent) { if (e.key === 'Escape') { e.preventDefault(); if (!ended) finish(); else stop(); } }
  root.addEventListener('click', (e) => {
    const bt = (e.target as HTMLElement).closest<HTMLElement>('[data-bt]'); if (!bt) return;
    const a = bt.dataset.bt;
    if (a === 'speed') { speed = speed === 1 ? 2 : 1; bt.textContent = `${speed}x`; bt.classList.toggle('fast', speed > 1); try { localStorage.setItem(`${SPEED_KEY}.${mode}`, String(speed)); } catch { /* ignore */ } }
    else if (a === 'skip') finish();
    else if (a === 'report') { stop(); hooks.report(r.id); }
    else if (a === 'map') { stop(); hooks.toMap(); }
    else if (a === 'next') { stop(); hooks.next?.(); }
    else if (a === 'close') stop();
  });
  document.addEventListener('keydown', onKey);
  root.querySelector('.bt-speed')?.classList.toggle('fast', speed > 1);
  setBars(); foeState(true);
  scene.open = { root, stop };
  setBattleAudio(true); playBattleCue(); vibrate(HAPTIC.battle); // the ambient theme ducks under the fight and comes back when the scene closes
  raf = requestAnimationFrame(frame);
}

/** Shared by the report view: does this report have a fight worth replaying? */
export type { Squad };
