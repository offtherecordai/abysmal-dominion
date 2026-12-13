/**
 * The 5v5 battleground: an abyssal trench floor painted once per battle (and on resize) onto the back canvas.
 * Volumetric light from far above, a far ridge line, the wreck of a sunken submarine, dark volcanic rock formations,
 * bioluminescent coral clusters and silt haze, laid out in a 3/4 view so the fighters stand on a floor that recedes.
 * Seeded per stage, so each fight has its own trench; strictly cool colours.
 */
import { dprCap } from '../utils/gfx';
function mulberry(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Where the floor begins (fraction of the height): fighters stand below this line. */
export const HORIZON = 0.24;

export function paintTrench(cv: HTMLCanvasElement, w: number, h: number, hue: number, seed = 7) {
  const dpr = Math.min(dprCap(), window.devicePixelRatio || 1);
  cv.width = Math.max(2, Math.round(w * dpr)); cv.height = Math.max(2, Math.round(h * dpr));
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rnd = mulberry(seed * 2654435761), R = (a: number, b: number) => a + rnd() * (b - a);
  const tint = ((((hue - 200) % 360) + 540) % 360) - 180; // lean a little toward the mode's hue
  const H = 210 + tint * 0.15;
  const hsl = (hh: number, s: number, l: number, a = 1) => `hsla(${hh},${s}%,${l}%,${a})`;
  const hz = h * HORIZON;

  // Water column: lighter far above, near black at the floor's edge, a deep navy floor.
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, hsl(H, 60, 16)); sky.addColorStop(HORIZON, hsl(H + 6, 55, 8)); sky.addColorStop(0.55, hsl(H + 4, 50, 7)); sky.addColorStop(1, hsl(H + 10, 55, 4));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

  // Volumetric light rays from the surface.
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x = R(-0.1, 1.1) * w, top = R(0.04, 0.1) * w, lean = R(-0.25, 0.25) * w, len = R(0.55, 0.95) * h;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, hsl(190, 80, 70, R(0.05, 0.1))); g.addColorStop(1, hsl(190, 80, 60, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + top, 0); ctx.lineTo(x + top * 2.4 + lean, len); ctx.lineTo(x - top * 1.2 + lean, len); ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // Far ridge line along the horizon.
  const ridge = (base: number, amp: number, step: number, fill: string) => {
    ctx.beginPath(); ctx.moveTo(0, h);
    ctx.lineTo(0, base);
    for (let x = 0; x <= w + step; x += step * R(0.6, 1.3)) ctx.lineTo(x, base - R(0, amp) - (rnd() < 0.2 ? amp * 0.9 : 0));
    ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };
  ridge(hz + 4, h * 0.07, w * 0.06, hsl(H + 8, 45, 9));
  ridge(hz + h * 0.04, h * 0.04, w * 0.05, hsl(H + 8, 40, 7));

  // The floor: a receding plane with faint sediment bands.
  const floor = ctx.createLinearGradient(0, hz, 0, h);
  floor.addColorStop(0, hsl(H + 4, 42, 9)); floor.addColorStop(1, hsl(H + 10, 50, 5));
  ctx.fillStyle = floor; ctx.fillRect(0, hz + h * 0.05, w, h);
  for (let i = 0; i < 9; i++) {
    const y = hz + h * 0.06 + Math.pow(i / 9, 1.6) * (h - hz);
    ctx.fillStyle = hsl(H, 40, 14, 0.05 + (i % 2) * 0.03); ctx.fillRect(0, y, w, 1 + i * 0.35);
  }

  // A sunken submarine wreck, far off and tilted into the silt.
  const wx = R(0.15, 0.7) * w, wy = hz + h * R(0.06, 0.09), ws = Math.min(w, h) * R(0.28, 0.36), tilt = R(-0.16, 0.12);
  ctx.save(); ctx.translate(wx, wy); ctx.rotate(tilt);
  ctx.fillStyle = hsl(H + 10, 25, 11); ctx.strokeStyle = hsl(190, 40, 22, 0.5); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(0, 0, ws * 0.5, ws * 0.09, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillRect(-ws * 0.08, -ws * 0.17, ws * 0.16, ws * 0.1);
  ctx.beginPath(); ctx.moveTo(ws * 0.46, 0); ctx.lineTo(ws * 0.58, -ws * 0.07); ctx.lineTo(ws * 0.58, ws * 0.07); ctx.closePath(); ctx.fill();
  for (let k = 0; k < 6; k++) { ctx.fillStyle = hsl(185, 70, 55, rnd() < 0.3 ? 0.55 : 0.12); ctx.beginPath(); ctx.arc(-ws * 0.32 + k * ws * 0.11, -ws * 0.01, ws * 0.012, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();

  // Glow helper for coral and vents.
  const glow = (x: number, y: number, r: number, hh: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hsl(hh, 90, 65, a)); g.addColorStop(1, hsl(hh, 90, 50, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  };
  // Bioluminescent coral clusters scattered on the floor (bigger nearer the bottom).
  const coral = (x: number, y: number, s: number, hh: number) => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; glow(x, y - s * 0.4, s * 1.6, hh, 0.22); ctx.restore();
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + R(-0.9, 0.9), len = s * R(0.6, 1.2);
      ctx.strokeStyle = hsl(hh, 70, R(40, 60), 0.9); ctx.lineWidth = Math.max(1, s * 0.12); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.3, y + Math.sin(a) * len * 0.6, x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
      ctx.fillStyle = hsl(hh, 90, 78, 0.9); ctx.beginPath(); ctx.arc(x + Math.cos(a) * len, y + Math.sin(a) * len, Math.max(1, s * 0.08), 0, Math.PI * 2); ctx.fill();
    }
  };
  for (let i = 0; i < 11; i++) {
    const t = rnd(), y = hz + h * 0.08 + Math.pow(t, 0.8) * (h - hz) * 0.9, s = Math.min(w, h) * (0.012 + t * 0.03);
    const x = rnd() < 0.5 ? R(0, 0.18) * w : R(0.82, 1) * w; // keep the middle clear for the fight
    coral(x, y, s, rnd() < 0.55 ? 172 : rnd() < 0.5 ? 265 : 195);
  }

  // Dark volcanic rock formations: far boulders, and big foreground crags at the bottom corners.
  const rock = (x: number, y: number, s: number, l: number) => {
    ctx.beginPath(); ctx.moveTo(x - s, y);
    const n = 6;
    for (let k = 0; k <= n; k++) { const f = k / n; ctx.lineTo(x - s + f * s * 2 + R(-0.1, 0.1) * s, y - Math.sin(f * Math.PI) * s * R(0.6, 1.1)); }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, y - s, 0, y);
    g.addColorStop(0, hsl(H + 12, 18, l + 5)); g.addColorStop(1, hsl(H + 12, 25, l));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = hsl(190, 50, 40, 0.18); ctx.lineWidth = 1; ctx.stroke();
  };
  for (let i = 0; i < 5; i++) rock(R(0, 1) * w, hz + h * R(0.06, 0.12), Math.min(w, h) * R(0.03, 0.06), 8);
  rock(-w * 0.02, h * 1.01, Math.min(w, h) * 0.24, 4);
  rock(w * 1.02, h * 1.01, Math.min(w, h) * 0.2, 4);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  glow(w * R(0.02, 0.1), h * 0.94, Math.min(w, h) * 0.08, 265, 0.18);
  glow(w * R(0.9, 0.98), h * 0.95, Math.min(w, h) * 0.07, 172, 0.18);
  ctx.restore();

  // Silt haze over the floor's far edge, and a vignette that keeps the eye on the fighters.
  const haze = ctx.createLinearGradient(0, hz - h * 0.05, 0, hz + h * 0.2);
  haze.addColorStop(0, hsl(195, 50, 30, 0)); haze.addColorStop(0.5, hsl(195, 50, 30, 0.12)); haze.addColorStop(1, hsl(195, 50, 30, 0));
  ctx.fillStyle = haze; ctx.fillRect(0, hz - h * 0.05, w, h * 0.25);
  const vig = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.3, w / 2, h * 0.55, Math.max(w, h) * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(1,4,12,0.65)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
  // Fine grit.
  for (let i = 0; i < 260; i++) { ctx.fillStyle = hsl(195, 30, R(20, 45), R(0.05, 0.16)); ctx.fillRect(R(0, w), R(hz, h), 1, 1); }
}
