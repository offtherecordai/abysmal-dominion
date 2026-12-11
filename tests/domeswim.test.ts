import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOME_TIERS } from '../src/data/dome';
import { newGame } from '../src/core/state';
import { baseView } from '../src/ui/baseview';
import { cityGround, domeScene } from '../src/ui/dome';
import {
  SWIM_ART, SWIM_GAP, SWIM_LANES, SWIM_MAX, SWIM_MIN, pickSwimmer, resetSwim, setSwimActive, swimGap, swimLayerHtml, swimPod, swimRunning, swimmerHtml,
  type Swimmer, type SwimKind,
} from '../src/ui/domeswim';

/** A small seeded generator, so every run draws the same sea. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const CSS = readFileSync('src/ui/styles.css', 'utf8');
const rule = (sel: string) => { const i = CSS.indexOf(`\n${sel} {`); expect(i, sel).toBeGreaterThan(-1); return CSS.slice(i, CSS.indexOf('}\n', i) + 1); };
const keyframes = (name: string) => { const i = CSS.indexOf(`@keyframes ${name} {`); expect(i, name).toBeGreaterThan(-1); return CSS.slice(i, CSS.indexOf('}\n', i) + 1); };

describe('Dominion sea life: who swims where', () => {
  it('keeps every swim inside its own stretch of water', () => {
    const rand = seeded(7);
    for (let i = 0; i < 3000; i++) {
      const s = pickSwimmer([], 1_000_000, rand, null, 0, rand())!;
      const l = SWIM_LANES[s.water];
      expect(l).toBeTruthy();
      expect(s.left / 100).toBeGreaterThanOrEqual(l.x0 - 1e-6);
      expect((s.left + s.span + s.w) / 100).toBeLessThanOrEqual(l.x1 + 1e-4);
      expect(s.mid / 100).toBeGreaterThanOrEqual(l.y0 - 1e-6);
      expect(s.mid / 100).toBeLessThanOrEqual(l.y1 + 1e-6);
      expect(s.span).toBeGreaterThan(s.w);                       // it goes somewhere
      expect(s.dim).toBeGreaterThan(0.4); expect(s.dim).toBeLessThanOrEqual(1);
      if (s.kind === 'whale') { expect(l.whale).toBe(true); expect(s.dur).toBeGreaterThanOrEqual(60_000); expect(s.dur).toBeLessThanOrEqual(90_000); expect(s.w).toBeGreaterThan(8); }
      else { expect(s.dur).toBeGreaterThanOrEqual(30_000); expect(s.dur).toBeLessThanOrEqual(56_000); expect(s.w).toBeLessThan(5); }
    }
  });

  it('sends out sharks both ways, a whale now and then, and never two whales or more than six in all', () => {
    const rand = seeded(11);
    let pod: Swimmer[] = [], now = 5_000_000, id = 0, whaleFrom = 0, most = 0;
    const kinds = new Map<SwimKind, number>(); let ltr = 0, rtl = 0;
    for (let i = 0; i < 2500; i++) {
      now += swimGap(rand);
      pod = pod.filter((s) => s.born + s.dur > now);
      const next = pickSwimmer(pod, now, rand, null, whaleFrom);
      if (next) {
        pod.push({ ...next, id: ++id });
        kinds.set(next.kind, (kinds.get(next.kind) ?? 0) + 1);
        if (next.flip) rtl++; else ltr++;
        if (next.kind === 'whale') whaleFrom = next.born + next.dur + 50_000;
      }
      most = Math.max(most, pod.length);
      expect(pod.length).toBeLessThanOrEqual(SWIM_MAX);
      expect(pod.filter((s) => s.kind === 'whale').length).toBeLessThanOrEqual(1);
      // No stretch of water holds more than it has room for.
      SWIM_LANES.forEach((l, w) => expect(pod.filter((s) => s.water === w).length).toBeLessThanOrEqual(l.room));
    }
    expect(kinds.get('shark_a')).toBeGreaterThan(100);
    expect(kinds.get('shark_b')).toBeGreaterThan(100);
    expect(kinds.get('whale')).toBeGreaterThan(10);
    expect(kinds.get('whale')!).toBeLessThan((kinds.get('shark_a')! + kinds.get('shark_b')!) / 4);   // the whale is the rare one
    expect(ltr).toBeGreaterThan(300); expect(rtl).toBeGreaterThan(300);
    expect(most).toBeGreaterThanOrEqual(4);
  });

  it('adds nothing to water that is already full', () => {
    const rand = seeded(3);
    const pod: Swimmer[] = [];
    while (pod.length < SWIM_MAX) pod.push({ ...pickSwimmer(pod, 1000, rand)!, id: pod.length + 1 });
    expect(pickSwimmer(pod, 1000, rand)).toBeNull();
    expect(pickSwimmer(pod, 1000 + 120_000, rand)).not.toBeNull();   // once they have swum off there is room again
  });

  it('waits 6 to 14 seconds between arrivals', () => {
    expect(SWIM_GAP).toEqual([6000, 14000]);
    expect(swimGap(() => 0)).toBe(6000); expect(swimGap(() => 0.999999)).toBeLessThanOrEqual(14000);
    const rand = seeded(5);
    for (let i = 0; i < 500; i++) { const g = swimGap(rand); expect(g).toBeGreaterThanOrEqual(6000); expect(g).toBeLessThanOrEqual(14000); }
    expect(SWIM_MIN).toBe(3); expect(SWIM_MAX).toBe(6);
  });

  it('favours the water the player is looking at', () => {
    // Panned up to the open water over the middle of the dome's north rim.
    const view = { x0: 0.39, x1: 0.62, y0: 0, y1: 0.2 };
    // The two stretches at either end are out of view, so they get far fewer of the sharks than they would otherwise.
    const share = (v: typeof view | null) => { const rand = seeded(21); let n = 0; for (let i = 0; i < 800; i++) { const s = pickSwimmer([], 1000, rand, v)!; if (s.water === 1 || s.water === 2) n++; } return n / 800; };
    expect(share(null) - share(view)).toBeGreaterThan(0.15);
    // In the wide water over the crown, a shark's swim passes through the part in view.
    const up = { x0: 0.6, x1: 0.83, y0: 0, y1: 0.45 }, rand = seeded(9);
    for (let i = 0; i < 300; i++) {
      const s = pickSwimmer([], 1000, rand, up)!;
      if (s.water !== 0 || s.kind === 'whale') continue;
      expect(s.left / 100).toBeLessThan(up.x1); expect((s.left + s.span + s.w) / 100).toBeGreaterThan(up.x0);
    }
  });
});

describe('Dominion sea life: markup and styles', () => {
  const base: Swimmer = { id: 4, kind: 'shark_a', water: 0, left: 20, mid: 9, span: 30, w: 3, flip: false, dim: 0.8, dur: 40_000, bobMs: 3000, born: 100_000 };

  it('starts each animation where the creature has got to, so a redraw does not send it back', () => {
    const html = swimmerHtml(base, 100_000 + 12_345);
    expect(html).toContain('data-sw="4"');
    expect(html).toContain('animation-duration:40000ms;animation-delay:-12345ms');
    expect(html).toContain(`animation-duration:3000ms;animation-delay:-${12_345 % 6000}ms`);
    expect(html).toContain('left:20%;top:9%;width:30%');
    expect(html).toContain('width:10%;aspect-ratio:232/106;opacity:0.8');      // 3 of the track's 30
    expect(html).toContain('sprites/ambient/shark_a.webp');
    expect(swimmerHtml(base, 99_000)).toContain('animation-delay:0ms');         // never a wait before it shows
  });

  it('mirrors a picture that swims right-to-left, and only that one', () => {
    expect(swimmerHtml(base, 100_000)).toContain('class="sw" ');
    expect(swimmerHtml({ ...base, flip: true }, 100_000)).toContain('class="sw rtl" ');
    expect(rule('.sw.rtl .sw-f')).toContain('scaleX(-1)');
    expect(rule('.sw.rtl')).toContain('sw-glide-back');
    expect(keyframes('sw-glide')).toContain('translate3d(100%, 0, 0)');
    expect(keyframes('sw-glide-back')).toContain('translate3d(-100%, 0, 0)');
    expect(swimmerHtml({ ...base, kind: 'whale' }, 100_000)).toContain('class="sw-b slow"');
  });

  it('moves with transforms and opacity only: no layout properties, filters or shadows', () => {
    for (const name of ['sw-glide', 'sw-glide-back', 'sw-bob', 'sw-bob-slow']) {
      const body = keyframes(name);
      const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      expect(props.length, name).toBeGreaterThan(0);
      for (const p of props) expect(['transform', 'opacity'], `${name}: ${p}`).toContain(p);
      expect(body).toContain('translate3d(');
    }
    for (const sel of ['.sw', '.sw-f', '.sw-b', '.sw.rtl .sw-f']) expect(rule(sel), sel).not.toMatch(/filter|shadow|blur/);
    expect(swimmerHtml(base, 100_000)).not.toMatch(/filter|shadow|blur/);
    expect(rule('.sw')).toContain('will-change: transform, opacity');
    expect(CSS).toMatch(/\.deck \.city-swim \{[^}]*pointer-events: none/);
    expect(CSS).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.fx, \.deck \.city-swim \{ display: none; \}/);
  });

  it('has a small picture with its own transparency for each creature', () => {
    for (const [kind, art] of Object.entries(SWIM_ART)) {
      const f = `public/sprites/ambient/${kind}.webp`;
      expect(existsSync(f), f).toBe(true);
      const b = readFileSync(f);
      expect(b.toString('ascii', 0, 4)).toBe('RIFF'); expect(b.toString('ascii', 12, 16)).toBe('VP8X');
      expect(b[20] & 0x10, `${f} alpha`).not.toBe(0);
      expect([1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]).toEqual([art.w, art.h]);
      expect(b.length).toBeLessThan(40_000);
    }
  });

  it('lies in the scene over the deck floor and under the buildings, and stays out of the tier preview', () => {
    const s = newGame(1), tier = DOME_TIERS[0];
    const scene = domeScene(s, { tier, skin: s.skins.equipped, life: swimLayerHtml() });
    const at = (t: string) => { const i = scene.indexOf(t); expect(i, t).toBeGreaterThan(-1); return i; };
    expect(at('class="city-swim"')).toBeGreaterThan(at('class="deck-art"'));
    expect(at('class="city-swim"')).toBeLessThan(at('class="mod'));
    expect(domeScene(s, { tier, skin: s.skins.equipped, preview: true })).not.toContain('city-swim');
    expect(cityGround('<i></i>', true)).not.toContain('city-swim');
    // 2.0: the Dominion is the painted scene (ui/painted.ts), whose floor painting carries its own sea life; the
    // swim layer above belongs to the older painted deck, kept for reference.
    expect(baseView(s, { tab: 'base' } as never)).toContain('<div class="city citypd" data-keep="city">');
  });
});

describe('Dominion sea life: the one timer', () => {
  /** A stand-in page: one layer that keeps what is put into it, and the listeners the module asks for. */
  function page(opts: { reduced?: boolean; layer?: boolean } = {}) {
    const nodes: { dataset: { sw: string }; remove: () => void }[] = [];
    const listeners: Record<string, (ev?: unknown) => void> = {};
    const layer = {
      offsetWidth: 1704, offsetHeight: 1617, isConnected: true,
      closest: () => ({ scrollLeft: 662, scrollTop: 435, clientWidth: 390, clientHeight: 739 }),
      insertAdjacentHTML: (_: string, html: string) => { const sw = /data-sw="(\d+)"/.exec(html)![1]; const n = { dataset: { sw }, remove: () => { nodes.splice(nodes.indexOf(n), 1); } }; nodes.push(n); },
      querySelectorAll: () => [...nodes],
      replaceChildren: () => { nodes.length = 0; },
    };
    const doc = { hidden: false, addEventListener: (t: string, f: (ev?: unknown) => void) => { listeners[t] = f; }, querySelector: () => (opts.layer === false ? null : layer) };
    const mq = { matches: !!opts.reduced, addEventListener: (_: string, f: () => void) => { listeners.motion = f; } };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('matchMedia', () => mq);
    return { nodes, listeners, doc, mq };
  }
  afterEach(() => { resetSwim(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('starts with three already out there and keeps three to six as the minutes pass', () => {
    vi.useFakeTimers(); vi.spyOn(Math, 'random').mockImplementation(seeded(42));
    const { nodes } = page();
    setSwimActive(true);
    expect(swimRunning()).toBe(true);
    expect(swimPod().length).toBe(SWIM_MIN);
    for (const s of swimPod()) expect(s.born).toBeLessThan(Date.now());      // part-way along, not all setting off at once
    let most = 0;
    for (let i = 0; i < 600; i++) {
      vi.advanceTimersByTime(1000);
      expect(swimPod().length).toBeGreaterThanOrEqual(SWIM_MIN);
      expect(swimPod().length).toBeLessThanOrEqual(SWIM_MAX);
      most = Math.max(most, swimPod().length);
    }
    expect(most).toBeGreaterThan(SWIM_MIN);
    // After a tick, the page holds exactly the creatures still out there.
    vi.advanceTimersByTime(14_000);
    const live = swimPod().filter((s) => s.born + s.dur > Date.now() - 14_000).length;
    expect(nodes.length).toBeLessThanOrEqual(SWIM_MAX); expect(nodes.length).toBeGreaterThanOrEqual(Math.min(SWIM_MIN, live));
    expect(vi.getTimerCount()).toBe(1);                                      // one timer, ever
  });

  it('clears the timer on leaving the Dominion and sets it going again on coming back', () => {
    vi.useFakeTimers();
    page();
    setSwimActive(true);
    expect(vi.getTimerCount()).toBe(1);
    setSwimActive(false);
    expect(swimRunning()).toBe(false); expect(vi.getTimerCount()).toBe(0);
    const had = swimPod().length;
    vi.advanceTimersByTime(60_000);
    expect(swimPod().length).toBe(had);                                      // nothing sets off while away
    setSwimActive(true);
    expect(swimRunning()).toBe(true); expect(vi.getTimerCount()).toBe(1);
    setSwimActive(true); setSwimActive(true);                                // every redraw calls it: still one timer
    expect(vi.getTimerCount()).toBe(1);
  });

  it('clears the timer while the page is hidden', () => {
    vi.useFakeTimers();
    const { doc, listeners } = page();
    setSwimActive(true);
    doc.hidden = true; listeners.visibilitychange();
    expect(swimRunning()).toBe(false); expect(vi.getTimerCount()).toBe(0);
    setSwimActive(true);                                                     // a redraw while hidden does not restart it
    expect(swimRunning()).toBe(false);
    doc.hidden = false; listeners.visibilitychange();
    expect(swimRunning()).toBe(true); expect(vi.getTimerCount()).toBe(1);
  });

  it('does nothing when the Dominion is not the screen showing', () => {
    vi.useFakeTimers();
    page({ layer: false });
    setSwimActive(true);
    expect(swimRunning()).toBe(false); expect(swimPod().length).toBe(0); expect(vi.getTimerCount()).toBe(0);
  });

  it('draws nothing and runs no timer when the player asks for reduced motion', () => {
    vi.useFakeTimers();
    const { mq, listeners, nodes } = page({ reduced: true });
    setSwimActive(true);
    expect(swimRunning()).toBe(false); expect(swimPod().length).toBe(0); expect(vi.getTimerCount()).toBe(0);
    expect(swimLayerHtml()).toBe('<div class="city-swim" aria-hidden="true"></div>');
    // Turned off mid-visit it starts; turned on mid-visit it clears the water at once.
    mq.matches = false; listeners.motion();
    expect(swimRunning()).toBe(true); expect(swimPod().length).toBe(SWIM_MIN);
    expect(swimLayerHtml()).toContain('class="sw');
    mq.matches = true; listeners.motion();
    expect(swimRunning()).toBe(false); expect(swimPod().length).toBe(0); expect(nodes.length).toBe(0);
    expect(swimLayerHtml()).not.toContain('class="sw');
  });

  it('takes a creature off the page the moment its swim ends, and tops the water up', () => {
    vi.useFakeTimers(); vi.spyOn(Math, 'random').mockImplementation(seeded(8));
    const { listeners, nodes } = page();
    setSwimActive(true);
    const first = swimPod()[0];
    const el = { dataset: { sw: String(first.id) }, classList: { contains: (c: string) => c === 'sw' }, parentElement: { isConnected: true, offsetWidth: 1704, offsetHeight: 1617, closest: () => null, insertAdjacentHTML: () => {}, querySelectorAll: () => [] }, remove: vi.fn() };
    listeners.animationend({ target: el, animationName: 'sw-glide' });
    expect(el.remove).toHaveBeenCalled();
    expect(swimPod().some((s) => s.id === first.id)).toBe(false);
    expect(swimPod().length).toBe(SWIM_MIN);                                 // a new one set off in its place
    // Someone else's animation ending is none of its business.
    const other = { dataset: {}, classList: { contains: () => false }, remove: vi.fn() };
    listeners.animationend({ target: other, animationName: 'hrReady' });
    expect(other.remove).not.toHaveBeenCalled();
    expect(nodes.length).toBeGreaterThan(0);
  });
});
