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

// ---------------- Mini-game cues (Abyssal Navigator, Leviathan Assault) ----------------
/** A short filtered-noise burst: impacts, explosions, slams. */
function noiseHit(dur: number, freq: number, level: number, q = 0.8) {
  const c = ctx!, t = c.currentTime, len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.25), t + dur); f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus()); src.start(t); src.stop(t + dur);
}
/** A sine or triangle blip with a pitch glide. */
function blip(f0: number, f1: number, dur: number, level: number, type: OscillatorType = 'sine', delay = 0) {
  const c = ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus()); o.start(t); o.stop(t + dur + 0.02);
}
export type MgCue = 'pickup' | 'relic' | 'patch' | 'hit' | 'crash' | 'torpedo' | 'weak' | 'armor' | 'warn' | 'slam' | 'roar' | 'win' | 'lose' | 'count' | 'go';
/** One mini-game sound; silent when Combat & Sonar SFX is off. */
export function playMg(cue: MgCue) {
  if (!ready()) return;
  switch (cue) {
    case 'pickup': blip(880, 1320, 0.12, 0.12, 'triangle'); break;
    case 'relic': blip(660, 990, 0.18, 0.14, 'triangle'); blip(990, 1480, 0.25, 0.1, 'sine', 0.1); break;
    case 'patch': blip(440, 660, 0.16, 0.12, 'sine'); blip(660, 880, 0.18, 0.1, 'sine', 0.09); break;
    case 'hit': noiseHit(0.32, 900, 0.5); blip(120, 60, 0.3, 0.3, 'sine'); break;
    case 'crash': noiseHit(0.9, 700, 0.7); blip(90, 40, 0.8, 0.4, 'sine'); break;
    case 'torpedo': noiseHit(0.18, 2400, 0.12, 2); blip(320, 180, 0.15, 0.06, 'triangle'); break;
    case 'weak': noiseHit(0.35, 1600, 0.35); blip(520, 260, 0.2, 0.1, 'triangle'); break;
    case 'armor': blip(260, 210, 0.08, 0.08, 'square'); noiseHit(0.12, 600, 0.12); break;
    case 'warn': blip(740, 740, 0.12, 0.08, 'square'); blip(740, 740, 0.12, 0.08, 'square', 0.18); break;
    case 'slam': noiseHit(0.6, 400, 0.7); blip(70, 35, 0.6, 0.45, 'sine'); break;
    case 'roar': noiseHit(1.2, 300, 0.5, 4); blip(110, 55, 1.1, 0.25, 'sawtooth'); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => blip(f, f, 0.32, 0.1, 'triangle', i * 0.12)); break;
    case 'lose': [392, 330, 262].forEach((f, i) => blip(f, f * 0.97, 0.4, 0.1, 'triangle', i * 0.18)); break;
    case 'count': blip(660, 660, 0.1, 0.08, 'sine'); break;
    case 'go': blip(990, 990, 0.25, 0.1, 'sine'); break;
  }
}

// ---------------- Volumes: effects and ambience (music has its own in platform/audio.ts) ----------------
const vol = (k: string, d: number) => { try { const v = localStorage.getItem(`abysmal-dominion.${k}`); return v == null ? d : Math.max(0, Math.min(1, Number(v) || 0)); } catch { return d; } };
let fxVol = vol('fxvol', 1), ambVol = vol('ambvol', 0.7);
export const effectsVolume = () => fxVol, ambienceVolume = () => ambVol;
export function setEffectsVolume(v: number) { fxVol = Math.max(0, Math.min(1, v)); try { localStorage.setItem('abysmal-dominion.fxvol', String(fxVol)); } catch { /* ignore */ } if (fxBus) fxBus.gain.value = fxVol; }
export function setAmbienceVolume(v: number) { ambVol = Math.max(0, Math.min(1, v)); try { localStorage.setItem('abysmal-dominion.ambvol', String(ambVol)); } catch { /* ignore */ } if (ambBus && ctx) ambBus.gain.setTargetAtTime(ambOn ? ambVol * 0.5 : 0, ctx.currentTime, 0.5); }
let fxBus: GainNode | null = null;
/** Effects route through one bus at the effects volume. */
function bus(): AudioNode { const c = ctx!; if (!fxBus) { fxBus = c.createGain(); fxBus.gain.value = fxVol; fxBus.connect(c.destination); } return fxBus; }

// ---------------- Construction and reward cues ----------------
export type UiCue = 'build' | 'built' | 'reward' | 'tap' | 'levelup' | 'launch';
export function playUi(cue: UiCue) {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime, out = bus();
  const tone = (f: number, d: number, at: number, lvl: number, type: OscillatorType = 'triangle') => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(lvl, t + at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + at + d); o.connect(g).connect(out); o.start(t + at); o.stop(t + at + d + 0.02); };
  const knock = (at: number, f: number) => { const len = Math.floor(c.sampleRate * 0.25), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.12)); const s = c.createBufferSource(); s.buffer = b; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 6; const g = c.createGain(); g.gain.value = 0.5; s.connect(bp).connect(g).connect(out); s.start(t + at); };
  if (cue === 'build') { knock(0, 900); knock(0.14, 1300); knock(0.3, 700); }
  if (cue === 'built') { knock(0, 1100); [392, 523, 659].forEach((f, i) => tone(f, 0.45, 0.08 + i * 0.09, 0.09)); }
  if (cue === 'reward') { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.35, i * 0.06, 0.07, 'sine')); }
  if (cue === 'levelup') { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.5, i * 0.08, 0.08)); }
  if (cue === 'tap') tone(1400, 0.05, 0, 0.03, 'sine');
  if (cue === 'launch') engine(c, t, out);
}

/** A submarine pulling away: a low engine drone that opens up, with the propeller beat quickening, and a wash of bubbles. */
function engine(c: AudioContext, t: number, out: AudioNode) {
  const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(), am = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(42, t); o.frequency.linearRampToValueAtTime(58, t + 1.4);
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(160, t); lp.frequency.exponentialRampToValueAtTime(700, t + 1.1); lp.frequency.exponentialRampToValueAtTime(240, t + 2.2);
  lfo.frequency.setValueAtTime(6, t); lfo.frequency.linearRampToValueAtTime(15, t + 1.6); depth.gain.value = 0.45; am.gain.value = 0.55;
  lfo.connect(depth).connect(am.gain);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
  o.connect(lp).connect(am).connect(g).connect(out); o.start(t); lfo.start(t); o.stop(t + 2.4); lfo.stop(t + 2.4);
  const len = Math.floor(c.sampleRate * 1.6), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (i < len * 0.1 ? i / (len * 0.1) : Math.exp(-(i - len * 0.1) / (len * 0.35)));
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain(); s.buffer = b; bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 1.2; ng.gain.value = 0.12;
  s.connect(bp).connect(ng).connect(out); s.start(t + 0.2);
}

/**
 * Each building has its own short voice when you open it: the Magma Core thrums, vents hiss, smelters ring like an
 * anvil, kelp farms bubble, bays answer with a hatch and a pneumatic sigh, research halls ping like sonar, living
 * quarters chime, the Vault locks with a heavy bolt. Original, synthesised, on the effects bus.
 */
let lastBuildingAt = 0;
export function playBuilding(id: string) {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime, out = bus();
  if (t - lastBuildingAt < 0.25) return; lastBuildingAt = t;
  const tone = (f: number, d: number, at: number, lvl: number, type: OscillatorType = 'sine', glide = 0) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t + at); if (glide) o.frequency.exponentialRampToValueAtTime(f * glide, t + at + d); g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(lvl, t + at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + at + d); o.connect(g).connect(out); o.start(t + at); o.stop(t + at + d + 0.02); };
  const noise = (at: number, d: number, f: number, q: number, lvl: number, type: BiquadFilterType = 'bandpass') => { const len = Math.floor(c.sampleRate * d), b = c.createBuffer(1, len, c.sampleRate), x = b.getChannelData(0); for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3)); const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = lvl; s.connect(fl).connect(g).connect(out); s.start(t + at); };
  const bubbles = (n: number) => { for (let i = 0; i < n; i++) tone(500 + i * 170, 0.08, i * 0.07, 0.04, 'sine', 1.8); };
  switch (VOICE[id] ?? 'chime') {
    case 'core': tone(55, 0.9, 0, 0.2); tone(110, 0.7, 0.02, 0.08, 'triangle'); noise(0, 0.6, 140, 0.8, 0.25, 'lowpass'); break;
    case 'vent': noise(0, 0.5, 3200, 0.7, 0.18, 'highpass'); bubbles(3); break;
    case 'anvil': noise(0, 0.25, 2600, 9, 0.35); tone(1870, 0.5, 0, 0.05, 'triangle'); noise(0.16, 0.2, 1900, 9, 0.22); break;
    case 'kelp': bubbles(5); tone(330, 0.5, 0, 0.03, 'sine', 1.2); break;
    case 'bay': noise(0, 0.18, 300, 2, 0.45); noise(0.12, 0.45, 2400, 0.6, 0.12, 'highpass'); break;
    case 'sonar': tone(1250, 0.6, 0, 0.07); tone(1250, 0.5, 0.32, 0.025); break;
    case 'vault': noise(0, 0.22, 180, 3, 0.55); noise(0.2, 0.06, 3000, 6, 0.25); tone(90, 0.4, 0, 0.1, 'triangle'); break;
    case 'boom': tone(48, 1, 0, 0.22, 'sine', 0.7); noise(0, 0.5, 220, 1.5, 0.35); break;
    default: tone(523, 0.35, 0, 0.05, 'triangle'); tone(784, 0.4, 0.07, 0.04, 'triangle');
  }
}
const VOICE: Record<string, 'core' | 'vent' | 'anvil' | 'kelp' | 'bay' | 'sonar' | 'vault' | 'boom' | 'chime'> = {
  magmacore: 'core', exchanger: 'vent', ventrig: 'vent', quarry: 'anvil', smeltery: 'anvil', kelpfarm: 'kelp',
  barracks: 'bay', subdock: 'bay', hullbay: 'bay', spearbay: 'bay', diverbay: 'bay', goliathbay: 'bay',
  archive: 'sonar', temple: 'sonar', mirror: 'sonar', relicbeacon: 'sonar', vault: 'vault', bulkhead: 'boom',
  dome: 'chime', quarters: 'chime', messhall: 'chime', sickbay: 'chime', hall: 'chime',
};

// ---------------- The ambience: an original underwater soundscape, synthesised ----------------
/**
 * Layers: a deep water bed (brown noise through a slowly breathing low-pass), the Dome's hum (two detuned low sines),
 * bubbles (short rising blips at random), hull creaks (resonant noise sweeps), and distant creature calls (slow,
 * gliding sines through an echo) every half a minute or so. Each screen sets its own mix: the Dome is warm and
 * mechanical, the Trench is open water and creatures, the Depths are darker and heavier. Calm, for long sessions.
 */
export type AmbScene = 'dome' | 'trench' | 'depths' | 'quiet';
let ambOn = vol('ambon', 1) > 0, ambBus: GainNode | null = null, bedF: BiquadFilterNode | null = null, humG: GainNode | null = null, scene: AmbScene = 'quiet', timers: number[] = [];
export const ambienceOn = () => ambOn;
export function setAmbience(v: boolean) { ambOn = v; try { localStorage.setItem('abysmal-dominion.ambon', v ? '1' : '0'); } catch { /* ignore */ } if (v) unlock(); startAmbience(); if (ambBus && ctx) ambBus.gain.setTargetAtTime(v ? ambVol * 0.5 : 0, ctx.currentTime, 0.6); }
function startAmbience() {
  if (!ctx || ctx.state !== 'running' || ambBus || !ambOn) return;
  const c = ctx;
  ambBus = c.createGain(); ambBus.gain.value = 0; ambBus.connect(c.destination);
  ambBus.gain.setTargetAtTime(ambVol * 0.5, c.currentTime, 2);
  // Water bed: brown noise.
  const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  const bed = c.createBufferSource(); bed.buffer = buf; bed.loop = true;
  bedF = c.createBiquadFilter(); bedF.type = 'lowpass'; bedF.frequency.value = 260; bedF.Q.value = 0.4;
  const bedG = c.createGain(); bedG.gain.value = 0.55;
  const lfo = c.createOscillator(), lfoG = c.createGain(); lfo.frequency.value = 0.05; lfoG.gain.value = 90; lfo.connect(lfoG).connect(bedF.frequency); lfo.start();
  bed.connect(bedF).connect(bedG).connect(ambBus); bed.start();
  // The Dome's hum.
  humG = c.createGain(); humG.gain.value = 0; humG.connect(ambBus);
  for (const f of [55, 55.7, 110.3]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = c.createGain(); g.gain.value = f > 100 ? 0.04 : 0.09; o.connect(g).connect(humG); o.start(); }
  applyScene();
  const loop = (fn: () => void, min: number, max: number) => { const go = () => { if (!ambBus) return; if (ambOn) fn(); timers.push(window.setTimeout(go, (min + Math.random() * (max - min)) * 1000)); }; timers.push(window.setTimeout(go, (min / 2 + Math.random() * min) * 1000)); };
  loop(() => { if (scene !== 'quiet') bubbles(); }, 3, 9);
  loop(() => { if (scene === 'dome' || scene === 'depths') creak(); }, 14, 32);
  loop(() => { if (scene === 'trench' || scene === 'depths') creature(); }, 22, 55);
}
function applyScene() {
  if (!ctx || !bedF || !humG) return;
  const t = ctx.currentTime;
  bedF.frequency.setTargetAtTime(scene === 'depths' ? 160 : scene === 'trench' ? 320 : 240, t, 1.5);
  humG.gain.setTargetAtTime(scene === 'dome' ? 1 : scene === 'depths' ? 0.3 : 0, t, 1.5);
}
/** The screen changed: cross-fade the ambience to its mix. */
export function setAmbienceScene(s: AmbScene) { if (s === scene) return; scene = s; if (ctx?.state === 'running') startAmbience(); applyScene(); }
function bubbles() {
  const c = ctx!, t = c.currentTime, n = 2 + Math.floor(Math.random() * 5);
  for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), at = t + i * (0.05 + Math.random() * 0.12), f = 500 + Math.random() * 900; o.type = 'sine'; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * 1.8, at + 0.06); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.05, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07); o.connect(g).connect(ambBus!); o.start(at); o.stop(at + 0.08); }
}
function creak() {
  const c = ctx!, t = c.currentTime, dur = 0.8 + Math.random() * 0.8, len = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
  const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 18; const f0 = 180 + Math.random() * 160;
  f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.6), t + dur);
  const g = c.createGain(); g.gain.value = 0.35; s.connect(f).connect(g).connect(ambBus!); s.start(t);
}
function creature() {
  const c = ctx!, t = c.currentTime, dur = 2.5 + Math.random() * 2.5, f0 = 140 + Math.random() * 220;
  const delay = c.createDelay(3); delay.delayTime.value = 0.9; const fb = c.createGain(); fb.gain.value = 0.35; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  delay.connect(fb).connect(lp).connect(delay); lp.connect(ambBus!);
  for (const [m, lvl] of [[1, 0.06], [1.5, 0.02]] as const) {
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0 * m, t); o.frequency.linearRampToValueAtTime(f0 * m * (1.3 + Math.random() * 0.5), t + dur * 0.45); o.frequency.linearRampToValueAtTime(f0 * m * 0.8, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(lvl, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ambBus!); g.connect(delay); o.start(t); o.stop(t + dur + 0.05);
  }
}
if (typeof window !== 'undefined') {
  // Start once audio may play (first tap), and pause with the page.
  const tryStart = () => { if (ambOn) { unlock(); window.setTimeout(startAmbience, 50); } };
  window.addEventListener('pointerdown', tryStart, { once: true });
  document.addEventListener('visibilitychange', () => { if (ambBus && ctx) ambBus.gain.setTargetAtTime(document.hidden || !ambOn ? 0 : ambVol * 0.5, ctx.currentTime, 0.3); });
}
