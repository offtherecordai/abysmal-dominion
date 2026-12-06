/**
 * Illustrated backdrops for the Depth Strata road: one layered deep-sea scene per stratum, drawn as SVG in the road's
 * 100 × 100 box and seeded by chapter so no two chapters look alike. Slow ambient motion (swaying kelp, rising
 * bubbles, drifting plankton and jellies, falling marine snow) is CSS, and stops under prefers-reduced-motion.
 *
 *   I   Kelp Shelf     towering bioluminescent kelp, pale cyan light shafts, rocky shelves, drifting plankton
 *   II  Vent Fields    jagged basalt ridges, glowing purple/teal vents with bubble plumes, sunken hull debris
 *   III Midnight Drop  near-black water, drifting bioluminescent jellies, sparse sparks of light
 *   IV  Abyssal Plain  sediment dunes, falling marine snow, a leviathan skeleton, glowing tube-worm beds
 *   V   Hadal Trench   sheer canyon walls, pressure fractures glowing violet, a crushing haze
 *
 * Strictly cool colours: cyan, teal, blue and violet on deep navy.
 */
function rng(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const f1 = (n: number) => Math.round(n * 10) / 10;

const PALETTE = [
  { top: '#0f5674', mid: '#0a2f4d', bottom: '#061629', glow: '#5eead4' },
  { top: '#122a46', mid: '#0b1a33', bottom: '#060b1c', glow: '#a78bfa' },
  { top: '#0a1230', mid: '#060a1f', bottom: '#030513', glow: '#c4b5fd' },
  { top: '#132a3e', mid: '#0b1b2c', bottom: '#060e19', glow: '#7dd3fc' },
  { top: '#0c1630', mid: '#070c20', bottom: '#030510', glow: '#8b5cf6' },
];

function water(i: number): string {
  const p = PALETTE[i];
  return `<linearGradient id="bw${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.top}"/><stop offset=".55" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.bottom}"/></linearGradient>
    <radialGradient id="bg${i}"><stop offset="0" stop-color="${p.glow}" stop-opacity=".75"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>
    <linearGradient id="bs${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bff6ff" stop-opacity=".22"/><stop offset="1" stop-color="#bff6ff" stop-opacity="0"/></linearGradient>`;
}
/** Drifting specks (plankton, marine snow, sparks). */
function specks(r: () => number, n: number, color: string, cls: string, rmax = 0.45): string {
  return Array.from({ length: n }, () => `<circle class="${cls}" cx="${f1(r() * 100)}" cy="${f1(r() * 100)}" r="${f1(0.15 + r() * rmax)}" fill="${color}" style="--d:${f1(6 + r() * 10)}s;--o:${f1(-r() * 10)}s"/>`).join('');
}
const shafts = (r: () => number, i: number, n: number) => Array.from({ length: n }, () => {
  const x = r() * 100, w = 6 + r() * 10, lean = -8 + r() * 16;
  return `<polygon class="bm-shaft" points="${f1(x)},-2 ${f1(x + w)},-2 ${f1(x + w + lean + 8)},74 ${f1(x + lean - 6)},74" fill="url(#bs${i})" style="--d:${f1(7 + r() * 6)}s"/>`;
}).join('');
/** A rocky silhouette along the bottom (or as a ledge at `y`). */
function ridge(r: () => number, y: number, amp: number, color: string, jag = false): string {
  let d = `M-2 102 L-2 ${f1(y)}`;
  for (let x = 0; x <= 104; x += jag ? 4 + r() * 4 : 6 + r() * 6) d += ` L${f1(x)} ${f1(y - r() * amp + (jag && r() < 0.3 ? -amp * 0.8 : 0))}`;
  return `<path d="${d} L104 102 Z" fill="${color}"/>`;
}

function kelpShelf(r: () => number): string {
  const i = 0;
  const kelp = (x: number, h: number, hue: string) => {
    let d = `M${f1(x)} 104`, leaves = '';
    for (let k = 1; k <= 8; k++) {
      const y = 104 - (h / 8) * k, sx = x + Math.sin(k * 0.9 + x) * 2.4;
      d += ` Q${f1(sx + 2)} ${f1(y + h / 16)} ${f1(sx)} ${f1(y)}`;
      const dir = k % 2 ? 1 : -1;
      leaves += `<path d="M${f1(sx)} ${f1(y)} q${dir * 4} -1.5 ${dir * 5.5} -4.5 q${-dir * 3} 1 ${-dir * 5.5} 4.5Z" fill="${hue}" opacity=".85"/>`;
      if (k % 3 === 0) leaves += `<circle cx="${f1(sx + dir * 2)}" cy="${f1(y - 1)}" r=".55" fill="#5eead4" class="bm-glint" style="--d:${f1(2 + r() * 3)}s"/>`;
    }
    return `<g class="bm-sway" style="--d:${f1(5 + r() * 4)}s;transform-origin:${f1(x)}px 104px"><path d="${d}" stroke="${hue}" stroke-width="1.1" fill="none"/>${leaves}</g>`;
  };
  return `${shafts(r, i, 4)}
    <g opacity=".45">${kelp(8 + r() * 6, 78, '#0e5a52')}${kelp(88 + r() * 6, 84, '#0e5a52')}${kelp(48 + r() * 8, 46, '#0b4a48')}</g>
    ${ridge(r, 86, 6, '#08263a')}
    <g>${kelp(3, 64, '#13806f')}${kelp(14 + r() * 4, 46, '#0f6e60')}${kelp(93, 70, '#13806f')}${kelp(82 + r() * 4, 40, '#0f6e60')}</g>
    ${ridge(r, 95, 4, '#05192a')}
    ${specks(r, 34, '#a7f3d0', 'bm-drift')}`;
}

function ventFields(r: () => number): string {
  const vent = (x: number, base: number, h: number, glow: string) => {
    const bubbles = Array.from({ length: 6 }, (_, k) => `<circle class="bm-rise" cx="${f1(x + (r() - 0.5) * 2)}" cy="${f1(base - h)}" r="${f1(0.4 + r() * 0.7)}" fill="none" stroke="#c4f1ff" stroke-width=".25" style="--d:${f1(3 + r() * 3)}s;--o:${f1(-k * 0.7)}s;--h:${f1(30 + r() * 30)}px"/>`).join('');
    return `<path d="M${f1(x - 3.4)} ${base} L${f1(x - 1.4)} ${f1(base - h)} L${f1(x + 1.4)} ${f1(base - h)} L${f1(x + 3.4)} ${base}Z" fill="#0b1426" stroke="#1d2d4a" stroke-width=".3"/>
      <ellipse class="bm-pulse" cx="${f1(x)}" cy="${f1(base - h)}" rx="4" ry="2.4" fill="${glow}" opacity=".55" style="--d:${f1(2 + r() * 2)}s"/>
      <ellipse cx="${f1(x)}" cy="${f1(base - h - 0.3)}" rx="1.3" ry=".6" fill="#e9d5ff"/>${bubbles}`;
  };
  const debris = `<g fill="#0d1b30" stroke="#22406a" stroke-width=".3" opacity=".9">
      <path d="M${f1(58 + r() * 8)} 93 l14 -5 l3 3 l-12 6 Z"/><path d="M${f1(18 + r() * 6)} 95 l9 -2 l1 2.5 l-8 2Z"/>
      <circle cx="${f1(66 + r() * 6)}" cy="90.4" r="1.2" fill="none"/></g>`;
  return `<rect x="0" y="40" width="100" height="62" fill="url(#bg1)" opacity=".18"/>
    ${ridge(r, 70, 16, '#16264a', true)}
    ${vent(18 + r() * 6, 86, 9, '#a855f7')}${vent(74 + r() * 8, 84, 12, '#2dd4bf')}
    ${ridge(r, 88, 7, '#0d1934', true)}
    ${vent(44 + r() * 10, 99, 7, '#8b5cf6')}${debris}
    ${specks(r, 18, '#c4b5fd', 'bm-drift', 0.3)}`;
}

function midnightDrop(r: () => number): string {
  const jelly = (x: number, y: number, s: number, color: string) => `<g class="bm-jelly" style="--d:${f1(9 + r() * 7)}s;--o:${f1(-r() * 8)}s">
      <path d="M${f1(x - 3 * s)} ${f1(y)} a${f1(3 * s)} ${f1(2.6 * s)} 0 0 1 ${f1(6 * s)} 0 q${f1(-1.5 * s)} ${f1(0.8 * s)} ${f1(-3 * s)} 0 q${f1(-1.5 * s)} ${f1(0.8 * s)} ${f1(-3 * s)} 0Z" fill="${color}" opacity=".45"/>
      ${[-2, -0.7, 0.7, 2].map((dx) => `<path d="M${f1(x + dx * s)} ${f1(y + 0.4)} q${f1(0.8 * s)} ${f1(2.5 * s)} 0 ${f1(5 * s)} t0 ${f1(4 * s)}" stroke="${color}" stroke-width=".25" fill="none" opacity=".6"/>`).join('')}
      <circle cx="${f1(x)}" cy="${f1(y - 0.8 * s)}" r="${f1(5 * s)}" fill="url(#bg2)" opacity=".35"/></g>`;
  return `${specks(r, 26, '#e0e7ff', 'bm-twinkle', 0.25)}
    ${jelly(16 + r() * 10, 22 + r() * 14, 1.1, '#c4b5fd')}${jelly(70 + r() * 16, 14 + r() * 20, 0.8, '#7dd3fc')}${jelly(44 + r() * 12, 58 + r() * 14, 1.3, '#a78bfa')}${jelly(86, 70 + r() * 10, 0.7, '#5eead4')}
    ${ridge(r, 97, 3, '#03050f')}`;
}

function abyssalPlain(r: () => number): string {
  const dune = (y: number, color: string) => {
    let d = `M-2 102 L-2 ${y}`;
    for (let x = 0; x <= 104; x += 13) d += ` Q${f1(x + 6.5)} ${f1(y - 3 - r() * 4)} ${f1(x + 13)} ${f1(y + (r() - 0.5) * 2)}`;
    return `<path d="${d} L104 102Z" fill="${color}"/>`;
  };
  const sx = 30 + r() * 30;
  const ribs = Array.from({ length: 7 }, (_, k) => `<path d="M${f1(sx + k * 4.2)} 84 q-2 -9 2.5 -14" stroke="#9fb7c9" stroke-width=".9" fill="none" stroke-linecap="round" opacity=".38"/>`).join('');
  const worms = (x: number) => Array.from({ length: 5 }, (_, k) => `<path d="M${f1(x + k * 1.1)} 96 v${f1(-3 - r() * 4)}" stroke="#1e3a5f" stroke-width=".6"/><circle class="bm-glint" cx="${f1(x + k * 1.1)}" cy="${f1(92 - r() * 4)}" r=".55" fill="#7dd3fc" style="--d:${f1(2 + r() * 3)}s"/>`).join('');
  return `${dune(76, '#172d44')}<g>${ribs}<path d="M${f1(sx - 3)} 84 h32" stroke="#9fb7c9" stroke-width=".9" opacity=".3"/></g>
    ${dune(88, '#10233a')}${worms(12 + r() * 10)}${worms(76 + r() * 10)}${dune(97, '#091626')}
    ${specks(r, 44, '#dbeafe', 'bm-snow', 0.3)}`;
}

function hadalTrench(r: () => number): string {
  const wall = (left: boolean) => {
    let d = left ? 'M-2 -2' : 'M102 -2';
    for (let y = 0; y <= 104; y += 8) d += ` L${f1(left ? 8 + r() * 10 + y * 0.06 : 92 - r() * 10 - y * 0.06)} ${y}`;
    return `<path d="${d} L${left ? -2 : 102} 104Z" fill="#0c1434" stroke="#2a2f6a" stroke-width=".4"/>`;
  };
  const crack = (x: number, y: number) => {
    let d = `M${f1(x)} ${f1(y)}`, cx = x, cy = y;
    for (let k = 0; k < 5; k++) { cx += (r() - 0.5) * 5; cy += 3 + r() * 4; d += ` L${f1(cx)} ${f1(cy)}`; }
    return `<path class="bm-pulse" d="${d}" stroke="#8b5cf6" stroke-width=".55" fill="none" style="--d:${f1(2.5 + r() * 2)}s"/><path d="${d}" stroke="#e9d5ff" stroke-width=".18" fill="none" opacity=".6"/>`;
  };
  return `<rect x="0" y="0" width="100" height="100" fill="url(#bg4)" opacity=".12"/>
    ${wall(true)}${wall(false)}${crack(10, 18 + r() * 20)}${crack(90, 30 + r() * 20)}${crack(6, 64)}${crack(94, 72)}
    <ellipse cx="50" cy="104" rx="38" ry="10" fill="#8b5cf6" opacity=".12"/>
    ${specks(r, 22, '#c7d2fe', 'bm-drift', 0.25)}`;
}

const SCENES = [kelpShelf, ventFields, midnightDrop, abyssalPlain, hadalTrench];
/** The backdrop for a stratum (0-4), as the first layer inside the road's <svg>. */
export function biomeSvg(stratum: number, seed: number): string {
  const i = Math.max(0, Math.min(4, stratum)), r = rng(seed * 7919 + i * 104729);
  return `<defs>${water(i)}</defs><g class="bm bm-${i}" aria-hidden="true"><rect x="-2" y="-2" width="104" height="104" fill="url(#bw${i})"/>${SCENES[i](r)}</g>`;
}
