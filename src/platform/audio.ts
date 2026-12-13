/**
 * Ambient Audio: the theme (public/audio/theme.mp3, just under four minutes),
 * looping without a seam. Combat and sonar cues are synthesised separately (platform/sfx.ts).
 *
 *  - Browsers only allow audio after a user gesture, so nothing plays until `unlockAudio()` is called from the
 *    player's first tap (the loading screen asks for it). The file is downloaded before that, while the game loads
 *    (`preloadMusic()`), so the tap starts it at once. A tap that comes before the download has finished streams the
 *    file straight from the server instead, which starts within a second or so.
 *  - Ducking: a battle, a Sonar Perimeter Alert or another high-intensity moment ducks the theme to a low bed over
 *    half a second, so combat and sonar cues cut through; it ramps back up as calm returns (`setDuck`).
 *    The theme pauses in place only while the tab is hidden, and resumes from that spot.
 *  - Seamless loop: two players take turns. As one nears its end the other starts from the top, and the last
 *    THEME_XFADE seconds cross-fade (equal power) into the first, so there is never a gap, a click or a restart.
 *    The file streams from memory as compressed audio (a few MB), not as a decoded buffer (which would be ~80 MB).
 *  - The downloaded file is handed to the players as a blob, so it plays offline from the service worker's cache
 *    (tools/theme-loop.py builds it; vite.config.ts lists it in precache.json).
 */
const SRC = `${import.meta.env.BASE_URL}audio/theme.mp3`;
/** Seconds of the file's end that overlap its start when it loops (tools/theme-loop.py uses the same figure). */
export const THEME_XFADE = 6;
const PREF_KEY = 'abysmal-dominion.music';
const VOLUME = 0.6, FADE = 0.8;
/** Ducked level (share of full volume) and how fast the duck moves, in seconds. */
const DUCK_LEVEL = 0.18, DUCK_FADE = 0.5;
/** Why the theme is ducked right now (battle, sonar alert, ...): ducked while any reason holds. */
const ducks = new Set<string>();

let on = true;
try { on = localStorage.getItem(PREF_KEY) !== '0'; } catch { /* private mode */ }

interface Deck { el: HTMLAudioElement; gain: GainNode; live: boolean }
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let decks: Deck[] = [];
let cur = 0;
let state: 'idle' | 'playing' = 'idle';
/** The theme, downloaded ahead of the first tap: a blob URL once it has arrived. */
let blobUrl: string | null = null;
let fetching: Promise<string | null> | null = null;
let fetchAbort: AbortController | null = null;
let inBattle = false;
let pauseTimer: ReturnType<typeof setTimeout> | undefined;

const wanted = () => on && (typeof document === 'undefined' || !document.hidden);
/** The player's music volume (0–1, Settings), on top of the mix level. */
let userVol = 1;
try { const v = Number(localStorage.getItem('abysmal-dominion.musicvol')); if (Number.isFinite(v) && localStorage.getItem('abysmal-dominion.musicvol') != null) userVol = Math.max(0, Math.min(1, v)); } catch { /* private mode */ }
export const musicVolume = () => userVol;
export function setMusicVolume(v: number) { userVol = Math.max(0, Math.min(1, v)); try { localStorage.setItem('abysmal-dominion.musicvol', String(userVol)); } catch { /* ignore */ } apply(); }
const level = () => (inBattle || ducks.size ? VOLUME * DUCK_LEVEL : VOLUME) * userVol;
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
    // From silence it fades in; between full and ducked it moves in half a second.
    const from = master.gain.value, to = level();
    master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(from, t); master.gain.linearRampToValueAtTime(to, t + (from < 0.01 ? FADE : DUCK_FADE));
  } else {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + FADE);
    // Pause the decks and the audio clock together, so the track (and any cross-fade under way) resumes exactly where it stopped.
    pauseTimer = setTimeout(() => { if (wanted()) return; for (const d of decks) d.el.pause(); void ctx?.suspend(); }, FADE * 1000 + 60);
  }
}

/**
 * Start downloading the theme now, ahead of the first tap (no gesture is needed to download). Safe to call again.
 * Resolves when the theme is ready to play at once (or could not be had).
 */
export function preloadMusic(): Promise<unknown> {
  if (blobUrl) return Promise.resolve(blobUrl);
  if (fetching) return fetching;
  if (!on || typeof fetch === 'undefined' || typeof URL.createObjectURL !== 'function') return Promise.resolve(null);
  fetchAbort = typeof AbortController === 'function' ? new AbortController() : null;
  return fetching = fetch(SRC, { signal: fetchAbort?.signal }).then((r) => { if (!r.ok) throw new Error('theme unavailable'); return r.blob(); }).then((blob) => {
    blobUrl = URL.createObjectURL(blob);
    // A tap already started the theme streaming: the deck that is waiting its turn takes the downloaded copy.
    for (const d of decks) if (!d.live && d.el.src !== blobUrl) d.el.src = blobUrl;
    return blobUrl;
  }).catch(() => { fetching = null; return null; }); // offline before the first cache: a later call tries again
}

/** Call from a user gesture (the first tap): starts the loop at once. Safe to call on every tap. */
export function unlockAudio() {
  if (!on || typeof window === 'undefined' || !('AudioContext' in window)) return;
  if (state === 'playing') { if (wanted() && (ctx?.state === 'suspended' || decks.some((d) => d.live && d.el.paused))) apply(); return; }
  state = 'playing';
  ctx ??= new AudioContext();
  void ctx.resume();
  const c = ctx;
  // Not downloaded yet: the players stream the file, and the download stops so the two do not split a slow connection.
  if (!blobUrl) { fetchAbort?.abort(); fetchAbort = null; }
  // Both players are created and started inside the gesture, which is what lets them play later without another tap.
  // With the download done they play the blob; until then they stream the file from the server.
  master = c.createGain(); master.gain.value = 0; master.connect(c.destination);
  decks = [0, 1].map((i) => {
    const el = new Audio();
    // The second player waits its turn (about four minutes): it loads nothing until then, so a streaming start is not
    // two downloads of the same file splitting the connection. By then the file is in the browser's cache.
    el.preload = i === 0 ? 'auto' : 'none'; el.loop = false; el.src = blobUrl ?? SRC;
    const gain = c.createGain(); gain.gain.value = 0;
    c.createMediaElementSource(el).connect(gain).connect(master!);
    const d: Deck = { el, gain, live: false };
    el.addEventListener('timeupdate', () => onTime(i));
    el.addEventListener('ended', () => { d.live = false; if (i === cur) { cur = 1 - i; startDeck(cur, 0); } }); // safety net: never fall silent
    // Could not load at all (offline before the first cache): start over on the next tap.
    el.addEventListener('error', () => { if (i === cur && el.currentTime === 0 && state === 'playing') { state = 'idle'; for (const x of decks) x.el.pause(); decks = []; } });
    return d;
  });
  cur = 0;
  startDeck(0, 0);
  apply();
}

/** The battle scene opened (true) or closed (false): the theme ducks under the fight and comes back after it. */
export function setBattleAudio(active: boolean) { if (inBattle === active) return; inBattle = active; apply(); }
/** Duck the theme for a reason (a sonar alert, an encounter), or release that reason. Cheap to call every frame. */
export function setDuck(reason: string, on: boolean) {
  if (on === ducks.has(reason)) return;
  if (on) ducks.add(reason); else ducks.delete(reason);
  apply();
}
export const isDucked = () => inBattle || ducks.size > 0;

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
