/**
 * Thermal breach: an attacked dome's unstable core venting superheated violet and electric-cyan plasma, with
 * heat shimmer in the water, cyan/indigo arcs across cracked hull plates, and rising bubbles and ash.
 * Strictly cool colours: there is no fire or smoke anywhere. Intensity 1-3 scales every layer:
 *  3 = actively sieged / breached (violent venting), 2 = venting, 1 = repairing (faint sparks and steam).
 * Shared by the Trench Map domes and the DOME SIEGE battle scene; sized by its container (fills it).
 */
import type { SiegeLevel } from '../core/siege';

const h = (i: number, salt: number) => { let x = Math.imul(i + 1, 2654435761) ^ (salt * 40503); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x >>> 0) % 1000) / 1000; };

export function thermalBreach(level: SiegeLevel, cls = ''): string {
  if (!level) return '';
  const plumes = level === 3 ? 4 : level === 2 ? 3 : 1;
  const bubbles = level === 3 ? 14 : level === 2 ? 9 : 5;
  const ash = level === 3 ? 10 : level === 2 ? 6 : 3;
  const arcs = level === 3 ? 3 : level === 2 ? 2 : 1;
  const plume = Array.from({ length: plumes }, (_, i) => `<i class="tb-plume" style="--x:${(28 + h(i, 1) * 44).toFixed(0)}%;--w:${(16 + h(i, 2) * 14).toFixed(0)}%;--d:${(1.6 + h(i, 3) * 1.4).toFixed(2)}s;--dl:-${(h(i, 4) * 2).toFixed(2)}s;--c:${i % 2 ? 'var(--tb-cyan)' : 'var(--tb-violet)'}"></i>`).join('');
  const bub = Array.from({ length: bubbles }, (_, i) => `<b class="tb-bub" style="--x:${(18 + h(i, 5) * 64).toFixed(0)}%;--s:${(3 + h(i, 6) * 6).toFixed(1)}px;--d:${(2.2 + h(i, 7) * 2.6).toFixed(2)}s;--dl:-${(h(i, 8) * 4).toFixed(2)}s;--dx:${((h(i, 9) - 0.5) * 30).toFixed(0)}px"></b>`).join('');
  const ashes = Array.from({ length: ash }, (_, i) => `<b class="tb-ash" style="--x:${(22 + h(i, 10) * 56).toFixed(0)}%;--d:${(3 + h(i, 11) * 3).toFixed(2)}s;--dl:-${(h(i, 12) * 5).toFixed(2)}s;--dx:${((h(i, 13) - 0.5) * 50).toFixed(0)}px"></b>`).join('');
  // Jagged arcs between crack ends, and the glowing cracks themselves (viewBox = the dome's box).
  const arc = (i: number) => {
    const x0 = 22 + h(i, 14) * 20, x1 = 58 + h(i, 15) * 22, y = 52 + h(i, 16) * 22;
    const pts = Array.from({ length: 7 }, (_, k) => `${(x0 + ((x1 - x0) * k) / 6).toFixed(1)},${(y + (k % 2 ? -1 : 1) * (2 + h(i * 7 + k, 17) * 6)).toFixed(1)}`).join(' ');
    return `<polyline class="tb-arc" style="--dl:-${(h(i, 18) * 1.2).toFixed(2)}s;--ac:${i % 2 ? '#818cf8' : '#67e8f9'}" points="${pts}"/>`;
  };
  const cracks = '<path class="tb-crack" d="M34 50L40 58L37 66L44 74"/><path class="tb-crack" d="M62 46L58 56L65 63L61 72"/><path class="tb-crack" d="M48 40L50 49L46 55"/>';
  return `<span class="tb tb-l${level} ${cls}" aria-hidden="true">
    <i class="tb-glow"></i><i class="tb-shimmer"></i>${plume}
    <svg class="tb-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${cracks}${Array.from({ length: arcs }, (_, i) => arc(i)).join('')}</svg>
    <i class="tb-core"></i>${bub}${ashes}</span>`;
}

/** Small thermal-plume icon (three plasma tongues), used in the DOME SIEGE badge. */
export const plumeIcon = '<svg class="tb-ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18C6 18 4.5 15 6 12C6.5 14 8 14.5 8 14.5C7 11 9 8 10.5 2C11 6 15 9 14.5 13C14.3 16 12.5 18 10 18Z" fill="#a78bfa"/><path d="M10 18C7.6 18 6.8 16 7.6 13.8C8.4 15 9.4 15.2 9.4 15.2C9 12.6 10.2 10.4 11 7.6C11.6 10.4 13.6 12.4 13.2 14.8C12.9 16.8 11.6 18 10 18Z" fill="#22d3ee"/><path d="M10 18C8.8 18 8.3 16.9 8.8 15.8C9.4 16.4 10 16.2 10 16.2C9.9 14.8 10.5 13.7 11.1 12.8C11.4 14.3 12.3 15.3 11.9 16.5C11.6 17.4 10.9 18 10 18Z" fill="#e0f7ff"/></svg>';
