/**
 * The Commander Pressure Rig on screen. A dim pressure bay with the exosuit in the middle and its six pieces as
 * slot cards down both sides, each tied to its zone on the suit by a thin cyan leader line (tap a card or the
 * zone to select it); the material chips and the Harmonic Resonance herald over the top of the bay; the selected
 * piece pinned above the chapter bar with its three round Lattice sockets and the Fabricate / Upgrade
 * button; and the Trench Isotope locker below the bay. The Commander screen draws the same bay.
 *
 * Art hooks in public/sprites (drop a PNG with the same name, then run `python3 tools/sprites-webp.py`):
 *   pressure_rig_suit.webp  the exosuit on a transparent frame, 1030 × 1696 (BAY.suit), boots near the bottom edge
 *   pressure_rig_bay.webp   the chamber, 1920 × 2120, opaque, with no suit or cards in it: its top edge sits
 *                           BAY.bg.top above the bay (behind the counters), its bottom edge on the bay's bottom
 *   rig/<slot>.webp         each piece's blueprint icon, square, on its slot card until the piece is fabricated
 *   rig/<slot>_on.webp      the same piece painted in full colour, same framing, once it is fabricated
 * All three are pinned to the bay's width, so the suit always lands in the same spot of the chamber. The leader
 * lines land on RIG_ANCHOR, fractions of the suit frame. Rules in core/systems/pressureRig.ts.
 */
import * as Rg from '../core/systems/pressureRig';
import { RIG_SLOTS, type IsotopeKind, type RigPiece, type RigSlot } from '../core/systems/state';
import { MATERIALS, materialName } from '../data/materials';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';
import { esc, matIcon, sprite } from './html';
import { sysHead } from './surgeui';

export interface RigUi { sel: RigSlot; iso: number | null }
export const newRigUi = (): RigUi => ({ sel: 'mantle', iso: null });
/** Mark colours: steel, blue, violet, teal, then bright cyan for the Abyssal Sovereign. */
export const MARK_COLOR = ['#3b5674', '#7c93ad', '#4f8dff', '#9b6bff', '#2dd4bf', '#7ff3ff'];
export const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V'];
/** Slot names on the cards (the Commander screen uses the same six). */
export const SLOT_TITLE: Record<RigSlot, string> = { rebreather: 'Rebreather', optics: 'Optics', mantle: 'Mantle', manifold: 'Thermal Manifold', thrusters: 'Thrusters', gauntlets: 'Gauntlets' };

/**
 * Bay geometry, in hundredths of the bay's width (the stylesheet uses the same numbers as `cqw`): the bay is
 * 100 × 75.9 with three cards a side, and the chamber picture runs from 34.5 above the bay (behind the counters and
 * the Resonance line) to its bottom edge. The suit frame is placed so the diver's boots stand in the middle of the
 * chamber's glowing floor ring (63.2 down, at the bay's centre line) with the helmet just under the top of the bay.
 */
export const BAY = {
  h: 75.9, suit: { x: 29.5, y: -2.79, w: 42.23, h: 69.54 }, bg: { top: -34.51, h: 110.44 },
  card: { w: 22.78, h: 16.39, tops: [1.73, 24.5, 47.28], left: 2.85, right: 74.37 },
};
/**
 * Where each leader line lands, as fractions of the suit frame (x from the left, y from the top): the breathing hose
 * on the helmet, the visor, the chest plate, the tank's valve and gauge, the tank's outlet nozzle and the right glove.
 */
export const RIG_ANCHOR: Record<RigSlot, [number, number]> = {
  rebreather: [0.330, 0.156], optics: [0.442, 0.144], mantle: [0.388, 0.377],
  manifold: [0.703, 0.104], thrusters: [0.845, 0.289], gauntlets: [0.715, 0.548],
};
/** How far each line runs level out of its card before turning to the suit. */
const ELBOW: Record<RigSlot, number> = { rebreather: 4.57, optics: 2.85, mantle: 4.57, manifold: 2.76, thrusters: 0, gauntlets: 2.76 };
const r1 = (n: number) => Math.round(n * 10) / 10;
/** A slot's leader line in bay units: out from the card's inner edge, a short level run, then to the suit. */
export function leaderLine(k: RigSlot): [number, number][] {
  const i = RIG_SLOTS.indexOf(k), left = i < 3, c = BAY.card, sf = BAY.suit, [fx, fy] = RIG_ANCHOR[k];
  const y = r1(c.tops[i % 3] + c.h / 2), x0 = r1(left ? c.left + c.w : c.right), x1 = r1(left ? x0 + ELBOW[k] : x0 - ELBOW[k]);
  const end: [number, number] = [r1(sf.x + fx * sf.w), r1(sf.y + fy * sf.h)];
  return ELBOW[k] ? [[x0, y], [x1, y], end] : [[x0, y], end];
}

/** The old flat exosuit, kept as the stand-in when the suit picture cannot load. */
export const SUIT_SHELL = `<defs><radialGradient id="rgv" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#1b4f86"/><stop offset="1" stop-color="#040f22"/></radialGradient></defs>
    <path class="rg-shell" d="M120 14c26 0 40 16 40 40 0 14-6 24-14 30h22c16 0 28 10 32 26l12 52c3 12-4 20-14 20h-10l-8-46v54l8 92h-34l-10-74h-8l-10 74H72l8-92v-54l-8 46H62c-10 0-17-8-14-20l12-52c4-16 16-26 32-26h22c-8-6-14-16-14-30 0-24 14-40 40-40z"/>
    <path class="rg-visor" d="M98 46c6-8 38-8 44 0 3 6 2 14-4 18-10 4-26 4-36 0-6-4-7-12-4-18z"/>
    <path class="rg-seam" d="M120 84v120M92 120h56M96 176h48M66 120l-8 46M174 120l8 46"/>`;

/** Blueprint line art for each piece (drawn in the card's icon box; filled in the Mark colour once fabricated). */
const ICON: Record<RigSlot, string> = {
  rebreather: '<path d="M12 15c0-5 4-9 8-9s8 4 8 9v5c0 6-4 10-8 10s-8-4-8-10z"/><circle cx="16.5" cy="16" r="2.4"/><circle cx="23.5" cy="16" r="2.4"/><rect x="16.5" y="23" width="7" height="6" rx="2"/><path d="M16.5 28c-2 4-6 5-9 4M23.5 28c2 4 6 5 9 4"/><rect x="4.5" y="30" width="6" height="7" rx="2"/><rect x="29.5" y="30" width="6" height="7" rx="2"/>',
  optics: '<path d="M5 18c0-3 3-5 6-5h18c3 0 6 2 6 5v5c0 3-3 5-6 5h-4l-3-3h-4l-3 3h-4c-3 0-6-2-6-5z"/><circle cx="13" cy="20.5" r="4.4"/><circle cx="27" cy="20.5" r="4.4"/><path d="M5 19.5H2M35 19.5h3M11 18.5a3 3 0 0 1 3-2"/>',
  mantle: '<path d="M8 14c3-5 8-7 12-7s9 2 12 7l2.5 8-5 2-1.5-5v15H12V19l-1.5 5-5-2z"/><path d="M14 11.5c2 3 4 4.5 6 4.5s4-1.5 6-4.5M15 25h10M15 29.5h10M20 16v18"/>',
  manifold: '<rect x="8" y="12" width="24" height="16" rx="2"/><path d="M12.5 12v16M16.5 12v16M20.5 12v16M24.5 12v16M28.5 12v16"/><path d="M12 12V7h4M28 12V7h-4M14 28v5M26 28v5M20 28v5"/>',
  thrusters: '<circle cx="17" cy="20" r="11"/><circle cx="17" cy="20" r="3"/><path d="M17 17c1-4 4-6 7-6M20 20c4 1 6 4 6 7M17 23c-1 4-4 6-7 6M14 20c-4-1-6-4-6-7"/><path d="M28.5 14.5l6-2.5v16l-6-2.5"/>',
  gauntlets: '<path d="M10 34V20l3-8c1-2 3-2 4 0v6l1-9c0-2 3-2 3 0v9l1-8c0-2 3-2 3 0v9l1-6c0-2 3-2 3 0v11l-3 8c-1 3-3 5-6 5h-7c-2 0-3-1-3-3z"/><path d="M10 26h16M11.5 30.5h14"/>',
};
const ATOM = `<svg class="rg-atom" viewBox="0 0 40 40" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="20" cy="20" rx="16" ry="6.5"/><ellipse cx="20" cy="20" rx="16" ry="6.5" transform="rotate(60 20 20)"/><ellipse cx="20" cy="20" rx="16" ry="6.5" transform="rotate(-60 20 20)"/></g><circle cx="20" cy="20" r="3.6" fill="currentColor"/></svg>`;
const WARN = '<svg class="rg-warn" viewBox="0 0 20 18" aria-hidden="true"><path d="M10 1.5l8.5 15h-17z" fill="currentColor"/><path d="M10 6.5v5" stroke="#04122a" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="14" r="1.2" fill="#04122a"/></svg>';
const LOCK = '<svg class="rg-lock" viewBox="0 0 16 18" aria-hidden="true"><rect x="2" y="8" width="12" height="9" rx="2" fill="currentColor"/><path d="M5 8V5.5a3 3 0 0 1 6 0V8" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

/** Rising bubbles; each re-render picks the animation up where the clock says it is, so they never jump. */
function bubbles(now: number): string {
  return Array.from({ length: 12 }, (_, i) => {
    const dur = 6 + ((i * 7) % 5), ph = -(((now / 1000) + i * 1.9) % dur);
    return `<i style="left:${34 + ((i * 37) % 32)}%;--sz:${3 + ((i * 5) % 6)}px;--dx:${(i % 2 ? 1 : -1) * (4 + (i % 4) * 3)}px;animation-duration:${dur}s;animation-delay:${ph.toFixed(2)}s"></i>`;
  }).join('');
}

/** One slot card: its name, the circular socket (+ until fabricated, then the Mark badge) and the piece's icon (blueprint, then painted). */
function slotCard(k: RigSlot, p: RigPiece, i: number, sel: boolean, act: string, can = false): string {
  const title = SLOT_TITLE[k], c = BAY.card, left = i < 3;
  const fit = title.length > 10 ? ` textLength="100" lengthAdjust="spacingAndGlyphs"` : '';
  const status = p.mark ? `${Rg.MARKS[p.mark - 1]}, level ${p.lv}` : 'not fabricated';
  const socket = p.mark ? `<b>${ROMAN[p.mark]}</b><small>Lv ${p.lv}</small>`
    : '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" stroke-dasharray="5.6 4.4"/><path d="M20 12.5v15M12.5 20h15"/></svg>';
  return `<button class="rg-slot ${left ? 'l' : 'r'}${sel ? ' sel' : ''}${p.mark ? ' on' : ''}" style="top:${c.tops[i % 3]}cqw;--mc:${MARK_COLOR[p.mark]}" data-act="${act}" data-v="${k}" aria-label="${esc(title)}: ${esc(status)}"${act === 'rigsel' ? ` aria-pressed="${sel}"` : ''}>
      <svg class="rg-sn" viewBox="0 0 100 15" preserveAspectRatio="xMinYMid meet" aria-hidden="true"><text x="0" y="12.5"${fit}>${esc(title.toUpperCase())}</text></svg>
      <span class="rg-so">${socket}</span>
      <span class="rg-si"><img src="${sprite(`rig/${k}${p.mark ? '_on' : ''}`)}" alt="" draggable="false"><svg viewBox="0 0 40 40" aria-hidden="true"><g>${ICON[k]}</g></svg></span>${can ? '<i class="rg-bang" aria-label="Can upgrade">!</i>' : ''}</button>`;
}

/**
 * The bay: backdrop, bubbles, the suit, leader lines and the six slot cards. `sel` highlights a card (null on the
 * Commander screen); `act` is what a card tap does; `fig` makes the suit itself a button; `hud` sits over the top.
 */
export function rigBay(s: GameState, o: { sel: RigSlot | null; act: 'rigsel' | 'cmdrig'; fig?: string; hud?: string }): string {
  const r = Rg.rig(s), res = Rg.resonance(s), sf = BAY.suit;
  const order = RIG_SLOTS.filter((k) => k !== o.sel).concat(o.sel ? [o.sel] : []);
  const lines = order.map((k) => `<polyline class="${k === o.sel ? 'sel' : ''}${r.pieces[k].mark ? ' on' : ''}" points="${leaderLine(k).map((p) => p.join(',')).join(' ')}"/>`).join('');
  const hots = RIG_SLOTS.map((k) => { const [x, y] = leaderLine(k).at(-1)!;
    return `<button class="rg-hot${k === o.sel ? ' sel' : ''}" style="left:${x}cqw;top:${y}cqw" data-act="${o.act}" data-v="${k}" tabindex="-1" aria-label="${esc(SLOT_TITLE[k])}"><i></i></button>`; }).join('');
  const suit = `<img class="rg-suit-img" src="${sprite('pressure_rig_suit')}" alt="" draggable="false"><svg class="rg-suit-vec" viewBox="0 0 240 300" aria-hidden="true">${SUIT_SHELL}</svg>`;
  const box = `left:${sf.x}cqw;top:${sf.y}cqw;width:${sf.w}cqw;height:${sf.h}cqw`;
  const fig = o.fig ? `<button class="rg-fig" style="${box}" data-act="${o.fig}" aria-label="Commander">${suit}</button>` : `<div class="rg-fig" style="${box}">${suit}</div>`;
  return `<div class="rg-stage${res.six ? ' six' : res.three ? ' three' : ''}">${o.hud ?? ''}
    <div class="rg-bay"><img class="rg-bg" style="top:${BAY.bg.top}cqw;height:${BAY.bg.h}cqw" src="${sprite('pressure_rig_bay')}" alt="" draggable="false">
      <div class="rg-fx" aria-hidden="true">${bubbles(Date.now())}</div>${fig}<svg class="rg-leads" viewBox="0 0 100 ${BAY.h}" aria-hidden="true">${lines}</svg>${hots}
      ${RIG_SLOTS.map((k, i) => slotCard(k, r.pieces[k], i, k === o.sel, o.act, Rg.canUpgrade(s, k))).join('')}</div></div>`;
}

/** What the action button would cost, and whether the materials are there. */
function nextStep(p: RigPiece): { label: string; sub: string; need: { plating: number; schematics: number } } | null {
  if (!p.mark) return { label: 'Fabricate', sub: '', need: Rg.FAB_COST };
  if (p.lv < Rg.MAX_LV) return { label: 'Upgrade', sub: `Lv ${p.lv + 1}`, need: { plating: Rg.levelCost(p), schematics: 0 } };
  if (p.mark < Rg.MAX_MARK) return { label: 'Ascend', sub: `Mark ${ROMAN[p.mark + 1]}`, need: Rg.markCost(p) };
  return null;
}

/** The selected piece, pinned above the chapter bar. */
function dock(s: GameState, ru: RigUi): string {
  const r = Rg.rig(s), p = r.pieces[ru.sel], d = Rg.RIG[ru.sel], c = MARK_COLOR[p.mark];
  const open = Rg.socketsOpen(p);
  const sockets = [0, 1, 2].map((i) => {
    const id = p.sockets[i], iso = id === null ? null : r.isotopes.find((x) => x.id === id), locked = i >= open;
    const col = iso ? Rg.ISOTOPES[iso.kind].color : '#2f6a96';
    const act = locked ? '' : ru.iso !== null ? `data-act="isosock" data-v="${ru.sel}|${i}|${ru.iso}"` : iso ? `data-act="isosock" data-v="${ru.sel}|${i}|"` : '';
    return `<button class="rg-lat${locked ? ' locked' : ''}${iso ? ' full' : ''}" style="--ic:${col}" ${act} ${locked ? 'disabled' : ''} title="${locked ? `Opens at ${Rg.MARKS[i + 1]}` : iso ? `${Rg.ISOTOPES[iso.kind].name} Lv ${iso.lv} (tap to remove)` : ru.iso !== null ? 'Tap to slot the selected isotope' : 'Select an isotope below'}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5"${iso ? '' : ' stroke-dasharray="3.4 2.6"'}/></svg>${iso ? `<b>${iso.lv}</b>` : ''}</button>`;
  }).join('');
  const step = nextStep(p);
  let btn = '<button class="rg-act max" disabled><b>Max</b><small>Abyssal Sovereign</small></button>';
  if (step) {
    const have = { plating: s.materials.rigPlating ?? 0, schematics: s.materials.schematics ?? 0 };
    const part = (n: number, owned: number, name: string) => n ? `<span${owned < n ? ' class="no"' : ''}>${n} ${name}</span>` : '';
    const short = have.plating < step.need.plating || have.schematics < step.need.schematics;
    const cost = [part(step.need.plating, have.plating, 'Plating'), part(step.need.schematics, have.schematics, 'Schematics')].filter(Boolean).join(' · ');
    btn = `<button class="rg-act${short ? ' short' : ''}" data-act="rigup" data-v="${ru.sel}"><b>${step.label}</b><small>${short ? LOCK : ''}${step.sub ? `${step.sub} · ` : ''}${cost}</small></button>`;
  }
  const status = p.mark ? `<span class="rg-st" title="${esc(Rg.MARKS[p.mark - 1])}">Mark ${ROMAN[p.mark]} · Lv ${p.lv}</span>` : `<span class="rg-st off">${WARN}Not fabricated</span>`;
  return `<div class="rg-dock" style="--mc:${c}"><div class="rg-dh"><b class="rg-dn">${esc(d.name)}</b>${status}${p.mark ? `<i class="rg-prog" style="width:${(p.lv / Rg.MAX_LV) * 100}%"></i>` : ''}</div>
    <p class="rg-dl">${esc(d.text)} <b class="rg-val">+${Rg.pieceBonus(p).toFixed(1)}%</b>${p.mark ? '' : ' once fabricated'}</p>
    <div class="rg-dr"><div class="rg-latt"><span>Abyssal Lattice · ${open}/3 open</span><div class="rg-lats">${sockets}</div></div>${btn}</div></div>`;
}

function locker(s: GameState, ru: RigUi): string {
  const r = Rg.rig(s);
  const where = new Map<number, string>();
  for (const k of RIG_SLOTS) for (const id of r.pieces[k].sockets) if (id !== null) where.set(id, Rg.RIG[k].name);
  const list = [...r.isotopes].sort((a, b) => b.lv - a.lv).map((x) => {
    const iso = Rg.ISOTOPES[x.kind];
    return `<div class="rg-iso${ru.iso === x.id ? ' sel' : ''}" style="--ic:${iso.color}"><button class="rg-isob" data-act="isosel" data-v="${x.id}"><svg viewBox="0 0 40 36" aria-hidden="true"><path d="M20 3l17 30H3z"/></svg><b>${x.lv}</b></button>
      <span class="grow"><b>${esc(iso.name.split(' ')[0])}</b><small>+${Rg.isoBonus(x.lv).toFixed(1)}% ${iso.text}${where.has(x.id) ? ` · in ${esc(where.get(x.id)!)}` : ''}</small></span>
      ${x.lv < Rg.MAX_ISO_LV ? `<button class="btn sm ghost" data-act="isorefine" data-v="${x.id}">Refine · ${Rg.refineCost(x.lv)}</button>` : '<span class="meta">Lv 10</span>'}</div>`;
  }).join('');
  const forge = (Object.keys(Rg.ISOTOPES) as IsotopeKind[]).map((k) => `<button class="btn sm rg-forge" style="--ic:${Rg.ISOTOPES[k].color}" data-act="isoforge" data-v="${k}">${esc(Rg.ISOTOPES[k].name.split(' ')[0])}</button>`).join('');
  return `<h3 class="fe-h">Trench Isotopes</h3><div class="rg-forges"><span class="meta">Forge · ${Rg.FORGE_SLIVERS} Slivers</span>${forge}</div>
    <div class="rg-isos">${list || '<p class="meta">No isotopes yet. Forge one, then tap it and an open socket.</p>'}</div>`;
}

export function rigScreen(s: GameState, ru: RigUi): string {
  return `<section class="ex-screen rg-screen">${sysHead('Pressure Rig', 'Account-wide exosuit: every crew, every fleet')}
    <div class="ex-body sy-body rg-body" data-keep="rig">${rigInner(s, ru)}</div>${dock(s, ru)}</section>`;
}
/** The Pressure Rig inside the Commander screen (POWER badge > Rig): the bay, the chosen piece, then the isotopes. */
export function rigPanel(s: GameState, ru: RigUi): string {
  return `<div class="rg-panel">${rigInner(s, ru, dock(s, ru))}</div>`;
}
function rigInner(s: GameState, ru: RigUi, afterBay = ''): string {
  const res = Rg.resonance(s);
  const mats = (['rigPlating', 'schematics', 'isotopeSlivers'] as const).map((m) => `<span class="sy-mat">${matIcon(MATERIALS[m].art)}<b>${fmtNum(s.materials[m] ?? 0)}</b> <small>${esc(materialName(m, s.materials[m] ?? 0))}</small></span>`).join('');
  const mark = (n: number) => esc(Rg.MARKS[n - 1].split(' ').slice(0, 2).join(' '));
  const herald = res.three ? `<div class="rg-herald on${res.six ? ' six' : ''}">${ATOM}<span><b>Rig Harmonic Resonance</b>
      <small>3 × ${mark(res.three)}: +${Rg.resonanceHp(res.three)}% All Unit Hull HP</small>
      <small>${res.six ? `6 × ${mark(res.six)}: +${Rg.resonanceSpeed(res.six)}% Submarine Cruise Speed · +${Rg.resonanceAtk(res.six)}% attack` : 'Six pieces at one Mark add cruise speed and attack.'}</small></span></div>`
    : `<div class="rg-herald">${ATOM}<span>Three pieces at the same Mark wake the Harmonic Resonance.</span></div>`;
  return `${rigBay(s, { sel: ru.sel, act: 'rigsel', hud: `<div class="rg-hud"><div class="sy-mats">${mats}</div>${herald}</div>` })}${afterBay}
      ${locker(s, ru)}
      <p class="meta fe-foot">Rig Plating, Schematics and Isotope Slivers come from <button class="rg-link" data-act="xmode" data-v="freighter">Sunken Freighters</button>.</p>`;
}
