/**
 * The Commander Pressure Rig on screen: an exosuit with its six pieces as glowing nodes, the Harmonic Resonance
 * herald, the selected piece with its three triangular Lattice sockets, and the Trench Isotope locker.
 * Rules in core/systems/pressureRig.ts.
 */
import * as Rg from '../core/systems/pressureRig';
import { RIG_SLOTS, type IsotopeKind, type RigSlot } from '../core/systems/state';
import { MATERIALS, materialName } from '../data/materials';
import { fmtNum } from '../core/format';
import type { GameState } from '../core/state';
import { esc, matIcon } from './html';
import { sysHead } from './surgeui';

export interface RigUi { sel: RigSlot; iso: number | null }
export const newRigUi = (): RigUi => ({ sel: 'mantle', iso: null });
/** Mark colours: steel, blue, violet, teal, then bright cyan for the Abyssal Sovereign. */
export const MARK_COLOR = ['#3b5674', '#7c93ad', '#4f8dff', '#9b6bff', '#2dd4bf', '#7ff3ff'];
export const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V'];
/** Node positions on the 240×300 exosuit. */
const NODE: Record<RigSlot, [number, number]> = { rebreather: [96, 44], optics: [144, 44], mantle: [120, 104], manifold: [120, 154], gauntlets: [52, 160], thrusters: [120, 246] };

/** The exosuit's outline, visor and seams (the Commander screen draws the same figure without its nodes). */
export const SUIT_SHELL = `<defs><radialGradient id="rgv" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#1b4f86"/><stop offset="1" stop-color="#040f22"/></radialGradient>
      <linearGradient id="rgr" x1="0" x2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#2dd4bf"/></linearGradient></defs>
    <path class="rg-shell" d="M120 14c26 0 40 16 40 40 0 14-6 24-14 30h22c16 0 28 10 32 26l12 52c3 12-4 20-14 20h-10l-8-46v54l8 92h-34l-10-74h-8l-10 74H72l8-92v-54l-8 46H62c-10 0-17-8-14-20l12-52c4-16 16-26 32-26h22c-8-6-14-16-14-30 0-24 14-40 40-40z"/>
    <path class="rg-visor" d="M98 46c6-8 38-8 44 0 3 6 2 14-4 18-10 4-26 4-36 0-6-4-7-12-4-18z"/>
    <path class="rg-seam" d="M120 84v120M92 120h56M96 176h48M66 120l-8 46M174 120l8 46"/>`;

function suit(s: GameState, ru: RigUi): string {
  const r = Rg.rig(s), res = Rg.resonance(s);
  const glow = res.six ? 'six' : res.three ? 'three' : '';
  const nodes = RIG_SLOTS.map((k) => {
    const p = r.pieces[k], [x, y] = NODE[k], c = MARK_COLOR[p.mark];
    return `<g class="rg-node${ru.sel === k ? ' sel' : ''}${p.mark ? '' : ' off'}" data-act="rigsel" data-v="${k}" style="--mc:${c}" transform="translate(${x} ${y})">
      <circle class="rg-halo" r="20"/><circle class="rg-ring" r="15"/><text class="rg-mk" y="5">${p.mark ? ROMAN[p.mark] : '+'}</text></g>`;
  }).join('');
  return `<svg class="rg-suit ${glow}" viewBox="0 0 240 300" role="img" aria-label="Pressure Rig exosuit">${SUIT_SHELL}
    ${nodes}</svg>`;
}

function piecePanel(s: GameState, ru: RigUi): string {
  const r = Rg.rig(s), p = r.pieces[ru.sel], d = Rg.RIG[ru.sel], c = MARK_COLOR[p.mark];
  const cost = !p.mark ? `${Rg.FAB_COST.plating} Plating · ${Rg.FAB_COST.schematics} Schematics`
    : p.lv < Rg.MAX_LV ? `${Rg.levelCost(p)} Plating`
    : p.mark < Rg.MAX_MARK ? `${Rg.markCost(p).plating} Plating · ${Rg.markCost(p).schematics} Schematics` : '';
  const label = !p.mark ? 'Fabricate' : p.lv < Rg.MAX_LV ? 'Upgrade' : p.mark < Rg.MAX_MARK ? `Ascend to ${Rg.MARKS[p.mark].split(' ')[0]} ${ROMAN[p.mark + 1]}` : '';
  const open = Rg.socketsOpen(p);
  const sockets = [0, 1, 2].map((i) => {
    const id = p.sockets[i], iso = id === null ? null : r.isotopes.find((x) => x.id === id), locked = i >= open;
    const col = iso ? Rg.ISOTOPES[iso.kind].color : '#1f4a72';
    const act = locked ? '' : ru.iso !== null ? `data-act="isosock" data-v="${ru.sel}|${i}|${ru.iso}"` : iso ? `data-act="isosock" data-v="${ru.sel}|${i}|"` : '';
    return `<button class="rg-sock${locked ? ' locked' : ''}${iso ? ' full' : ''}" style="--ic:${col}" ${act} ${locked ? 'disabled' : ''} title="${locked ? `Opens at ${Rg.MARKS[i + 1]}` : iso ? `${Rg.ISOTOPES[iso.kind].name} Lv ${iso.lv} (tap to remove)` : ru.iso !== null ? 'Tap to slot the selected isotope' : 'Select an isotope below'}">
      <svg viewBox="0 0 40 36" aria-hidden="true"><path d="M20 3l17 30H3z"/></svg>${iso ? `<b>${iso.lv}</b>` : locked ? '<small>🔒</small>' : ''}</button>`;
  }).join('');
  return `<div class="fe-card rg-piece" style="--fc:${c}"><div class="row"><b>${esc(d.name)}</b><span class="rg-mark" style="color:${c}">${p.mark ? `${esc(Rg.MARKS[p.mark - 1])} · Lv ${p.lv}` : 'Not fabricated'}</span></div>
    <p class="meta">${esc(d.text)} <b class="rg-val">+${Rg.pieceBonus(p).toFixed(1)}%</b>${p.mark ? '' : ' once fabricated'}</p>
    ${p.mark ? `<div class="bar rg-bar"><div style="width:${(p.lv / Rg.MAX_LV) * 100}%"></div></div>` : ''}
    <div class="rg-socks">${sockets}<span class="meta">Abyssal Lattice · ${open}/3 open</span></div>
    ${label ? `<button class="btn glow" data-act="rigup" data-v="${ru.sel}">${label} · ${cost}</button>` : '<p class="meta">Abyssal Sovereign: fully forged.</p>'}</div>`;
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
  const res = Rg.resonance(s);
  const mats = (['rigPlating', 'schematics', 'isotopeSlivers'] as const).map((m) => `<span class="sy-mat">${matIcon(MATERIALS[m].art)}<b>${fmtNum(s.materials[m] ?? 0)}</b> <small>${esc(materialName(m, s.materials[m] ?? 0))}</small></span>`).join('');
  const herald = res.three ? `<div class="rg-res${res.six ? ' six' : ''}"><b>Rig Harmonic Resonance</b>
      <span>3 × ${esc(Rg.MARKS[res.three - 1].split(' ').slice(0, 2).join(' '))}: +${Rg.resonanceHp(res.three)}% All Unit Hull HP</span>
      ${res.six ? `<span>6 × ${esc(Rg.MARKS[res.six - 1].split(' ').slice(0, 2).join(' '))}: +${Rg.resonanceSpeed(res.six)}% Submarine Cruise Speed · +${Rg.resonanceAtk(res.six)}% attack</span>` : '<span class="meta">Six pieces at one Mark add cruise speed and attack.</span>'}</div>`
    : '<p class="meta rg-hint">Three pieces at the same Mark wake the Harmonic Resonance.</p>';
  return `<section class="ex-screen rg-screen">${sysHead('Pressure Rig', 'Account-wide exosuit: every crew, every fleet')}
    <div class="ex-body sy-body"><div class="sy-mats">${mats}</div>${herald}
      <div class="rg-top">${suit(s, ru)}</div>
      ${piecePanel(s, ru)}${locker(s, ru)}
      <p class="meta fe-foot">Rig Plating, Schematics and Isotope Slivers come from Sunken Freighters.</p></div></section>`;
}
