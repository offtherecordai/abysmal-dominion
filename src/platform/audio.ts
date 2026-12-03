/**
 * Procedural audio: every sound is synthesized with WebAudio, so the game ships no audio files.
 * Swap `play()` internals for sampled assets later without touching call sites.
 */
export type Sfx = 'click' | 'build' | 'complete' | 'coin' | 'win' | 'lose' | 'alarm' | 'sparkle' | 'claim';

const PREF_KEY = 'abysmal-dominion.audio';
interface Prefs { sfx: boolean; music: boolean }
let prefs: Prefs = { sfx: true, music: false };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') }; } catch { /* private mode */ }

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let ambient: { stop: () => void } | null = null;

function ac(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.25, glideTo?: number) {
  const c = ac(); if (!c || !master) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, c.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(master); o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
}

function noise(start: number, dur: number, vol = 0.15, cutoff = 900) {
  const c = ac(); if (!c || !master) return;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf; f.type = 'lowpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(vol, c.currentTime + start); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  src.connect(f).connect(g).connect(master); src.start(c.currentTime + start);
}

export function play(sfx: Sfx) {
  if (!prefs.sfx) return;
  switch (sfx) {
    case 'click': tone(660, 0, 0.05, 'triangle', 0.08); break;
    case 'build': noise(0, 0.12, 0.12, 2400); tone(220, 0.02, 0.12, 'square', 0.06); tone(180, 0.14, 0.1, 'square', 0.05); break;
    case 'complete': [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.25, 'triangle', 0.16)); break;
    case 'claim': tone(880, 0, 0.08, 'triangle', 0.12); tone(1320, 0.07, 0.14, 'triangle', 0.1); break;
    case 'coin': [988, 1319].forEach((f, i) => tone(f, i * 0.07, 0.3, 'square', 0.07)); break;
    case 'win': [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.11, 0.35, 'sawtooth', 0.07)); break;
    case 'lose': tone(330, 0, 0.5, 'sawtooth', 0.08, 110); noise(0, 0.4, 0.1, 400); break;
    case 'alarm': for (let i = 0; i < 3; i++) tone(740, i * 0.3, 0.2, 'square', 0.08, 520); break;
    case 'sparkle': for (let i = 0; i < 8; i++) tone(1200 + i * 180, i * 0.05, 0.18, 'sine', 0.07); break;
  }
}

/** Slow abyssal drone: filtered noise plus two detuned sub oscillators with an LFO swell. */
function startAmbient() {
  const c = ac(); if (!c || !master || ambient) return;
  const out = c.createGain(); out.gain.value = 0.0001; out.connect(master);
  out.gain.exponentialRampToValueAtTime(0.22, c.currentTime + 3);
  const oscs = [55, 55.4, 82.4].map((f) => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(out); o.start(); return o; });
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.08; lfo.connect(lg).connect(out.gain); lfo.start();
  const buf = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = buf; n.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; const ng = c.createGain(); ng.gain.value = 0.25;
  n.connect(f).connect(ng).connect(out); n.start();
  ambient = { stop: () => { out.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1); setTimeout(() => { oscs.forEach((o) => o.stop()); lfo.stop(); n.stop(); out.disconnect(); }, 1200); } };
}

export const audioPrefs = () => ({ ...prefs });
export function setAudio(p: Partial<Prefs>) {
  prefs = { ...prefs, ...p };
  try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
  if (prefs.music) startAmbient(); else { ambient?.stop(); ambient = null; }
}
/** Browsers only allow audio after a user gesture — call from the first click. */
export function unlockAudio() { if (prefs.music) startAmbient(); }
