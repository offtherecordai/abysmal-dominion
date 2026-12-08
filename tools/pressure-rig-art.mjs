#!/usr/bin/env node
/**
 * Placeholder art for the Pressure Rig screen, drawn as vector and rendered with Chromium:
 *
 *   public/sprites/pressure_rig_suit.png  1000×1600 (5:8), transparent: the exosuit, boots on the bottom edge
 *   public/sprites/pressure_rig_bay.png   1080×1200, opaque: the pressure bay / moonpool chamber behind it
 *
 *   node tools/pressure-rig-art.mjs && python3 tools/sprites-webp.py
 *
 * Final painted art replaces these files directly (same names, same frames). The game lines the suit up by the
 * frame, not by the picture, so keep these points where the leader lines land (fractions of the suit frame,
 * from the top-left corner; the same numbers are in src/ui/rig.ts `RIG_ANCHOR`):
 *   Rebreather canister cap (0.25, 0.17)   Optics: left visor eye (0.44, 0.11)   Mantle: chest plate (0.40, 0.35)
 *   Thermal Manifold block (0.724, 0.198)   Thrusters: right hip pod (0.744, 0.494)   Gauntlets: right hand (0.864, 0.61)
 * The bay is drawn with `object-fit: cover` anchored to its bottom edge: keep the floor ring in the bottom tenth
 * and anything important in the middle 70% of the width. Needs Playwright (Chromium).
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const rnd = (() => { let a = 0x51ed27; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

/** A limb segment: a rounded bar from (x1, y1) to (x2, y2), `w` wide. */
function seg(x1, y1, x2, y2, w, fill, extra = '') {
  const len = Math.hypot(x2 - x1, y2 - y1), ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI - 90;
  return `<g transform="translate(${x1} ${y1}) rotate(${ang.toFixed(2)})"><rect x="${-w / 2}" y="0" width="${w}" height="${len.toFixed(1)}" rx="${(w * 0.42).toFixed(1)}" fill="${fill}" stroke="#0b1118" stroke-width="2.5"/>${extra.replaceAll('$W', String(w)).replaceAll('$L', len.toFixed(1))}</g>`;
}
const rivets = (pts, r = 2.6) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#rivet)" stroke="#0b1118" stroke-width=".8"/>`).join('');
/** Fine wear: short pale scratches and teal patina blots inside a clip. */
function wear(clip, box, n) {
  const [x0, y0, x1, y1] = box; let out = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0), l = 4 + rnd() * 12, a = rnd() * Math.PI;
    out += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l).toFixed(1)}" stroke="#c9d6df" stroke-opacity="${(0.08 + rnd() * 0.14).toFixed(2)}" stroke-width=".9"/>`;
  }
  for (let i = 0; i < n / 3; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
    out += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(3 + rnd() * 9).toFixed(1)}" ry="${(2 + rnd() * 5).toFixed(1)}" fill="#3f7f78" fill-opacity="${(0.12 + rnd() * 0.16).toFixed(2)}"/>`;
  }
  return `<g clip-path="url(#${clip})">${out}</g>`;
}
/** A corrugated hose along a path. */
const hose = (d, w = 13) => `<path d="${d}" fill="none" stroke="#0b1118" stroke-width="${w + 4}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#25303a" stroke-width="${w}" stroke-linecap="round"/>
  <path d="${d}" fill="none" stroke="#56687a" stroke-width="${w}" stroke-dasharray="2.2 3.4" stroke-linecap="butt" opacity=".75"/><path d="${d}" fill="none" stroke="#8fe9ff" stroke-width="1.2" opacity=".25" transform="translate(-2 -2)"/>`;

const DEFS = `
  <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5d6e7d"/><stop offset=".45" stop-color="#2e3b48"/><stop offset="1" stop-color="#141c25"/></linearGradient>
  <linearGradient id="steelH" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1a232d"/><stop offset=".3" stop-color="#4c5d6c"/><stop offset=".55" stop-color="#34424f"/><stop offset="1" stop-color="#121a22"/></linearGradient>
  <linearGradient id="steelD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4856"/><stop offset="1" stop-color="#151d26"/></linearGradient>
  <linearGradient id="bronze" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b38668"/><stop offset=".4" stop-color="#7d5c45"/><stop offset="1" stop-color="#3b2b21"/></linearGradient>
  <linearGradient id="bronzeH" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b2b21"/><stop offset=".35" stop-color="#a27a5d"/><stop offset=".6" stop-color="#6f513d"/><stop offset="1" stop-color="#2f231b"/></linearGradient>
  <radialGradient id="eye" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="#f0feff"/><stop offset=".25" stop-color="#9ff6ff"/><stop offset=".6" stop-color="#22b8e6"/><stop offset="1" stop-color="#062c44"/></radialGradient>
  <radialGradient id="core" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#7ff3ff"/><stop offset="1" stop-color="#0b6f96" stop-opacity="0"/></radialGradient>
  <radialGradient id="rivet" cx="35%" cy="35%" r="70%"><stop offset="0" stop-color="#c8a58a"/><stop offset="1" stop-color="#3b2b21"/></radialGradient>
  <radialGradient id="helm" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#6b7c8b"/><stop offset=".45" stop-color="#2f3c49"/><stop offset="1" stop-color="#10171f"/></radialGradient>
  <radialGradient id="pad" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#66788a"/><stop offset=".5" stop-color="#2c3946"/><stop offset="1" stop-color="#121a22"/></radialGradient>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>`;

function suitSvg() {
  // Design units: 500 × 800, boots on y = 795.
  const tanks = `
    <g id="rebreather"><rect x="96" y="122" width="58" height="190" rx="24" fill="url(#steelH)" stroke="#0b1118" stroke-width="3"/>
      <rect x="96" y="168" width="58" height="12" fill="url(#bronzeH)"/><rect x="96" y="250" width="58" height="12" fill="url(#bronzeH)"/>
      <rect x="111" y="112" width="28" height="22" rx="6" fill="url(#bronze)" stroke="#0b1118" stroke-width="2.5"/>
      <circle cx="125" cy="136" r="9" fill="#062c44" stroke="#38d6ff" stroke-width="3" filter="url(#glow)"/><circle cx="125" cy="136" r="3.5" fill="#bff8ff"/>
      <path d="M139 120h14v8h-14" fill="#2b3845" stroke="#0b1118" stroke-width="2"/></g>
    <g id="manifold"><rect x="343" y="112" width="62" height="200" rx="26" fill="url(#steelH)" stroke="#0b1118" stroke-width="3"/>
      <rect x="343" y="220" width="62" height="12" fill="url(#bronzeH)"/><rect x="343" y="270" width="62" height="10" fill="url(#bronzeH)"/>
      <rect x="330" y="138" width="66" height="44" rx="7" fill="url(#steelD)" stroke="#0b1118" stroke-width="3"/>
      ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${336 + i * 9.5}" y="143" width="5" height="34" rx="2" fill="#0d1a24" stroke="#38d6ff" stroke-opacity=".55" stroke-width="1"/>`).join('')}
      <rect x="333" y="155" width="60" height="6" fill="#7ff3ff" opacity=".55" filter="url(#glow)"/>
      <path d="M340 138v-12h10v12M376 138v-16h10v16" fill="url(#bronze)" stroke="#0b1118" stroke-width="2"/>
      <circle cx="362" cy="160" r="4" fill="#e6fdff" filter="url(#glow)"/></g>`;
  const legs = `
    ${seg(212, 430, 204, 600, 66, 'url(#steelH)', '<rect x="-29" y="40" width="58" height="10" fill="url(#bronzeH)" opacity=".9"/><rect x="-29" y="110" width="58" height="8" fill="#1a232d"/>')}
    ${seg(288, 430, 296, 600, 66, 'url(#steelH)', '<rect x="-29" y="40" width="58" height="10" fill="url(#bronzeH)" opacity=".9"/><rect x="-29" y="110" width="58" height="8" fill="#1a232d"/>')}
    ${seg(204, 615, 198, 752, 58, 'url(#steelH)', '<rect x="-25" y="30" width="50" height="40" rx="10" fill="url(#steelD)" stroke="#0b1118" stroke-width="2"/><path d="M-22 92h44" stroke="#38d6ff" stroke-width="3" opacity=".75"/>')}
    ${seg(296, 615, 302, 752, 58, 'url(#steelH)', '<rect x="-25" y="30" width="50" height="40" rx="10" fill="url(#steelD)" stroke="#0b1118" stroke-width="2"/><path d="M-22 92h44" stroke="#38d6ff" stroke-width="3" opacity=".75"/>')}
    <ellipse cx="204" cy="608" rx="38" ry="30" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/><ellipse cx="296" cy="608" rx="38" ry="30" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/>
    <ellipse cx="198" cy="600" rx="20" ry="13" fill="url(#steel)" stroke="#0b1118" stroke-width="2"/><ellipse cx="302" cy="600" rx="20" ry="13" fill="url(#steel)" stroke="#0b1118" stroke-width="2"/>
    ${rivets([[176, 608], [232, 608], [268, 608], [324, 608]])}
    <path d="M150 795c0-30 8-52 24-60h48c12 6 20 22 22 38v22z" fill="url(#steel)" stroke="#0b1118" stroke-width="3"/>
    <path d="M150 795c0-16 4-28 12-34h30c-8 8-12 20-12 34z" fill="url(#bronze)" stroke="#0b1118" stroke-width="2.5"/>
    <path d="M350 795c0-30-8-52-24-60h-48c-12 6-20 22-22 38v22z" fill="url(#steel)" stroke="#0b1118" stroke-width="3"/>
    <path d="M350 795c0-16-4-28-12-34h-30c8 8 12 20 12 34z" fill="url(#bronze)" stroke="#0b1118" stroke-width="2.5"/>
    <rect x="150" y="786" width="94" height="9" rx="3" fill="#0f151c"/><rect x="256" y="786" width="94" height="9" rx="3" fill="#0f151c"/>`;
  const torso = `
    <clipPath id="torsoClip"><path d="M156 186c30-14 158-14 188 0l10 120c2 26-10 50-26 70l-10 30H182l-10-30c-16-20-28-44-26-70z"/></clipPath>
    <path d="M156 186c30-14 158-14 188 0l10 120c2 26-10 50-26 70l-10 30H182l-10-30c-16-20-28-44-26-70z" fill="url(#steel)" stroke="#0b1118" stroke-width="3.5"/>
    <path d="M176 200c22-8 126-8 148 0l6 84c-20 22-140 22-160 0z" fill="url(#steelD)" stroke="#0b1118" stroke-width="2.5"/>
    <path d="M176 200c22-8 126-8 148 0" fill="none" stroke="url(#bronzeH)" stroke-width="8"/>
    <path d="M170 284c26 24 134 24 160 0" fill="none" stroke="url(#bronzeH)" stroke-width="7"/>
    <circle cx="250" cy="248" r="26" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/><circle cx="250" cy="248" r="17" fill="#04121e"/>
    <circle cx="250" cy="248" r="22" fill="url(#core)" filter="url(#glow)"/>
    ${[[0, 1], [1, 0], [0, -1], [-1, 0]].map(([a, b]) => `<rect x="${250 + a * 21 - 2.5}" y="${248 + b * 21 - 2.5}" width="5" height="5" fill="#1a232d"/>`).join('')}
    <path d="M190 312h120M194 334h112M200 356h100" stroke="#0b1118" stroke-width="3"/><path d="M190 315h120M194 337h112M200 359h100" stroke="#6c7e8e" stroke-width="1" opacity=".5"/>
    ${rivets([[184, 214], [316, 214], [180, 262], [320, 262], [196, 300], [304, 300]])}
    ${wear('torsoClip', [150, 190, 350, 400], 40)}
    <path d="M178 400h144l4 34H174z" fill="#1d2731" stroke="#0b1118" stroke-width="3"/>
    <rect x="232" y="398" width="36" height="38" rx="5" fill="url(#bronze)" stroke="#0b1118" stroke-width="2.5"/><rect x="241" y="408" width="18" height="18" rx="3" fill="#0d1a24" stroke="#7ff3ff" stroke-width="1.5"/>
    <rect x="184" y="404" width="34" height="30" rx="4" fill="#2e3b48" stroke="#0b1118" stroke-width="2"/><rect x="282" y="404" width="34" height="30" rx="4" fill="#2e3b48" stroke="#0b1118" stroke-width="2"/>
    <path d="M186 414h30M284 414h30" stroke="url(#bronzeH)" stroke-width="3"/>`;
  const thrusters = (x, flip) => `<g transform="translate(${x} 0) scale(${flip ? -1 : 1} 1)">
      <rect x="-24" y="356" width="48" height="62" rx="16" fill="url(#steelH)" stroke="#0b1118" stroke-width="3"/>
      <rect x="-24" y="374" width="48" height="8" fill="url(#bronzeH)"/>
      <path d="M-18 416h36l-6 18h-24z" fill="#1d2731" stroke="#0b1118" stroke-width="2.5"/>
      <ellipse cx="0" cy="434" rx="12" ry="4" fill="#7ff3ff" filter="url(#glow)" opacity=".85"/>
      <circle cx="0" cy="395" r="6" fill="#062c44" stroke="#38d6ff" stroke-width="2.4" filter="url(#glow)"/></g>`;
  const glowLines = `
    <path d="M364 182c4 40-8 70-26 96s-20 60-22 110" fill="none" stroke="#0b1118" stroke-width="7" stroke-linecap="round"/>
    <path d="M364 182c4 40-8 70-26 96s-20 60-22 110" fill="none" stroke="#38d6ff" stroke-width="3.2" stroke-linecap="round" filter="url(#glow)" opacity=".9"/>
    <path d="M178 300c-10 36 0 70 20 96" fill="none" stroke="#0b1118" stroke-width="7" stroke-linecap="round"/>
    <path d="M178 300c-10 36 0 70 20 96" fill="none" stroke="#38d6ff" stroke-width="3.2" stroke-linecap="round" filter="url(#glow)" opacity=".8"/>
    <path d="M206 640c-18 30-16 70-4 96" fill="none" stroke="#38d6ff" stroke-width="2.6" stroke-linecap="round" filter="url(#glow)" opacity=".55"/>
    <path d="M294 640c18 30 16 70 4 96" fill="none" stroke="#38d6ff" stroke-width="2.6" stroke-linecap="round" filter="url(#glow)" opacity=".55"/>`;
  const armBand = '<rect x="-27" y="18" width="54" height="9" fill="url(#bronzeH)"/><rect x="-27" y="62" width="54" height="7" fill="#1a232d"/>';
  const bracer = '<rect x="-31" y="10" width="62" height="78" rx="14" fill="url(#steelD)" stroke="#0b1118" stroke-width="2.5"/><rect x="-31" y="20" width="62" height="9" fill="url(#bronzeH)"/><rect x="-31" y="70" width="62" height="8" fill="url(#bronzeH)"/><circle cx="12" cy="48" r="5" fill="#062c44" stroke="#38d6ff" stroke-width="2" />';
  const hand = (x, y, flip) => `<g transform="translate(${x} ${y}) scale(${flip ? -1 : 1} 1)">
      <rect x="-26" y="-18" width="52" height="62" rx="16" fill="url(#steel)" stroke="#0b1118" stroke-width="3"/>
      <rect x="-26" y="-18" width="52" height="12" rx="5" fill="url(#bronzeH)" stroke="#0b1118" stroke-width="2"/>
      ${[8, 19, 30].map((k) => `<path d="M-21 ${k}h40" stroke="#0b1118" stroke-width="3"/><path d="M-21 ${k + 2.5}h40" stroke="#6c7e8e" stroke-width="1" opacity=".55"/>`).join('')}
      <rect x="18" y="-6" width="16" height="34" rx="8" fill="url(#steelD)" stroke="#0b1118" stroke-width="2.5"/>
      ${[-12, 0, 12].map((k) => `<circle cx="${k}" cy="0" r="2.8" fill="#7ff3ff" filter="url(#glow)"/>`).join('')}</g>`;
  const arms = `
    ${seg(104, 210, 80, 330, 56, 'url(#steelH)', armBand)}
    ${seg(396, 210, 420, 330, 56, 'url(#steelH)', armBand)}
    ${seg(80, 330, 70, 452, 58, 'url(#steelH)', bracer)}
    ${seg(420, 330, 430, 452, 58, 'url(#steelH)', bracer)}
    <circle cx="80" cy="330" r="22" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/><circle cx="80" cy="330" r="9" fill="url(#steel)"/>
    <circle cx="420" cy="330" r="22" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/><circle cx="420" cy="330" r="9" fill="url(#steel)"/>
    ${hand(70, 476, true)}${hand(432, 476, false)}`;
  const pauldron = (cx, flip) => `<g transform="translate(${cx} 0) scale(${flip ? -1 : 1} 1)">
      <path d="M-62 236c-6-46 22-80 64-82 36 0 58 22 62 52l-8 30c-30-14-80-16-118 0z" fill="url(#pad)" stroke="#0b1118" stroke-width="3.5"/>
      <path d="M-56 226c8-38 34-58 62-58" fill="none" stroke="url(#bronzeH)" stroke-width="9" stroke-linecap="round"/>
      <path d="M-62 236c38-16 88-14 118 0" fill="none" stroke="url(#bronzeH)" stroke-width="8"/>
      <path d="M-44 214c26-10 62-10 88 2" fill="none" stroke="#0b1118" stroke-width="2.5" opacity=".7"/>
      ${rivets([[-48, 230], [-20, 223], [10, 222], [40, 229]], 2.8)}</g>`;
  const helmet = `
    <clipPath id="helmClip"><path d="M250 18c56 0 88 34 88 82 0 34-14 58-34 72H196c-20-14-34-38-34-72 0-48 32-82 88-82z"/></clipPath>
    <path d="M176 152h148l8 34H168z" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/>
    ${rivets([[182, 170], [214, 172], [250, 173], [286, 172], [318, 170]], 3)}
    <path d="M250 18c56 0 88 34 88 82 0 34-14 58-34 72H196c-20-14-34-38-34-72 0-48 32-82 88-82z" fill="url(#helm)" stroke="#0b1118" stroke-width="4"/>
    ${wear('helmClip', [162, 18, 338, 172], 30)}
    <path d="M250 18v34" stroke="url(#bronzeH)" stroke-width="10"/><rect x="238" y="12" width="24" height="12" rx="4" fill="url(#bronze)" stroke="#0b1118" stroke-width="2"/>
    <path d="M178 76c20-26 124-26 144 0l-6 56c-22 18-110 18-132 0z" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/>
    <path d="M186 80c20-20 108-20 128 0l-5 46c-20 14-98 14-118 0z" fill="#121a22" stroke="#0b1118" stroke-width="2"/>
    ${[[220, 92], [280, 92]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="30" fill="url(#bronze)" stroke="#0b1118" stroke-width="3"/>
      <circle cx="${x}" cy="${y}" r="22" fill="url(#eye)" stroke="#7ff3ff" stroke-width="2" filter="url(#glow)"/>
      <path d="M${x - 12} ${y - 8}a14 14 0 0 1 14-8" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      ${rivets([[x, y - 27], [x + 27, y], [x, y + 27], [x - 27, y]], 2.4)}`).join('')}
    <path d="M232 128h36l6 22c-6 10-42 10-48 0z" fill="url(#steelD)" stroke="#0b1118" stroke-width="3"/>
    <circle cx="250" cy="142" r="13" fill="url(#bronze)" stroke="#0b1118" stroke-width="2.5"/>
    ${[-6, 0, 6].map((k) => `<path d="M${250 + k} 134v16" stroke="#0b1118" stroke-width="2"/>`).join('')}
    <path d="M330 92c10 6 12 22 4 34" fill="none" stroke="#0b1118" stroke-width="6"/><circle cx="336" cy="110" r="8" fill="url(#bronze)" stroke="#0b1118" stroke-width="2"/>
    <path d="M170 92c-10 6-12 22-4 34" fill="none" stroke="#0b1118" stroke-width="6"/><circle cx="164" cy="110" r="8" fill="url(#bronze)" stroke="#0b1118" stroke-width="2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 800"><defs>${DEFS}</defs>
    <ellipse cx="250" cy="792" rx="150" ry="12" fill="#000" opacity=".45" filter="url(#soft)"/>
    ${tanks}
    ${hose('M125 146c-30 40-34 90 4 108s70 0 98-60c14-30 20-48 22-52', 12)}
    ${legs}${thrusters(146, true)}${torso}${thrusters(372, false)}${glowLines}${arms}${pauldron(122, true)}${pauldron(378, false)}
    ${hose('M125 146c-6 26 4 44 30 46s52-6 72-22c10-8 16-14 20-22', 11)}
    ${helmet}</svg>`;
}

function baySvg() {
  // Design units: 540 × 600. The suit stands on the floor ring (y ≈ 585), head near y ≈ 160.
  let ribs = '';
  for (const side of [0, 1]) for (let i = 0; i < 5; i++) {
    const x = side ? 540 - (18 + i * 26) : 18 + i * 26, y0 = 60 + i * 26, y1 = 600 - i * 6;
    ribs += `<path d="M${x} ${y0}V${y1}" stroke="#0a141d" stroke-width="16"/><path d="M${x - 6} ${y0}V${y1}" stroke="#2a3a48" stroke-width="2" opacity=".6"/>`;
  }
  let pipes = '';
  for (const [x, w] of [[64, 9], [80, 6], [472, 8], [458, 6]]) pipes += `<path d="M${x} 120V600" stroke="#0b1520" stroke-width="${w + 4}"/><path d="M${x} 120V600" stroke="#24384a" stroke-width="${w}"/><path d="M${x - w / 4} 120V600" stroke="#5e7d92" stroke-width="1" opacity=".5"/>`;
  const consoles = [[14, 380], [436, 380]].map(([x, y]) => `<rect x="${x}" y="${y}" width="90" height="96" rx="8" fill="#0d1a26" stroke="#04080d" stroke-width="3"/>
    ${[0, 1, 2].map((r) => `<rect x="${x + 10}" y="${y + 12 + r * 26}" width="${46 + (r % 2) * 16}" height="16" rx="3" fill="#0f4058" stroke="#38d6ff" stroke-opacity=".5"/><rect x="${x + 14}" y="${y + 17 + r * 26}" width="${20 + r * 8}" height="3" fill="#7ff3ff" opacity=".7"/>`).join('')}
    <circle cx="${x + 76}" cy="${y + 20}" r="4" fill="#38d6ff" filter="url(#glow)"/><circle cx="${x + 76}" cy="${y + 34}" r="3.5" fill="#fb7185" opacity=".8"/>`).join('');
  const arm = (flip) => `<g transform="translate(${flip ? 540 : 0} 0) scale(${flip ? -1 : 1} 1)">
      <rect x="-10" y="70" width="76" height="46" rx="10" fill="url(#steelD)" stroke="#04080d" stroke-width="3"/>
      <circle cx="52" cy="98" r="22" fill="url(#steel)" stroke="#04080d" stroke-width="3"/><circle cx="52" cy="98" r="8" fill="#38d6ff" opacity=".7" filter="url(#glow)"/>
      ${seg(52, 98, 128, 200, 30, 'url(#steelH)', '<rect x="-13" y="30" width="26" height="8" fill="url(#bronzeH)"/>')}
      <circle cx="128" cy="200" r="17" fill="url(#bronze)" stroke="#04080d" stroke-width="3"/>
      ${seg(128, 200, 150, 286, 24, 'url(#steelH)')}
      <circle cx="150" cy="286" r="11" fill="url(#steel)" stroke="#04080d" stroke-width="2.5"/>
      <path d="M150 290l-20 22 8 18M150 290l18 20-4 20" fill="none" stroke="#04080d" stroke-width="9" stroke-linecap="round"/>
      <path d="M150 290l-20 22 8 18M150 290l18 20-4 20" fill="none" stroke="#4a5b6b" stroke-width="5" stroke-linecap="round"/>
      ${hose('M60 116c10 50 30 80 58 92', 6)}</g>`;
  let bubbles = '';
  for (let i = 0; i < 46; i++) {
    const x = 170 + rnd() * 200, y = 60 + rnd() * 470, r = 0.8 + rnd() * 3.4;
    bubbles += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="none" stroke="#bff8ff" stroke-width=".8" opacity="${(0.2 + rnd() * 0.45).toFixed(2)}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 600"><defs>${DEFS}
      <radialGradient id="bg" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#123a52"/><stop offset=".55" stop-color="#0a1e2e"/><stop offset="1" stop-color="#03080e"/></radialGradient>
      <linearGradient id="shaft" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ff6ff" stop-opacity=".42"/><stop offset=".7" stop-color="#38d6ff" stop-opacity=".08"/><stop offset="1" stop-color="#38d6ff" stop-opacity="0"/></linearGradient>
      <radialGradient id="floor" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#1d4a60"/><stop offset=".7" stop-color="#0b2232"/><stop offset="1" stop-color="#050e16"/></radialGradient>
      <radialGradient id="vig" cx="50%" cy="45%" r="70%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient></defs>
    <rect width="540" height="600" fill="url(#bg)"/>
    ${ribs}${pipes}
    <circle cx="270" cy="330" r="190" fill="none" stroke="#0a151f" stroke-width="34"/><circle cx="270" cy="330" r="190" fill="none" stroke="#24384a" stroke-width="2" opacity=".7"/>
    <circle cx="270" cy="330" r="150" fill="none" stroke="#0e1d2a" stroke-width="10"/>
    ${Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return `<circle cx="${(270 + Math.cos(a) * 190).toFixed(1)}" cy="${(330 + Math.sin(a) * 190).toFixed(1)}" r="4" fill="#3a4c5c"/>`; }).join('')}
    <path d="M150 4h240l110 596H40z" fill="url(#shaft)"/>
    <ellipse cx="270" cy="4" rx="128" ry="24" fill="#05202e" stroke="#7ff3ff" stroke-width="4" stroke-opacity=".8" filter="url(#glow)"/>
    <ellipse cx="270" cy="6" rx="104" ry="16" fill="#9ff6ff" opacity=".3" filter="url(#soft)"/>
    ${consoles}
    ${arm(false)}${arm(true)}
    <ellipse cx="270" cy="584" rx="210" ry="40" fill="url(#floor)" stroke="#04080d" stroke-width="3"/>
    <ellipse cx="270" cy="584" rx="160" ry="28" fill="none" stroke="#38d6ff" stroke-width="3" opacity=".75" filter="url(#glow)"/>
    <ellipse cx="270" cy="584" rx="118" ry="20" fill="none" stroke="#2a4b60" stroke-width="2"/>
    <ellipse cx="270" cy="584" rx="76" ry="13" fill="#0d2c3d" stroke="#38d6ff" stroke-opacity=".35"/>
    ${bubbles}
    <rect width="540" height="600" fill="url(#vig)"/></svg>`;
}

const ART = [
  ['public/sprites/pressure_rig_suit.png', suitSvg(), 1000, 1600, true],
  ['public/sprites/pressure_rig_bay.png', baySvg(), 1080, 1200, false],
];
const browser = await chromium.launch();
try {
  for (const [out, svg, w, h, alpha] of ART) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.setContent(`<!DOCTYPE html><html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${w}" height="${h}" style="display:block" `)}</body></html>`);
    writeFileSync(out, await page.screenshot({ type: 'png', omitBackground: alpha }));
    await page.close();
    console.log(`${out} ${w}×${h}`);
  }
} finally { await browser.close(); }
