/**
 * The Magma Core's plasma: three strands turning slowly inside the glass of the painted core in the city view.
 * It is drawn on a small canvas laid over the painting (see `corePlasmaHtml` in dome.ts). The phase comes from the
 * clock, so the motion carries on unbroken when the view is redrawn.
 */
import { dprCap } from '../utils/gfx';
const TURN_MS = 9000;          // one full turn of the plasma
const FRAME_MS = 1000 / 30;    // plenty for a slow turn, and easy on the battery
const STRANDS: [string, number][] = [['#7df9ff', 1], ['#a78bfa', 0.85], ['#38bdf8', 0.9]];

let started = false;
let last = 0;

function draw(c: HTMLCanvasElement, now: number) {
  const dpr = Math.min(dprCap(), window.devicePixelRatio || 1);
  const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
  if (w < 8 || h < 8) return;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d');
  if (!g) return;
  const turn = (now % TURN_MS) / TURN_MS * Math.PI * 2;
  const cx = w / 2, cy = h / 2, rx = w * 0.4, ry = h * 0.46;
  g.clearRect(0, 0, w, h);
  g.save();
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.clip();
  // A soft glow that breathes a little, so the painted (still) plasma underneath reads as light, not as a drawing.
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, ry);
  const breathe = 0.2 + 0.06 * Math.sin(now / 1700);
  glow.addColorStop(0, `rgba(190, 240, 255, ${breathe + 0.12})`); glow.addColorStop(0.5, `rgba(80, 190, 255, ${breathe})`); glow.addColorStop(1, 'rgba(60, 80, 220, 0)');
  g.fillStyle = glow; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'butt';
  const steps = 28;
  STRANDS.forEach(([color, strength], k) => {
    const phase = turn + (k * Math.PI * 2) / STRANDS.length;
    // Each strand is drawn in short pieces so the half that is turning away can be thinner and dimmer.
    for (let i = 0; i < steps; i++) {
      const pt = (j: number) => {
        const v = j / steps, y = cy - ry + v * ry * 2;
        const wide = Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2));          // the glass is widest in the middle
        const a = phase + v * Math.PI * 2.4;
        return { x: cx + Math.sin(a) * rx * 0.62 * wide, y, front: Math.cos(a) };
      };
      const p = pt(i), q = pt(i + 1), front = (p.front + q.front) / 2;
      g.globalAlpha = strength * (0.2 + 0.5 * (front + 1) / 2);
      g.strokeStyle = color;
      g.lineWidth = Math.max(1, w * (0.022 + 0.03 * (front + 1) / 2));
      g.shadowColor = color; g.shadowBlur = w * 0.09;
      g.beginPath(); g.moveTo(p.x, p.y - 0.5); g.lineTo(q.x, q.y + 0.5); g.stroke();
    }
  });
  g.restore();
}

/** Start the loop once; it draws only while a core canvas is on screen. */
export function startCoreFx() {
  if (started || typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return;
  started = true;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const loop = (t: number) => {
    requestAnimationFrame(loop);
    if (document.hidden || t - last < FRAME_MS) return;
    last = t;
    const c = document.querySelector<HTMLCanvasElement>('canvas.core-plasma');
    if (c) draw(c, still ? 0 : Date.now());
  };
  requestAnimationFrame(loop);
}
