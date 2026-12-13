/**
 * Accessibility settings, kept on this device: text size (the whole interface scales), reduced motion (animations and
 * transitions off; the mini-games keep only what play needs), and high contrast (brighter secondary text, stronger
 * outlines). Applied to <html> at start-up and whenever changed.
 */
export type TextSize = 'normal' | 'large' | 'larger';
const KEY = 'abysmal-dominion.a11y';
interface Prefs { text: TextSize; motion: boolean; contrast: boolean }
let prefs: Prefs = { text: 'normal', motion: false, contrast: false };
try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && typeof v === 'object') prefs = { text: ['normal', 'large', 'larger'].includes(v.text) ? v.text : 'normal', motion: !!v.motion, contrast: !!v.contrast }; } catch { /* private mode */ }
if (typeof window !== 'undefined' && !localStorage.getItem(KEY) && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) prefs.motion = true;
export const a11y = (): Readonly<Prefs> => prefs;
export function setA11y(p: Partial<Prefs>) { prefs = { ...prefs, ...p }; try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignore */ } applyA11y(); }
export function applyA11y() {
  if (typeof document === 'undefined') return;
  const h = document.documentElement;
  h.style.setProperty('--ui-zoom', prefs.text === 'larger' ? '1.25' : prefs.text === 'large' ? '1.12' : '1');
  h.classList.toggle('a11y-zoom', prefs.text !== 'normal');
  h.classList.toggle('reduce-motion', prefs.motion);
  h.classList.toggle('hi-contrast', prefs.contrast);
}
applyA11y();
