/**
 * The Perimeter Sonar cue: a deep, muffled active-sonar ping with a long underwater echo tail, over a low
 * hull-pressure thrum. Synthesised with Web Audio (no file, nothing chiptune: sine partials through low-pass
 * filters and a feedback delay), so it plays offline.
 *
 * It has its own Settings toggle ("Sonar alert ping", on by default) and waits for a first tap, as browsers
 * require, before it can sound.
 */
const PREF_KEY = 'abysmal-dominion.sonarping';
let on = true;
try { on = localStorage.getItem(PREF_KEY) !== '0'; } catch { /* private mode */ }
let ctx: AudioContext | null = null;

export const sonarPingOn = () => on;
export function setSonarPing(v: boolean) {
  on = v;
  try { localStorage.setItem(PREF_KEY, v ? '1' : '0'); } catch { /* ignore */ }
  if (v) unlock();
}

function unlock() {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}
if (typeof window !== 'undefined') {
  const first = () => { if (on) unlock(); window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); };
  window.addEventListener('pointerdown', first);
  window.addEventListener('keydown', first);
}

/** One ping-and-thrum. `urgent` pitches the ping a little higher and tightens the echo. Silent when the toggle is off. */
export function playSonarPing(urgent = false) {
  if (!on || !ctx || ctx.state !== 'running') return;
  const c = ctx, t = c.currentTime;
  const out = c.createGain(); out.gain.value = 0.55; out.connect(c.destination);
  // Water muffles the highs.
  const muffle = c.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 1500; muffle.Q.value = 0.7; muffle.connect(out);
  // The echo: a feedback delay, darker on every return.
  const delay = c.createDelay(2); delay.delayTime.value = urgent ? 0.28 : 0.42;
  const fb = c.createGain(); fb.gain.value = 0.42;
  const dark = c.createBiquadFilter(); dark.type = 'lowpass'; dark.frequency.value = 900;
  delay.connect(dark).connect(fb).connect(delay); dark.connect(muffle);

  // The ping: a sine with a slight downward glide and a soft bell partial.
  const f0 = urgent ? 980 : 820;
  for (const [mult, level] of [[1, 0.5], [2.01, 0.12]] as const) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f0 * mult, t); o.frequency.exponentialRampToValueAtTime(f0 * mult * 0.94, t + 1.2);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g); g.connect(muffle); g.connect(delay);
    o.start(t); o.stop(t + 1.5);
  }
  // The hull-pressure thrum: two low sines beating against each other, swelling in and out.
  const thrum = c.createGain(); thrum.gain.setValueAtTime(0.0001, t); thrum.gain.exponentialRampToValueAtTime(0.5, t + 0.35); thrum.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
  thrum.connect(lp).connect(out);
  for (const f of [46, 49.5]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(thrum); o.start(t); o.stop(t + 2.5); }
  // A faint groan of the hull plates.
  const groan = c.createOscillator(), gg = c.createGain();
  groan.type = 'triangle'; groan.frequency.setValueAtTime(70, t + 0.2); groan.frequency.linearRampToValueAtTime(58, t + 1.8);
  gg.gain.setValueAtTime(0.0001, t + 0.2); gg.gain.exponentialRampToValueAtTime(0.08, t + 0.6); gg.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
  groan.connect(gg).connect(lp); groan.start(t + 0.2); groan.stop(t + 2);
  setTimeout(() => { try { out.disconnect(); } catch { /* gone */ } }, 6000);
}
