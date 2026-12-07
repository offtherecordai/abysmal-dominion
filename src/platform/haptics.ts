/**
 * Haptic Vibration: short buzzes for a sonar lock, a fight opening and similar beats. Uses navigator.vibrate where
 * the browser has it (most Android browsers); elsewhere (iOS Safari, desktops) every call is a quiet no-op, never an
 * error. One Settings toggle, kept in localStorage.
 */
const PREF_KEY = 'abysmal-dominion.haptics';
let on = true;
try { on = localStorage.getItem(PREF_KEY) !== '0'; } catch { /* private mode */ }

export const hapticsOn = () => on;
export function setHaptics(v: boolean) { on = v; try { localStorage.setItem(PREF_KEY, v ? '1' : '0'); } catch { /* ignore */ } }
/** Can this device vibrate at all? */
export const hapticsSupported = () => typeof navigator !== 'undefined' && typeof (navigator as Navigator & { vibrate?: unknown }).vibrate === 'function';

export const HAPTIC = { sonar: [90, 70, 90, 70, 160], battle: [40, 30, 60], tap: [15] } as const;
/** Buzz a pattern (milliseconds on, off, on...). Silent when off or unsupported; never throws. */
export function vibrate(pattern: readonly number[]) {
  if (!on || !hapticsSupported()) return;
  // Browsers refuse (and log) a buzz before the first tap: skip it until the page has been touched.
  if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === false) return;
  try { navigator.vibrate([...pattern]); } catch { /* blocked (no user gesture yet, or a policy): ignore */ }
}
