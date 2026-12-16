import type { BuildingId } from '../data/buildings';
import { sprite } from './html';
import { SeaSwimmers } from './paintedswim';
import { DOME_ART } from './domeart';
import { Crew } from './residents';
import type { NavPlot } from './crewnav';
import type { GameState } from '../core/state';

/**
 * Life in the painted Dominion: the residents going about their work on the floor (src/ui/residents.ts, finding their way
 * with src/ui/crewnav.ts), and sea life swimming past behind the dome glass. The sharks, the whale and the manta bend
 * and flap as they swim (see paintedswim.ts); the smaller fish and the jellies play their atlas frames.
 *
 *   src/ui/crewfiles.json -> crew-<role>.<hash>.webp      walk, stand and work, 8 directions (tools/resident-sheets.py)
 *   public/sprites/dome/painted/life/fish-<kind>.webp     3 swimming frames in a row (all facing right)
 *   DOME_ART.glassMask (domeart.ts)                       where the ocean shows through the glass (fish are clipped to it)
 *
 * Everything here is decoration: no element takes a tap, and nothing reads or changes the game. The layers live in the
 * painted view's stage, outside the markup it rebuilds, so residents keep walking across re-renders. The loop runs only
 * while the view is on screen and the page is visible; with reduced motion the residents stand still and no fish swim.
 */

import type { CrewRole } from './residents';
export type { CrewRole } from './residents';
export type FishKind = 'school' | 'reef' | 'manta' | 'shark' | 'jelly' | 'whale';

/** Each fish atlas's frame [width, height], and how wide it is drawn on the painting. */
const FISH: Record<FishKind, { cell: [number, number]; len: number; speed: number; fps: number; frames: number[] }> = {
  school: { cell: [160, 69], len: 38, speed: 34, fps: 7, frames: [0, 1, 2, 1] },
  reef: { cell: [120, 68], len: 34, speed: 26, fps: 6, frames: [0, 1, 2, 1] },
  manta: { cell: [260, 104], len: 100, speed: 20, fps: 3, frames: [0, 1, 2, 1] },
  shark: { cell: [300, 112], len: 118, speed: 30, fps: 4, frames: [0, 1, 2, 1] },
  jelly: { cell: [150, 75], len: 44, speed: 7, fps: 2.5, frames: [0, 1, 2, 1] },
  whale: { cell: [420, 154], len: 250, speed: 11, fps: 1.5, frames: [0, 1, 2, 1] },
};

/** Which crew a building sends out. */
/** The walkers the crew sends out: one per three crew at their posts (2–12), in proportion to the roles (sub crews
 *  walk in diver's gear). Without a crew yet, the Dome's buildings decide as before. */
export function crewMix(s: GameState): CrewRole[] | null {
  const c = s.crew; if (!c) return null;
  const counts: [CrewRole, number][] = [['engineer', c.roles.engineer - c.busy.engineer], ['scientist', c.roles.scientist - c.busy.scientist], ['diver', c.roles.diver - c.busy.diver + c.roles.subcrew - c.busy.subcrew], ['medic', c.roles.medic - c.busy.medic], ['guard', c.roles.guard - c.busy.guard], ['worker', c.roles.worker - c.busy.worker]];
  const total = counts.reduce((a, [, n]) => a + Math.max(0, n), 0); if (!total) return [];
  const want = Math.max(2, Math.min(12, Math.round(total / 3)));
  const out: CrewRole[] = [];
  // Largest-remainder split, so a role with any crew at all tends to show.
  const shares = counts.map(([r, n]) => ({ r, q: (Math.max(0, n) / total) * want }));
  for (const sh of shares) for (let i = 0; i < Math.floor(sh.q); i++) out.push(sh.r);
  for (const sh of shares.sort((a, b) => (b.q % 1) - (a.q % 1))) if (out.length < want && sh.q > 0) out.push(sh.r);
  return out.slice(0, want);
}
export const ROLE_OF: Record<BuildingId, CrewRole> = {
  magmacore: 'engineer', exchanger: 'engineer', mirror: 'engineer', quarters: 'engineer', messhall: 'worker',
  sickbay: 'medic', dome: 'medic',
  diverbay: 'diver', subdock: 'diver',
  barracks: 'guard', hullbay: 'guard', spearbay: 'guard', goliathbay: 'guard', bulkhead: 'guard',
  archive: 'scientist', hall: 'scientist', relicbeacon: 'scientist', temple: 'scientist',
  kelpfarm: 'worker', quarry: 'worker', ventrig: 'worker', smeltery: 'worker', vault: 'worker',
};

/** A plot as the residents see it (crewnav.ts NavPlot): its pad, its width, what stands there and which painting. */
export type LifePlot = NavPlot;

interface Swimmer { el: HTMLElement; kind: FishKind; x: number; y: number; dir: 1 | -1; scale: number; wait: number; t: number; bob: number }
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class DomeLife {
  /** Crew layer (no stacking context of its own, so each walker sorts with the buildings by depth). */
  readonly crewLayer: HTMLDivElement;
  /** Sea layer, clipped to the dome glass and drawn under the light rays. */
  readonly seaLayer: HTMLDivElement;
  private crew: Crew;
  private key = '';
  private staffKey = '';
  private fish: Swimmer[] = [];
  private swim: SeaSwimmers | null = null;
  private raf = 0;
  private last = 0;
  private host: HTMLElement | null = null;

  constructor() {
    this.crewLayer = document.createElement('div'); this.crewLayer.className = 'pd-life'; this.crewLayer.setAttribute('aria-hidden', 'true');
    this.crew = new Crew(this.crewLayer);
    // the test tools look the residents over through this (only with ?film in the address)
    if (typeof location !== 'undefined' && /[?&]film\b/.test(location.search)) (window as unknown as { __residents?: Crew }).__residents = this.crew;
    this.seaLayer = document.createElement('div'); this.seaLayer.className = 'pd-sea'; this.seaLayer.setAttribute('aria-hidden', 'true');
    this.seaLayer.style.setProperty('--mask', `url("${sprite(DOME_ART.glassMask)}")`);
    document.addEventListener('visibilitychange', () => this.kick());
  }

  /** Bring the residents in line with the dome: a new layout (built, upgraded) maps the floor again; the crew's
   *  numbers and trades follow the crew at their posts (or, without a crew yet, the buildings). */
  update(plots: LifePlot[], mix: CrewRole[] | null = null) {
    const key = plots.map((p) => `${p.id}:${p.built ? p.art ?? p.b : ''}`).join('|');
    if (key !== this.key) { this.key = key; this.crew.layout(plots); }
    const built = plots.filter((p) => p.built && p.b && p.id !== 'p_magmacore');
    const roles = mix ?? built.slice(0, Math.min(10, 2 + Math.floor(built.length / 3))).map((p) => ROLE_OF[p.b!] ?? 'worker');
    const sk = roles.join(',');
    if (sk !== this.staffKey) { this.staffKey = sk; this.crew.staff(roles); }
    if (!this.fish.length) {
      const kinds: FishKind[] = ['school', 'school', 'reef', 'jelly', 'jelly'];
      this.swim = new SeaSwimmers(this.seaLayer);
      for (const kind of kinds) {
        const el = document.createElement('i'); el.className = 'pd-fish';
        const f = FISH[kind];
        el.style.cssText = `width:${f.len}px;height:${(f.len * f.cell[1] / f.cell[0]).toFixed(1)}px;background-image:url("${sprite(`dome/painted/life/fish-${kind}.webp`)}")`;
        this.seaLayer.appendChild(el);
        const s: Swimmer = { el, kind, x: 0, y: 0, dir: 1, scale: 1, wait: 0, t: 0, bob: Math.random() * 6 };
        this.spawn(s, true);
        this.fish.push(s);
      }
    }
    this.draw(true);
  }

  /** Start (or keep) the loop while the view is in the page. */
  attach(host: HTMLElement) { this.host = host; this.kick(); }

  private kick() {
    if (this.raf || reduced() || document.hidden || !this.host?.isConnected) return;
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = 0;
      if (document.hidden || !this.host?.isConnected) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      if (dt >= 1 / 61) { this.last = now; this.step(dt); this.draw(false); }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private spawn(s: Swimmer, first: boolean) {
    const f = FISH[s.kind];
    s.dir = Math.random() < 0.5 ? 1 : -1;
    // a far fish is smaller and swims higher up the glass
    s.scale = s.kind === 'whale' ? rnd(0.7, 1) : rnd(0.6, 1.1);
    s.y = DOME_ART.swimShift + (s.kind === 'whale' ? rnd(60, 150) : rnd(30, 230 - f.len * 0.2));
    const off = f.len * s.scale + 20;
    s.x = first ? rnd(60, DOME_ART.w - 60) : s.dir > 0 ? -off : DOME_ART.w + off;
    s.wait = first ? 0 : rnd(2, s.kind === 'whale' ? 40 : 14);
    s.t = Math.random() * 4;
  }

  private step(dt: number) {
    this.crew.step(dt);
    for (const s of this.fish) {
      s.t += dt;
      if (s.wait > 0) { s.wait -= dt; continue; }
      const f = FISH[s.kind];
      s.x += s.dir * f.speed * s.scale * dt;
      const off = f.len * s.scale + 30;
      if (s.x < -off || s.x > DOME_ART.w + off) this.spawn(s, false);
    }
    this.swim?.step(dt);
  }

  private draw(_all: boolean) {
    this.crew.draw();
    for (const s of this.fish) {
      const f = FISH[s.kind];
      const frame = f.frames[Math.floor(s.t * f.fps) % f.frames.length];
      const bob = Math.sin(s.t * (s.kind === 'jelly' ? 1.2 : 0.8) + s.bob) * (s.kind === 'jelly' ? 6 : 3);
      s.el.style.transform = `translate3d(${(s.x - f.len / 2).toFixed(1)}px,${(s.y + bob).toFixed(1)}px,0) scale(${(s.dir * s.scale).toFixed(3)},${s.scale.toFixed(3)})`;
      s.el.style.backgroundPositionX = `${frame * 50}%`;
      s.el.style.visibility = s.wait > 0 ? 'hidden' : '';
    }
    this.swim?.draw();
  }
}
