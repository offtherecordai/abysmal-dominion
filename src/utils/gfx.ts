/**
 * Graphics / Performance: Balanced caps canvases at 1.5× device pixels and the 3D Dome at medium quality, so older
 * Android phones stay cool and smooth; High allows 2× and full quality. Battery Saver caps canvases at 1× and holds
 * decorative animation (the animated dome skins) still. Kept per device in localStorage.
 */
export type GfxMode = 'balanced' | 'high' | 'saver';
const KEY = 'ad.gfx', DOME_Q = 'ad.city3d.q';
function auto(): GfxMode {
  if (typeof navigator === 'undefined' || typeof screen === 'undefined') return 'high';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4, cores = navigator.hardwareConcurrency ?? 4;
  return Math.min(screen.width, screen.height) < 500 && (mem <= 4 || cores <= 6) ? 'balanced' : 'high';
}
export function gfxMode(): GfxMode {
  try { const v = localStorage.getItem(KEY); if (v === 'balanced' || v === 'high' || v === 'saver') return v; } catch { /* no storage */ }
  return auto();
}
/** The device-pixel cap for 2D canvases. */
export const dprCap = () => { const m = gfxMode(); return m === 'high' ? 2 : m === 'saver' ? 1 : 1.5; };
/** Battery Saver: decorative loops freeze to a still frame. */
export const batterySaver = () => gfxMode() === 'saver';
export function setGfx(m: GfxMode) {
  try { localStorage.setItem(KEY, m); localStorage.setItem(DOME_Q, m === 'high' ? '2' : '1'); } catch { /* no storage */ }
}
