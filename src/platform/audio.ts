/**
 * Music. The game has one piece of audio: the ambient theme (public/audio/theme.mp3, just under four minutes),
 * looping without a seam everywhere outside battle. There are no sound effects.
 *
 *  - Browsers only allow audio after a user gesture, so nothing loads or plays until `unlockAudio()` is called from
 *    the player's first tap.
 *  - Entering a battle fades the theme out and pauses it where it is; leaving the battle resumes it from that spot.
 *    It pauses the same way while the tab is hidden.
 *  - Seamless loop: two players take turns. As one nears its end the other starts from the top, and the last
 *    THEME_XFADE seconds cross-fade (equal power) into the first, so there is never a gap, a click or a restart.
 *    The file streams from memory as compressed audio (a few MB), not as a decoded buffer (which would be ~80 MB).
 *  - The file is fetched once and handed to the players as a blob, so it plays offline from the service worker's
 *    cache (tools/theme-loop.py builds it; vite.config.ts lists it in precache.json).
 */
const SRC = `${import.meta.env.BASE_URL}audio/theme.mp3`;
/** Seconds of the file's end that overlap its start when it loops (tools/theme-loop.py uses the same figure). */
export const THEME_XFADE = 6;
const PREF_KEY = 'abysmal-dominion.music';
const VOLUME = 0.6, FADE = 0.8;

let on = true;
try { on = localStorage.getItem(PREF_KEY) !== '0'; } catch { /* private mode */ }

interface Deck { el: HTMLAudioElement; gain: GainNode; live: boolean }
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let decks: Deck[] = [];
let cur = 0;
let state: 'idle' | 'loading' | 'playing' = 'idle';
let inBattle = false;
let pauseTimer: ReturnType<typeof setTimeout> | undefined;

const wanted = () => on && !inBattle && (typeof document === 'undefined' || !document.hidden);
const curve = (from: number, to: number) => Float32Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * (Math.PI / 2); return from < to ? Math.sin(a) : Math.cos(a); });
/** Equal-power fade of one deck's gain over `sec` seconds. */
function fade(d: Deck, from: number, to: number, sec: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  d.gain.gain.cancelScheduledValues(t);
  if (sec <= 0.05) d.gain.gain.setValueAtTime(to, t); else d.gain.gain.setValueCurveAtTime(curve(from, to), t, sec);
}
function startDeck(i: number, fadeIn: number) {
  const d = decks[i];
  d.el.currentTime = 0; d.live = true;
  fade(d, 0, 1, fadeIn);
  void d.el.play().catch(() => undefined);
}
/** Called as the playing deck advances: hand over to the other deck across the last THEME_XFADE seconds. */
function onTime(i: number) {
  const d = decks[i];
  if (i !== cur || !Number.isFinite(d.el.duration)) return;
  const left = d.el.duration - d.el.currentTime;
  if (left > THEME_XFADE) return;
  cur = 1 - i;
  fade(d, 1, 0, Math.max(0, left));
  startDeck(cur, Math.max(0, left));
}

/** Fade to where the music should be: playing, or silent and paused in place. */
function apply() {
  if (!ctx || !master || state !== 'playing') return;
  clearTimeout(pauseTimer);
  if (wanted()) {
    void ctx.resume();
    for (const d of decks) if (d.live && d.el.paused) void d.el.play().catch(() => undefined);
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(VOLUME, t + FADE);
  } else {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + FADE);
    // Pause the decks and the audio clock together, so the track (and any cross-fade under way) resumes exactly where it stopped.
    pauseTimer = setTimeout(() => { if (wanted()) return; for (const d of decks) d.el.pause(); void ctx?.suspend(); }, FADE * 1000 + 60);
  }
}

/** Call from a user gesture (the first tap): loads the theme and starts the loop. Safe to call on every tap. */
export function unlockAudio() {
  if (!on || typeof window === 'undefined' || !('AudioContext' in window)) return;
  if (state === 'playing') { if (wanted() && (ctx?.state === 'suspended' || decks.some((d) => d.live && d.el.paused))) apply(); return; }
  if (state === 'loading') return;
  state = 'loading';
  ctx ??= new AudioContext();
  void ctx.resume();
  const c = ctx;
  // Both players are created inside the gesture, which is what lets them start later without another tap.
  const els = [new Audio(), new Audio()];
  for (const el of els) { el.preload = 'auto'; el.loop = false; }
  fetch(SRC).then((r) => { if (!r.ok) throw new Error('theme unavailable'); return r.blob(); }).then((blob) => {
    const url = URL.createObjectURL(blob);
    master = c.createGain(); master.gain.value = 0; master.connect(c.destination);
    decks = els.map((el, i) => {
      el.src = url;
      const gain = c.createGain(); gain.gain.value = 0;
      c.createMediaElementSource(el).connect(gain).connect(master!);
      const d: Deck = { el, gain, live: false };
      el.addEventListener('timeupdate', () => onTime(i));
      el.addEventListener('ended', () => { d.live = false; if (i === cur) { cur = 1 - i; startDeck(cur, 0); } }); // safety net: never fall silent
      return d;
    });
    cur = 0; state = 'playing';
    startDeck(0, 0);
    apply();
  }).catch(() => { state = 'idle'; }); // offline before the first cache: the next tap tries again
}

/** The battle scene opened (true) or closed (false). */
export function setBattleAudio(active: boolean) { inBattle = active; apply(); }

export const musicOn = () => on;
/** The Settings toggle. Turning it on counts as the gesture that unlocks audio. */
export function setMusic(v: boolean) {
  on = v;
  try { localStorage.setItem(PREF_KEY, v ? '1' : '0'); } catch { /* ignore */ }
  if (v) unlockAudio();
  apply();
}
/** Playtest and tests: what the player is doing right now. */
export const musicDebug = () => ({ state, on, inBattle, ctx: ctx?.state, master: master?.gain.value, cur, decks: decks.map((d) => ({ t: d.el.currentTime, paused: d.el.paused, live: d.live, gain: d.gain.gain.value, dur: d.el.duration })), seek: (t: number) => { decks[cur].el.currentTime = t; }, battle: setBattleAudio });

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', apply);
  // The first tap or key press anywhere (not only on a button) unlocks audio.
  for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
}
