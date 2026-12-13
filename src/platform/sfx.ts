/**
 * Combat & Sonar SFX, synthesised with Web Audio (no files, nothing chiptune: sine partials, filtered noise, low-pass
 * filters and a feedback delay), so they play offline:
 *  - the Perimeter Sonar cue: a deep, muffled active-sonar ping with a long underwater echo over a hull-pressure thrum;
 *  - the battle cue: a low dive swell and a muffled hull boom as a fight opens.
 * One Settings toggle ("Combat & Sonar SFX", on by default, kept in localStorage) silences them all. Browsers need a
 * first tap before audio can play; until then the cues stay silent rather than throw.
 */
const PREF_KEY = 'abysmal-dominion.sfx', OLD_KEY = 'abysmal-dominion.sonarping';
let on = true;
try { const v = localStorage.getItem(PREF_KEY) ?? localStorage.getItem(OLD_KEY); on = v !== '0'; } catch { /* private mode */ }
let ctx: AudioContext | null = null;

export const sfxOn = () => on;
export function setSfx(v: boolean) {
  on = v;
  try { localStorage.setItem(PREF_KEY, v ? '1' : '0'); } catch { /* ignore */ }
  if (v) unlock();
}

function unlock() {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return;
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); } catch { ctx = null; }
}
if (typeof window !== 'undefined') {
  const first = () => { if (on) unlock(); window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); };
  window.addEventListener('pointerdown', first);
  window.addEventListener('keydown', first);
}
const ready = () => on && !!ctx && ctx.state === 'running';

/** One ping-and-thrum. `urgent` pitches the ping a little higher and tightens the echo. Silent when the toggle is off. */
export function playSonarPing(urgent = false) {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime;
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

/** A fight opens: a low dive swell into a muffled hull boom. */
export function playBattleCue() {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime;
  const out = c.createGain(); out.gain.value = 0.5; out.connect(c.destination);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(220, t); lp.frequency.exponentialRampToValueAtTime(900, t + 0.5); lp.connect(out);
  // The swell: a detuned pair rising a fifth.
  for (const d of [0, 7]) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(82 + d, t + 0.6); o.detune.value = d * 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(lp); o.start(t); o.stop(t + 1);
  }
  // The boom: a burst of low-passed noise with a thump under it.
  const len = Math.floor(c.sampleRate * 0.8), buf = c.createBuffer(1, len, c.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const n = c.createBufferSource(), ng = c.createGain(), nlp = c.createBiquadFilter();
  n.buffer = buf; nlp.type = 'lowpass'; nlp.frequency.value = 260; ng.gain.value = 0.7;
  n.connect(nlp).connect(ng).connect(out); n.start(t + 0.55);
  const k = c.createOscillator(), kg = c.createGain();
  k.type = 'sine'; k.frequency.setValueAtTime(90, t + 0.55); k.frequency.exponentialRampToValueAtTime(38, t + 1.1);
  kg.gain.setValueAtTime(0.0001, t + 0.55); kg.gain.exponentialRampToValueAtTime(0.6, t + 0.57); kg.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
  k.connect(kg).connect(out); k.start(t + 0.55); k.stop(t + 1.3);
  setTimeout(() => { try { out.disconnect(); } catch { /* gone */ } }, 2500);
}

// ---------------- UI sounds (Phase 3 game feel) ----------------
// Soft, underwater and glassy: sine partials through a low-pass, never a square-wave beep. The same toggle silences them.
let lastTap = 0;
/** A button tap: a tiny muffled bubble. Throttled so a fast run of taps never stacks up. */
export function playTap() {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime;
  if (t - lastTap < 0.07) return;
  lastTap = t;
  const out = c.createGain(); out.gain.value = 0.16; out.connect(c.destination);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.connect(out);
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.06);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  o.connect(g).connect(lp); o.start(t); o.stop(t + 0.13);
  setTimeout(() => { try { out.disconnect(); } catch { /* gone */ } }, 400);
}
/** A chest or reward claim: a rising glassy shimmer with a soft echo. */
export function playClaim() {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime;
  const out = c.createGain(); out.gain.value = 0.22; out.connect(c.destination);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.connect(out);
  const delay = c.createDelay(1); delay.delayTime.value = 0.18;
  const fb = c.createGain(); fb.gain.value = 0.3; delay.connect(fb).connect(delay); delay.connect(lp);
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain(), at = t + i * 0.055;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.35, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    o.connect(g); g.connect(lp); g.connect(delay); o.start(at); o.stop(at + 0.55);
  });
  setTimeout(() => { try { out.disconnect(); } catch { /* gone */ } }, 2000);
}
/** Power went up: a short warm swell that lifts a fifth, with a faint sparkle on top. */
export function playPowerUp() {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime;
  const out = c.createGain(); out.gain.value = 0.2; out.connect(c.destination);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, t); lp.frequency.exponentialRampToValueAtTime(2400, t + 0.4); lp.connect(out);
  for (const [f0, f1, lvl] of [[196, 293.66, 0.4], [392, 587.33, 0.18]] as const) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.35);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(lvl, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(lp); o.start(t); o.stop(t + 0.75);
  }
  const sp = c.createOscillator(), sg = c.createGain();
  sp.type = 'sine'; sp.frequency.value = 1760;
  sg.gain.setValueAtTime(0.0001, t + 0.3); sg.gain.exponentialRampToValueAtTime(0.08, t + 0.32); sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
  sp.connect(sg).connect(out); sp.start(t + 0.3); sp.stop(t + 0.75);
  setTimeout(() => { try { out.disconnect(); } catch { /* gone */ } }, 1200);
}
