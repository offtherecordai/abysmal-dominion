#!/usr/bin/env node
/**
 * Dev-only: renders placeholder sprites onto a pure #FF00FF background, the same format the art team
 * delivers. The anti-aliased edges blend into magenta, as real exports do, so these exercise the chroma-key
 * step properly. Replace assets/raw/*.png with final art and rerun `npm run sprites`.
 *
 * Uses the Playwright + Chromium already installed on the machine (not a project dependency).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = path.resolve('assets/raw');
const S = 256;

const defs = `
<defs>
  <linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3d58a"/><stop offset=".45" stop-color="#c9973c"/><stop offset="1" stop-color="#6e4a17"/></linearGradient>
  <linearGradient id="brassV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0cf7e"/><stop offset="1" stop-color="#7a5219"/></linearGradient>
  <linearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8cf9c"/><stop offset="1" stop-color="#9c7a4a"/></linearGradient>
  <linearGradient id="stone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a59b86"/><stop offset="1" stop-color="#5a5244"/></linearGradient>
  <linearGradient id="obs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a4560"/><stop offset="1" stop-color="#16141f"/></linearGradient>
  <radialGradient id="glass" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#e9fbff" stop-opacity=".95"/><stop offset=".35" stop-color="#7fd3e6" stop-opacity=".75"/><stop offset="1" stop-color="#1d5f78" stop-opacity=".85"/></radialGradient>
  <radialGradient id="core" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff4c2"/><stop offset=".4" stop-color="#ffb43d"/><stop offset="1" stop-color="#c24e12"/></radialGradient>
  <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7ff3ff" stop-opacity=".9"/><stop offset="1" stop-color="#0b6e8a" stop-opacity="0"/></radialGradient>
  <linearGradient id="kelp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9be08a"/><stop offset="1" stop-color="#1f6b3a"/></linearGradient>
  <linearGradient id="steel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b4a52"/><stop offset=".5" stop-color="#9fb3ba"/><stop offset="1" stop-color="#2c383e"/></linearGradient>
</defs>`;

const base = (w = 200, y = 210) => `<ellipse cx="128" cy="${y + 8}" rx="${w / 2 + 6}" ry="16" fill="#1a1612" opacity=".55"/>
  <ellipse cx="128" cy="${y}" rx="${w / 2}" ry="14" fill="url(#sand)" stroke="#3a2a14" stroke-width="3"/>`;
const rivets = (x0, x1, y, n = 6) => Array.from({ length: n }, (_, i) => `<circle cx="${x0 + ((x1 - x0) * i) / (n - 1)}" cy="${y}" r="3" fill="#f6dc95" stroke="#4a3210" stroke-width="1"/>`).join('');
const dome = (cx, cy, r) => `<path d="M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy} Z" fill="url(#glass)" stroke="url(#brass)" stroke-width="6"/>
  <path d="M${cx},${cy - r} L${cx},${cy} M${cx - r * 0.7},${cy - r * 0.7} Q${cx - r * 0.25},${cy - r * 0.45} ${cx - r * 0.35},${cy} M${cx + r * 0.7},${cy - r * 0.7} Q${cx + r * 0.25},${cy - r * 0.45} ${cx + r * 0.35},${cy}" stroke="#b8862f" stroke-width="3" fill="none"/>
  <ellipse cx="${cx - r * 0.4}" cy="${cy - r * 0.6}" rx="${r * 0.18}" ry="${r * 0.1}" fill="#fff" opacity=".8" transform="rotate(-35 ${cx - r * 0.4} ${cy - r * 0.6})"/>`;
const pipe = (d, w = 10) => `<path d="${d}" stroke="#3a2a10" stroke-width="${w + 4}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="url(#brassV)" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
const block = (x, y, w, h, fill = 'url(#sand)') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="#3a2a14" stroke-width="3"/>`;
const glyphs = (x, y, n) => Array.from({ length: n }, (_, i) => `<path d="M${x + i * 14},${y} l5,-8 l5,8 m-5,-8 v14" stroke="#6b4f26" stroke-width="2" fill="none"/>`).join('');

const SPRITES = {
  obelisk: `${base(210)}
    ${block(56, 168, 144, 40)}${glyphs(70, 192, 9)}
    <path d="M88,170 L104,40 L152,40 L168,170 Z" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    <path d="M104,40 L128,8 L152,40 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/>
    <rect x="96" y="70" width="64" height="12" fill="url(#brass)" stroke="#3a2a14" stroke-width="2"/>
    <rect x="92" y="130" width="72" height="12" fill="url(#brass)" stroke="#3a2a14" stroke-width="2"/>
    <circle cx="128" cy="106" r="30" fill="url(#glow)"/>
    <circle cx="128" cy="106" r="17" fill="url(#core)" stroke="url(#brass)" stroke-width="5"/>
    ${pipe('M60,190 Q30,150 70,130')}${pipe('M196,190 Q226,150 186,130')}
    ${rivets(98, 158, 76)}${rivets(94, 162, 136)}`,
  dome: `${base(210)}${block(40, 176, 176, 30, 'url(#stone)')}${rivets(48, 208, 191, 9)}${dome(128, 178, 84)}
    <rect x="114" y="140" width="28" height="38" rx="12" fill="#2b3c40" stroke="url(#brass)" stroke-width="4"/>
    <circle cx="80" cy="150" r="9" fill="#ffd27a" opacity=".85"/><circle cx="176" cy="150" r="9" fill="#ffd27a" opacity=".85"/>`,
  quarry: `${base(200)}
    <path d="M44,206 L70,110 L118,70 L170,96 L206,206 Z" fill="url(#obs)" stroke="#0a090e" stroke-width="4"/>
    <path d="M78,120 L104,150 M130,90 L150,140 M168,120 L186,170" stroke="#8f86b6" stroke-width="3"/>
    ${block(90, 166, 40, 28, 'url(#stone)')}${block(136, 176, 30, 20, 'url(#stone)')}
    <path d="M150,60 L150,140" stroke="#4a3210" stroke-width="8"/><rect x="138" y="48" width="70" height="12" fill="url(#brass)" stroke="#3a2a14" stroke-width="3"/>
    <path d="M200,60 L200,110" stroke="#2a2a2a" stroke-width="3"/><rect x="190" y="110" width="20" height="16" fill="url(#steel)" stroke="#111" stroke-width="2"/>`,
  ventrig: `${base(190)}
    <path d="M70,206 L96,120 L160,120 L186,206 Z" fill="url(#obs)" stroke="#0a090e" stroke-width="4"/>
    <path d="M110,120 Q100,80 120,50 Q130,30 118,10" stroke="#d2803a" stroke-width="16" fill="none" opacity=".55" stroke-linecap="round"/>
    <path d="M144,120 Q160,86 140,56" stroke="#e6a35a" stroke-width="10" fill="none" opacity=".5" stroke-linecap="round"/>
    <rect x="98" y="102" width="60" height="26" rx="6" fill="url(#brass)" stroke="#3a2a14" stroke-width="3"/>${rivets(104, 152, 115, 5)}
    ${pipe('M158,116 Q200,116 200,170 L200,204')}<rect x="186" y="150" width="28" height="22" rx="4" fill="#c24e12" stroke="#3a2a14" stroke-width="3"/>`,
  kelpfarm: `${base(210)}
    ${[60, 92, 124, 156, 188].map((x, i) => `<path d="M${x},204 Q${x - 18},${150 - i * 4} ${x + 6},${110 - (i % 2) * 20} Q${x + 18},${80} ${x - 4},${50 + (i % 3) * 14}" stroke="url(#kelp)" stroke-width="11" fill="none" stroke-linecap="round"/>`).join('')}
    ${block(40, 186, 176, 18, 'url(#stone)')}
    <ellipse cx="96" cy="182" rx="18" ry="9" fill="#d9d2c0" stroke="#5b5242" stroke-width="2"/><circle cx="96" cy="179" r="5" fill="#fffaf0"/>
    <ellipse cx="162" cy="182" rx="18" ry="9" fill="#d9d2c0" stroke="#5b5242" stroke-width="2"/><circle cx="162" cy="179" r="5" fill="#fffaf0"/>
    <path d="M40,120 L216,120" stroke="#b8862f" stroke-width="4"/><circle cx="72" cy="120" r="6" fill="#ffd27a"/><circle cx="184" cy="120" r="6" fill="#ffd27a"/>`,
  foundry: `${base(210)}${block(50, 120, 156, 86, 'url(#stone)')}
    <rect x="160" y="40" width="30" height="86" fill="url(#steel)" stroke="#111" stroke-width="3"/><rect x="154" y="34" width="42" height="12" fill="url(#brass)" stroke="#3a2a14" stroke-width="3"/>
    <path d="M70,206 L70,150 Q100,130 130,150 L130,206 Z" fill="#2a1a0e" stroke="url(#brass)" stroke-width="5"/>
    <path d="M78,206 L78,160 Q100,146 122,160 L122,206 Z" fill="url(#core)"/>
    <ellipse cx="170" cy="168" rx="20" ry="10" fill="#f3b340" stroke="#3a2a14" stroke-width="3"/>${rivets(56, 200, 128, 9)}`,
  vault: `${base(200)}<rect x="46" y="70" width="164" height="136" rx="20" fill="url(#stone)" stroke="#2a2418" stroke-width="4"/>
    <circle cx="128" cy="138" r="48" fill="url(#brass)" stroke="#3a2a14" stroke-width="5"/><circle cx="128" cy="138" r="30" fill="#5a3e14" stroke="#f3d58a" stroke-width="3"/>
    ${[0, 60, 120, 180, 240, 300].map((a) => `<rect x="125" y="96" width="6" height="22" fill="#f3d58a" transform="rotate(${a} 128 138)"/>`).join('')}
    <circle cx="128" cy="138" r="8" fill="#f3d58a"/>${rivets(58, 198, 82, 8)}${rivets(58, 198, 194, 8)}`,
  archive: `${base(214)}${block(36, 186, 184, 20)}<path d="M44,90 L128,40 L212,90 Z" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    ${[56, 92, 128, 164, 200].map((x) => `<rect x="${x - 9}" y="92" width="18" height="94" fill="url(#sand)" stroke="#3a2a14" stroke-width="3"/>`).join('')}
    <circle cx="128" cy="72" r="12" fill="url(#glow)"/><circle cx="128" cy="72" r="6" fill="#bff7ff"/>${glyphs(54, 200, 11)}`,
  barracks: `${base(214)}<rect x="40" y="110" width="176" height="96" rx="8" fill="url(#stone)" stroke="#2a2418" stroke-width="4"/>
    <path d="M34,114 L128,70 L222,114 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/>
    <rect x="104" y="150" width="48" height="56" rx="6" fill="#2b3c40" stroke="url(#brass)" stroke-width="4"/>
    <circle cx="70" cy="146" r="14" fill="url(#glass)" stroke="url(#brass)" stroke-width="4"/><circle cx="186" cy="146" r="14" fill="url(#glass)" stroke="url(#brass)" stroke-width="4"/>
    <path d="M128,70 L128,30" stroke="#3a2a14" stroke-width="4"/><path d="M128,32 L160,42 L128,52 Z" fill="#c4553d" stroke="#3a2a14" stroke-width="2"/>${rivets(48, 208, 120, 9)}`,
  subdock: `${base(220)}<rect x="30" y="176" width="196" height="30" fill="url(#stone)" stroke="#2a2418" stroke-width="4"/>
    <path d="M60,150 Q60,118 110,118 L176,118 Q214,118 214,150 Q214,172 176,172 L110,172 Q60,172 60,150 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/>
    <rect x="118" y="92" width="36" height="28" rx="6" fill="url(#brassV)" stroke="#3a2a14" stroke-width="3"/>
    ${[96, 128, 160].map((x) => `<circle cx="${x}" cy="146" r="10" fill="url(#glass)" stroke="#6e4a17" stroke-width="3"/>`).join('')}
    <path d="M50,150 l-16,-12 v24 Z" fill="#6e4a17" stroke="#3a2a14" stroke-width="2"/>
    <path d="M40,176 L40,60 L200,60" stroke="url(#steel)" stroke-width="8" fill="none"/><path d="M180,60 L180,92" stroke="#222" stroke-width="3"/>`,
  temple_arch: `${base(220)}${block(34, 180, 188, 28)}${glyphs(46, 200, 12)}
    <rect x="44" y="70" width="40" height="112" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/><rect x="172" y="70" width="40" height="112" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    <path d="M40,74 Q128,-4 216,74 L192,82 Q128,26 64,82 Z" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    <path d="M118,28 L128,14 L138,28 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="3"/>
    <path d="M84,180 L84,96 Q128,48 172,96 L172,180 Z" fill="url(#glow)" opacity=".55"/>
    <rect x="40" y="100" width="48" height="8" fill="url(#brass)"/><rect x="168" y="100" width="48" height="8" fill="url(#brass)"/>
    ${glyphs(52, 136, 2)}${glyphs(180, 136, 2)}<path d="M60,182 l-6,-30 M196,182 l8,-26" stroke="#5a7a3a" stroke-width="4" opacity=".7"/>`,
  relicbeacon: `${base(170)}${block(76, 178, 104, 28, 'url(#stone)')}
    <path d="M128,178 L108,80 L148,80 Z" fill="url(#steel)" stroke="#111" stroke-width="3"/>
    <circle cx="128" cy="68" r="18" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/><circle cx="128" cy="68" r="8" fill="#7ff3ff"/>
    <path d="M90,40 Q128,14 166,40 M74,26 Q128,-8 182,26" stroke="#7ff3ff" stroke-width="5" fill="none" opacity=".8" stroke-linecap="round"/>`,
  furnace: `${base(190)}${block(52, 150, 152, 58, 'url(#obs)')}
    <path d="M78,150 L88,70 L168,70 L178,150 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/>
    <rect x="104" y="30" width="22" height="46" fill="url(#steel)" stroke="#111" stroke-width="3"/><rect x="134" y="40" width="18" height="36" fill="url(#steel)" stroke="#111" stroke-width="3"/>
    <path d="M100,186 L100,164 Q128,140 156,164 L156,186 Z" fill="url(#core)" stroke="#3a2a14" stroke-width="4"/>
    <circle cx="128" cy="110" r="22" fill="url(#glass)" stroke="#6e4a17" stroke-width="5"/>
    <circle cx="115" cy="22" r="8" fill="#ffb43d" opacity=".6"/><circle cx="143" cy="30" r="6" fill="#ffb43d" opacity=".5"/>${rivets(84, 172, 160, 7)}`,
  hall: `${base(220)}${block(36, 176, 184, 32)}
    <path d="M44,176 L44,96 L212,96 L212,176 Z" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    <path d="M32,98 L128,40 L224,98 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/>
    ${[62, 96, 160, 194].map((x) => `<rect x="${x - 7}" y="100" width="14" height="76" fill="url(#stone)" stroke="#3a2a14" stroke-width="2"/>`).join('')}
    <path d="M110,176 L110,124 Q128,106 146,124 L146,176 Z" fill="#1b2a30"/>
    <path d="M128,58 l10,16 h-20 Z" fill="#7ff3ff"/><rect x="60" y="112" width="20" height="12" fill="#e0664f"/><rect x="176" y="112" width="20" height="12" fill="#3d8fc4"/>`,
  mirror: `${base(200)}${block(80, 176, 96, 30, 'url(#stone)')}
    <path d="M128,176 L128,120" stroke="url(#steel)" stroke-width="12"/>
    <g transform="rotate(-18 128 92)"><ellipse cx="128" cy="92" rx="74" ry="48" fill="url(#brass)" stroke="#3a2a14" stroke-width="5"/><ellipse cx="128" cy="92" rx="60" ry="36" fill="url(#glass)"/>
    <ellipse cx="112" cy="80" rx="22" ry="8" fill="#fff" opacity=".7"/></g>
    <path d="M170,60 L246,10" stroke="#fff4c2" stroke-width="6" opacity=".6" stroke-linecap="round"/>${rivets(88, 168, 190, 5)}`,

  // --- Troops ---
  ironclad: `${base(130, 222)}
    <rect x="86" y="186" width="30" height="36" rx="8" fill="url(#brassV)" stroke="#3a2a14" stroke-width="3"/><rect x="140" y="186" width="30" height="36" rx="8" fill="url(#brassV)" stroke="#3a2a14" stroke-width="3"/>
    <rect x="70" y="104" width="116" height="92" rx="26" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/>
    <rect x="44" y="114" width="30" height="70" rx="14" fill="url(#brassV)" stroke="#3a2a14" stroke-width="3"/><rect x="182" y="114" width="30" height="70" rx="14" fill="url(#brassV)" stroke="#3a2a14" stroke-width="3"/>
    <circle cx="128" cy="72" r="44" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/><circle cx="128" cy="74" r="24" fill="url(#glass)" stroke="#6e4a17" stroke-width="5"/>
    <circle cx="96" cy="72" r="9" fill="url(#glass)" stroke="#6e4a17" stroke-width="3"/><circle cx="160" cy="72" r="9" fill="url(#glass)" stroke="#6e4a17" stroke-width="3"/>
    <rect x="30" y="150" width="34" height="62" rx="6" fill="url(#steel)" stroke="#111" stroke-width="3"/>${rivets(80, 176, 120, 7)}`,
  rifleman: `${base(110, 224)}
    <rect x="100" y="180" width="22" height="44" rx="7" fill="#3c4a3e" stroke="#16201a" stroke-width="3"/><rect x="134" y="180" width="22" height="44" rx="7" fill="#3c4a3e" stroke="#16201a" stroke-width="3"/>
    <rect x="90" y="110" width="76" height="80" rx="20" fill="#56705a" stroke="#16201a" stroke-width="4"/>
    <rect x="112" y="116" width="32" height="60" rx="6" fill="url(#brassV)" stroke="#3a2a14" stroke-width="2"/>
    <circle cx="128" cy="78" r="34" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/><rect x="108" y="66" width="40" height="22" rx="10" fill="url(#glass)" stroke="#6e4a17" stroke-width="4"/>
    <path d="M60,148 L232,112" stroke="#2a1d10" stroke-width="12" stroke-linecap="round"/><path d="M60,148 L232,112" stroke="url(#steel)" stroke-width="7" stroke-linecap="round"/>
    <path d="M232,112 l-4,-10 l18,6 l-14,12 Z" fill="#d9d9d9" stroke="#222" stroke-width="2"/><circle cx="96" cy="140" r="9" fill="#7ff3ff" stroke="#0b6e8a" stroke-width="3"/>`,
  sapper: `${base(190, 210)}
    <path d="M36,150 Q36,104 100,104 L172,104 Q224,104 224,150 Q224,196 172,196 L100,196 Q36,196 36,150 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="4"/>
    <path d="M36,150 l-24,-20 v40 Z" fill="#6e4a17" stroke="#3a2a14" stroke-width="3"/>
    <rect x="110" y="70" width="48" height="38" rx="10" fill="url(#brassV)" stroke="#3a2a14" stroke-width="3"/><path d="M146,70 L146,44 L170,44" stroke="#3a2a14" stroke-width="5" fill="none"/>
    <circle cx="186" cy="150" r="24" fill="url(#glass)" stroke="#6e4a17" stroke-width="5"/>
    <path d="M200,186 L236,206" stroke="url(#steel)" stroke-width="10" stroke-linecap="round"/><circle cx="238" cy="206" r="10" fill="#c24e12" stroke="#222" stroke-width="2"/>
    ${rivets(70, 160, 128, 6)}${rivets(70, 160, 174, 6)}<circle cx="96" cy="150" r="12" fill="url(#core)"/>`,

  // --- Expedition foes ---
  beast_eel: `<path d="M20,160 Q60,90 110,140 T200,120 Q236,110 236,80" stroke="#1d3d44" stroke-width="40" fill="none" stroke-linecap="round"/>
    <path d="M20,160 Q60,90 110,140 T200,120 Q236,110 236,80" stroke="#2f6b6f" stroke-width="30" fill="none" stroke-linecap="round"/>
    ${[50, 90, 130, 170, 210].map((x, i) => `<circle cx="${x}" cy="${[130, 118, 138, 124, 104][i]}" r="5" fill="#9ffcff"/>`).join('')}
    <circle cx="232" cy="74" r="7" fill="#fff36b"/><path d="M236,52 Q250,30 240,14" stroke="#2f6b6f" stroke-width="4" fill="none"/><circle cx="240" cy="14" r="8" fill="url(#glow)"/>`,
  beast_crab: `${base(220, 220)}
    <ellipse cx="128" cy="150" rx="86" ry="54" fill="#8a3b2a" stroke="#2a110b" stroke-width="5"/><ellipse cx="110" cy="132" rx="40" ry="18" fill="#b25a3e" opacity=".8"/>
    <path d="M52,140 Q20,100 34,64 M204,140 Q236,100 222,64" stroke="#8a3b2a" stroke-width="16" fill="none" stroke-linecap="round"/>
    <path d="M18,64 Q34,30 56,56 Q40,62 34,70 Z M238,64 Q222,30 200,56 Q216,62 222,70 Z" fill="#a8452f" stroke="#2a110b" stroke-width="4"/>
    <circle cx="108" cy="104" r="8" fill="#ffe36b" stroke="#2a110b" stroke-width="3"/><circle cx="148" cy="104" r="8" fill="#ffe36b" stroke="#2a110b" stroke-width="3"/>`,
  guardian_sentinel: `${base(160, 222)}${block(76, 180, 104, 40)}
    <rect x="86" y="80" width="84" height="104" rx="8" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    <rect x="96" y="36" width="64" height="52" rx="6" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    <rect x="106" y="54" width="16" height="10" fill="#7ff3ff"/><rect x="134" y="54" width="16" height="10" fill="#7ff3ff"/>
    <rect x="48" y="86" width="34" height="96" rx="8" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/><rect x="174" y="86" width="34" height="96" rx="8" fill="url(#sand)" stroke="#3a2a14" stroke-width="4"/>
    ${glyphs(98, 130, 5)}<path d="M128,100 L128,170" stroke="#7ff3ff" stroke-width="3" opacity=".8"/>`,
  beast_leviathan: `<path d="M10,200 Q60,40 170,70 Q240,90 246,150 Q200,130 160,150 Q100,180 10,200 Z" fill="#1c2a3c" stroke="#05090f" stroke-width="5"/>
    <path d="M150,140 Q200,120 246,150 Q210,170 160,160 Z" fill="#c8c2a8"/>
    ${[160, 176, 192, 208, 224].map((x) => `<path d="M${x},146 l6,14 l6,-14" fill="#f4f0e0"/>`).join('')}
    <circle cx="196" cy="100" r="11" fill="#ffd23d" stroke="#05090f" stroke-width="3"/><circle cx="196" cy="100" r="4" fill="#05090f"/>
    ${[60, 90, 120].map((x) => `<path d="M${x},${170 - (x - 60) / 2} q8,-24 20,-6" stroke="#2f4a66" stroke-width="5" fill="none"/>`).join('')}`,
  guardian_colossus: `${base(220, 226)}
    <rect x="70" y="100" width="116" height="110" rx="12" fill="url(#stone)" stroke="#221d14" stroke-width="5"/>
    <path d="M90,100 L128,30 L166,100 Z" fill="url(#brass)" stroke="#3a2a14" stroke-width="5"/>
    <circle cx="128" cy="140" r="20" fill="url(#core)" stroke="url(#brass)" stroke-width="6"/>
    <rect x="22" y="104" width="44" height="100" rx="12" fill="url(#stone)" stroke="#221d14" stroke-width="4"/><rect x="190" y="104" width="44" height="100" rx="12" fill="url(#stone)" stroke="#221d14" stroke-width="4"/>
    <path d="M90,180 L166,180 M128,100 L128,120" stroke="url(#brassV)" stroke-width="7"/><rect x="110" y="70" width="36" height="10" fill="#7ff3ff"/>`,
};

// Hero portraits: shared diving-helm bust, distinct accent colours.
const HERO_ACCENTS = { thalassa: '#1fb8b0', varga: '#c4553d', isolde: '#3d8fc4', okoro: '#4fae7a', tamsin: '#d2803a', corvin: '#5a4fb0', brack: '#8a7f6a', nell: '#2f8f8a', hask: '#7a8a3a', sigrun: '#6a7f96', kaelen: '#b0402a', rhoswen: '#c26a1f', dax: '#7d5a3a', pim: '#4f9a4a', oona: '#3a7f9a' };
const MYTHIC = new Set(['thalassa', 'varga', 'isolde', 'sigrun', 'kaelen']);
for (const [id, accent] of Object.entries(HERO_ACCENTS)) {
  SPRITES[`hero_${id}`] = `
    <path d="M30,250 Q30,170 128,166 Q226,170 226,250 Z" fill="${accent}" stroke="#1a1410" stroke-width="5"/>
    <path d="M70,250 L90,176 L166,176 L186,250" fill="none" stroke="url(#brass)" stroke-width="8"/>
    <circle cx="128" cy="106" r="74" fill="url(#brass)" stroke="#3a2a14" stroke-width="5"/>
    <circle cx="128" cy="110" r="44" fill="url(#glass)" stroke="#6e4a17" stroke-width="8"/>
    <path d="M100,110 Q128,140 156,110" stroke="#2b2420" stroke-width="5" fill="none" opacity=".55"/>
    <circle cx="112" cy="100" r="5" fill="#1b1410" opacity=".75"/><circle cx="144" cy="100" r="5" fill="#1b1410" opacity=".75"/>
    <circle cx="66" cy="104" r="13" fill="url(#glass)" stroke="#6e4a17" stroke-width="4"/><circle cx="190" cy="104" r="13" fill="url(#glass)" stroke="#6e4a17" stroke-width="4"/>
    <rect x="114" y="22" width="28" height="18" rx="4" fill="${accent}" stroke="#3a2a14" stroke-width="3"/>
    ${rivets(76, 180, 172, 7)}${MYTHIC.has(id) ? '<path d="M92,30 L104,4 L116,24 L128,0 L140,24 L152,4 L164,30 Z" fill="#ffd86b" stroke="#6e4a17" stroke-width="3"/><circle cx="128" cy="14" r="5" fill="#7ff3ff"/>' : ''}`;
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: S, height: S }, deviceScaleFactor: 1 });
for (const [name, body] of Object.entries(SPRITES)) {
  await page.setContent(`<html><body style="margin:0;background:#FF00FF"><svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 256 256">${defs}${body}</svg></body></html>`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), omitBackground: false });
}
await browser.close();
console.log(`Rendered ${Object.keys(SPRITES).length} placeholder sprites on #FF00FF → ${path.relative(process.cwd(), OUT)}`);
