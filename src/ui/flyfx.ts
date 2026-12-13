/**
 * Reward juice that lives outside the re-rendered app (so a render never cuts it short): a burst of icons arcing
 * from where you tapped into the top bar, a "+4,200" pop, a chime, and a little bump on the counter that caught them.
 * Transform and opacity only (Web Animations), so it stays on the compositor.
 */
import { fmtNum } from '../core/format';
import { playClaim } from '../platform/sfx';

let layer: HTMLDivElement | null = null;
function fxLayer(): HTMLDivElement {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div'); layer.className = 'fly-layer'; layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  return layer;
}
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Icons burst from `from` and fly into `to` (a top-bar counter); `text` pops where they started. */
export function flyBurst(o: { from: DOMRect | { x: number; y: number; width: number; height: number }; to: Element | null; icon: string; n?: number; text?: string; sound?: boolean }) {
  if (typeof document === 'undefined') return;
  const L = fxLayer(), sx = o.from.x + o.from.width / 2, sy = o.from.y + o.from.height / 2;
  if (o.sound !== false) playClaim();
  if (o.text) {
    const t = document.createElement('b'); t.className = 'fly-pop'; t.textContent = o.text;
    t.style.left = `${sx}px`; t.style.top = `${sy}px`; L.appendChild(t);
    t.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: 'translate(-50%,-120%) scale(1.25)', opacity: 1, offset: 0.22 }, { transform: 'translate(-50%,-190%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-260%) scale(.95)', opacity: 0 }],
      { duration: reduced() ? 600 : 1300, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => t.remove();
  }
  const tr = o.to?.getBoundingClientRect(), tx = tr ? tr.x + tr.width / 2 : sx, ty = tr ? tr.y + tr.height / 2 : sy - 200;
  const n = reduced() ? 2 : Math.max(1, Math.min(12, o.n ?? 8));
  let landed = 0;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('span'); p.className = 'fly-ico'; p.innerHTML = o.icon;
    p.style.left = `${sx}px`; p.style.top = `${sy}px`; L.appendChild(p);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6, r = 34 + Math.random() * 30;
    const mx = Math.cos(a) * r, my = Math.sin(a) * r - 26, dx = tx - sx, dy = ty - sy;
    const anim = p.animate([
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
      { transform: `translate(calc(-50% + ${mx}px), calc(-50% + ${my}px)) scale(1.15)`, opacity: 1, offset: 0.3 },
      { transform: `translate(calc(-50% + ${mx * 0.6 + dx * 0.35}px), calc(-50% + ${Math.min(my, dy) - 40}px)) scale(1)`, opacity: 1, offset: 0.6 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.55)`, opacity: 0.9 },
    ], { duration: 820 + i * 45, delay: i * 30, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' });
    anim.onfinish = () => {
      p.remove();
      if (++landed === 1 && o.to) (o.to as HTMLElement).animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)', filter: 'brightness(1.6)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' });
    };
  }
}
/** The top-bar counter for a resource (or Crystals / Oxygen / Power), for a burst to fly into. */
export function barTarget(kind: string): Element | null {
  if (typeof document === 'undefined') return null;
  const sel = kind === 'crystals' ? '.cry-hr' : kind === 'o2' ? '.o2-hr' : kind === 'power' ? '.hp-power' : `.hr.r-${kind}`;
  return document.querySelector(sel) ?? document.querySelector('.hp-power');
}
export const plus = (n: number) => `+${fmtNum(Math.round(n))}`;
